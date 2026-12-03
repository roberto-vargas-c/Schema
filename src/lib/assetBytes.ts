// Files kept in Postgres are written and read in pieces with the plain `pg` driver. Going through Prisma costs about 20 times the
// file's size in memory (a 24 MB video needed ~460 MB to store and ~160 MB to read), far over a Worker's 128 MB. Here a 4 MB piece
// costs about 16 MB, and reads stream in pieces too.
import pg from "pg";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { db } from "./db";

/** Largest piece sent in one request or one query. */
export const PIECE_BYTES = 4 * 1024 * 1024;
/** Pieces read at a time when serving a file. */
const READ_BYTES = 2 * 1024 * 1024;

const onWorkers = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";

function connectionString() {
  if (onWorkers) {
    const hyperdrive = (getCloudflareContext().env as { HYPERDRIVE?: { connectionString: string } }).HYPERDRIVE;
    if (hyperdrive) return hyperdrive.connectionString;
  }
  return process.env.DATABASE_URL ?? "";
}

async function connect() {
  const c = new pg.Client({ connectionString: connectionString() });
  await c.connect();
  return c;
}

/** Adds `bytes` at `offset` of a file kept in Postgres. False when the file isn't this board's, isn't that long yet, or would outgrow its size. */
export async function appendBytes(aid: string, boardId: string, offset: number, bytes: Uint8Array, client?: pg.Client): Promise<boolean> {
  const c = client ?? (await connect());
  try {
    const r = await c.query(
      `UPDATE "Asset" SET data = data || $1::bytea WHERE id = $2 AND "boardId" = $3 AND storage = 'db' AND octet_length(data) = $4::bigint AND $4::bigint + octet_length($1::bytea) <= size`,
      [Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), aid, boardId, offset],
    );
    return r.rowCount === 1;
  } finally {
    if (!client) await c.end().catch(() => {});
  }
}

/** Creates a database-kept file of `size` bytes, starting with `first` (which may be all of it). */
export async function createDbAsset(aid: string, boardId: string, mimeType: string, size: number, first: Uint8Array) {
  await db.asset.create({ data: { id: aid, boardId, mimeType, storage: "db", size, data: Buffer.alloc(0) }, select: { id: true } });
  const c = await connect();
  try {
    for (let at = 0; at < first.byteLength; at += PIECE_BYTES) {
      const ok = await appendBytes(aid, boardId, at, first.subarray(at, Math.min(first.byteLength, at + PIECE_BYTES)), c);
      if (!ok) throw new Error("Couldn't store the file");
    }
  } finally {
    await c.end().catch(() => {});
  }
}

/** How many bytes of the file are stored so far (all of them once its upload finished). */
export async function storedLength(aid: string): Promise<number> {
  const c = await connect();
  try {
    const r = await c.query<{ n: string | null }>(`SELECT octet_length(data)::text AS n FROM "Asset" WHERE id = $1`, [aid]);
    return Number(r.rows[0]?.n ?? 0);
  } finally {
    await c.end().catch(() => {});
  }
}

/** Bytes `start`..`end` (inclusive) of a database-kept file, read a piece at a time as the response is sent. */
export function streamBytes(aid: string, start: number, end: number): ReadableStream<Uint8Array> {
  let c: pg.Client | null = null;
  let at = start;
  const close = () => { const x = c; c = null; return x?.end().catch(() => {}); };
  return new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      try {
        c ??= await connect();
        const len = Math.min(READ_BYTES, end + 1 - at);
        // As base64 text (a third bigger, and simple to decode), not the default hex text twice the size.
        const r = await c.query<{ d: string | null }>(`SELECT encode(substring(data FROM $1::int FOR $2::int), 'base64') AS d FROM "Asset" WHERE id = $3`, [at + 1, len, aid]);
        const d = r.rows[0]?.d ? Buffer.from(r.rows[0].d, "base64") : null;
        if (!d?.length) { await close(); ctrl.close(); return; }
        ctrl.enqueue(new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
        at += d.length;
        if (at > end) { await close(); ctrl.close(); }
      } catch (e) {
        await close();
        ctrl.error(e);
      }
    },
    async cancel() { await close(); },
  }, { highWaterMark: 0 });
}
