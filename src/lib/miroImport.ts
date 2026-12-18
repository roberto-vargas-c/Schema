import "server-only";
import { createDbAsset } from "@/lib/assetBytes";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { DB_MAX_BYTES, BUCKET_MAX_BYTES, IMAGE_TYPES, mediaBucket } from "./media";
import { mapMiroBoard, type MiroConnector, type MiroDocument, type MiroGroup, type MiroItem } from "./board/miro";
import type { BoardElement } from "./board/types";
import { MIRO_API as API, MiroError } from "./miroAuth";

const MAX_ITEMS = 3000;
/** Single-item requests a read may add to the board listing. */
const MAX_EXTRA_REQUESTS = 60;

export type MiroBoardRead = {
  elements: BoardElement[];
  /** Pictures still to copy, one request each (see copyMiroImage): their elements have no src yet. */
  images: { elementId: string; miroUrl: string }[];
  /** Documents still to copy, one request each, like pictures: their elements are empty pictures until then. */
  documents: MiroDocument[];
  skipped: Record<string, number>;
  /** Items kept as labelled boxes because Miro doesn't share what's in them. */
  placeholders: Record<string, number>;
  /** Items brought over as the closest Schema item, empty, because Miro doesn't share what's in them. */
  standIns: Record<string, number>;
  truncated: boolean;
};

const miroFetch = (token: string) => async <T,>(path: string): Promise<T> => {
  const res = await fetch(path.startsWith("http") ? path : `${API}${path}`, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
  if (res.status === 401) throw new MiroError("Miro didn't accept the sign-in. Connect Miro again", 400);
  if (res.status === 403) throw new MiroError("Miro didn't allow reading this board. Make sure you can open it in Miro and the app has boards:read", 400);
  if (res.status === 404) throw new MiroError("Miro couldn't find that board", 400);
  if (res.status === 429) throw new MiroError("Miro is rate-limiting requests. Try again in a minute", 429);
  if (!res.ok) throw new MiroError(`Miro answered ${res.status}`);
  return res.json() as Promise<T>;
};

/**
 * Reads a Miro board's items and connectors through Miro's REST API and maps them to Schema elements,
 * laid out from (0, 0). Pictures aren't copied here: on Cloudflare a request has tight CPU and memory
 * limits, so the caller copies them one per request with copyMiroImage.
 */
export async function readMiroBoard(token: string, miroBoardId: string): Promise<MiroBoardRead> {
  const miro = miroFetch(token);
  const all = async <T,>(path: string): Promise<T[]> => {
    const out: T[] = [];
    let cursor: string | undefined;
    do {
      const page = await miro<{ data: T[]; cursor?: string }>(`${path}?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      out.push(...(page.data ?? []));
      cursor = page.cursor || undefined;
    } while (cursor && out.length < MAX_ITEMS);
    return out;
  };
  const b = encodeURIComponent(miroBoardId);
  const [items, connectors] = await Promise.all([all<MiroItem>(`/boards/${b}/items`), all<MiroConnector>(`/boards/${b}/connectors`)]);

  // The board listing leaves some details out; ask for those items one by one (a bounded number, so a
  // big board stays within the server's limits). Failures just leave the item as the listing had it.
  let budget = MAX_EXTRA_REQUESTS;
  const one = async <T,>(path: string): Promise<T | null> => {
    if (budget-- <= 0) return null;
    try { return await miro<T>(path); } catch (e) { if (e instanceof MiroError && e.status === 429) budget = 0; return null; }
  };
  // Embeds: the listing can miss the link and the preview picture.
  const thinEmbeds = items.filter((i) => i.type === "embed" && !i.data?.url && !i.data?.html && !i.data?.previewUrl);
  for (const it of thinEmbeds) {
    const full = await one<MiroItem>(`/boards/${b}/embeds/${encodeURIComponent(it.id)}`);
    if (full?.data) it.data = { ...it.data, ...full.data };
  }
  // Connector ends on items the listing didn't include: where those items are.
  const known = new Set(items.map((i) => i.id));
  const missing = [...new Set(connectors.flatMap((c) => [c.startItem?.id, c.endItem?.id]).filter((id): id is string => !!id && !known.has(id)))];
  const refs: MiroItem[] = [];
  for (const id of missing) {
    const it = (await one<MiroItem>(`/boards/${b}/items/${encodeURIComponent(id)}`)) ?? (await one<MiroItem>(`${API.replace(/\/v2\/?$/, "/v2-experimental")}/boards/${b}/items/${encodeURIComponent(id)}`));
    if (it?.position) refs.push(it);
  }

  // Groups, and what mind map nodes say (the board listing leaves their words out). Both are extras: a failure
  // (an older plan, the experimental API moving) leaves the board as the listing had it.
  const experimental = API.replace(/\/v2\/?$/, "/v2-experimental");
  const optional = async <T,>(path: string): Promise<T[]> => {
    try { return await all<T>(path); } catch (e) { if (e instanceof MiroError && e.status === 429) budget = 0; return []; }
  };
  const [groups, mindmap] = await Promise.all([
    optional<MiroGroup>(`/boards/${b}/groups`),
    items.some((i) => i.type === "mindmap_node") ? optional<MiroItem>(`${experimental}/boards/${b}/mindmap_nodes`) : Promise.resolve([]),
  ]);

  const result = mapMiroBoard(items, connectors, { refs, groups, mindmap });
  return {
    elements: result.elements, images: result.images, documents: result.documents, skipped: result.skipped, placeholders: result.placeholders, standIns: result.standIns, truncated: items.length >= MAX_ITEMS,
  };
}

/** Whether a picture link from Miro's API is one we may send the person's Miro token to. */
export function isMiroResourceUrl(raw: string) {
  try {
    const u = new URL(raw);
    if (process.env.MIRO_API_URL) return u.origin === new URL(process.env.MIRO_API_URL).origin;
    return u.protocol === "https:" && (u.hostname === "api.miro.com" || u.hostname.endsWith(".miro.com"));
  } catch {
    return false;
  }
}

/**
 * Copies one picture from Miro into a Schema board's storage. Answers the element's new src.
 * With `document`, copies a document item's file (a PDF, say) as it is, whatever its type, and answers its type and size too.
 */
export async function copyMiroImage(token: string, miroUrl: string, schemaBoardId: string, opts: { document?: boolean } = {}): Promise<{ src: string; animated?: boolean; type?: string; size?: number }> {
  if (!isMiroResourceUrl(miroUrl)) throw new MiroError(`Unexpected ${opts.document ? "document" : "picture"} link from Miro`, 400);
  const download = async (format: "original" | "preview") => {
    const u = new URL(miroUrl);
    u.searchParams.set("format", format);
    u.searchParams.set("redirect", "false");
    const { url } = await miroFetch(token)<{ url?: string }>(u.toString());
    if (!url) throw new MiroError("Miro didn't give a download link");
    // Only public https files (the local stand-in used in tests serves http).
    const fileUrl = new URL(url);
    if (!process.env.MIRO_API_URL) {
      if (fileUrl.protocol !== "https:") throw new MiroError("Unexpected download link from Miro");
      if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[)/.test(fileUrl.hostname)) throw new MiroError("Unexpected download link from Miro");
    }
    const res = await fetch(fileUrl, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new MiroError(`Miro's file storage answered ${res.status}`);
    return { file: res, type: (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase() };
  };
  let { file, type } = await download("original");
  const what = opts.document ? "file" : "picture";
  if (opts.document) {
    // Kept as it is (the asset route serves anything that isn't a picture, video or PDF as a plain download).
    // Miro's storage sometimes labels files generically; for those, the bytes say whether it's a PDF (see below).
    if (!/^[a-z]+\/[a-z0-9.+-]+$/.test(type) || type === "binary/octet-stream") type = "application/octet-stream";
  } else if (!IMAGE_TYPES.includes(type)) {
    // SVG and other formats Schema doesn't show: Miro also keeps a rendered preview of every picture.
    await file.body?.cancel().catch(() => {});
    const original = type;
    ({ file, type } = await download("preview"));
    if (!IMAGE_TYPES.includes(type)) throw new MiroError(`Not a picture Schema can show (${original || "unknown type"})`, 422);
  }

  const bucket = mediaBucket();
  const limit = bucket ? BUCKET_MAX_BYTES : DB_MAX_BYTES;
  const declared = Number(file.headers.get("content-length") ?? NaN);
  if (declared > limit) throw new MiroError(`The ${what} is too big to copy`, 413);
  const aid = randomBytes(16).toString("hex");
  if (bucket) {
    // Stream straight into object storage when the size is known, so big pictures don't sit in memory.
    const FLS = (globalThis as unknown as { FixedLengthStream?: new (n: number) => TransformStream }).FixedLengthStream;
    let value: ReadableStream | ArrayBuffer, size: number;
    if (FLS && Number.isFinite(declared) && file.body) {
      const fixed = new FLS(declared);
      file.body.pipeTo(fixed.writable).catch(() => {});
      value = fixed.readable; size = declared;
    } else {
      value = await file.arrayBuffer(); size = value.byteLength;
      if (size > limit) throw new MiroError(`The ${what} is too big to copy`, 413);
    }
    await bucket.put(aid, value, { httpMetadata: { contentType: type } });
    await db.asset.create({ data: { id: aid, boardId: schemaBoardId, mimeType: type, storage: "r2", size }, select: { id: true } });
    if (opts.document) return { src: `/api/assets/${aid}`, type, size };
  } else {
    const data = Buffer.from(await file.arrayBuffer());
    if (data.length > limit) throw new MiroError(`The ${what} is too big to copy`, 413);
    if (opts.document && type === "application/octet-stream" && data.subarray(0, 5).toString("latin1") === "%PDF-") type = "application/pdf";
    await createDbAsset(aid, schemaBoardId, type, data.length, data);
    if (opts.document) return { src: `/api/assets/${aid}`, type, size: data.length };
  }
  return { src: `/api/assets/${aid}`, animated: type === "image/gif" || undefined };
}

/** Gives imported elements stacking order: frames behind everything else, in Miro's order. */
export function stackImported(els: BoardElement[]): BoardElement[] {
  const z = Date.now();
  return els.map((x, i) => ({ ...x, z: x.type === "frame" ? z - 1000 + i : z + i }));
}
