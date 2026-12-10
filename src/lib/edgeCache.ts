// Files that never change (pictures on boards, their small previews, profile pictures) are kept in Cloudflare's edge cache, so
// the database is asked for each one about once per region instead of once per browser. Every byte read from the database
// counts against the database host's network transfer; bytes served from the edge cache don't.
//
// This doesn't widen who can see a file: these addresses already work for anyone who has them (the 128-bit asset id is the
// capability), and anything that depends on who is asking (downloads) is never stored. The edge cache only exists on the
// app's own domain (not on *.workers.dev) and not on Node hosts; without it every request is simply answered as before.
import { getCloudflareContext } from "@opennextjs/cloudflare";

/** How long the edge keeps a file. Shorter than the year browsers keep it, so a deleted board's pictures leave the edge within a month. */
export const EDGE_SECONDS = 30 * 24 * 60 * 60;

export type EdgeCache = {
  match(key: Request): Promise<Response | undefined>;
  put(key: Request, res: Response): Promise<void>;
};
export type Edge = { cache: EdgeCache; waitUntil(p: Promise<unknown>): void };

const onWorkers = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";

function workersEdge(): Edge | null {
  if (!onWorkers) return null;
  try {
    const cache = (globalThis as unknown as { caches?: { default?: EdgeCache } }).caches?.default;
    const { ctx } = getCloudflareContext();
    return cache ? { cache, waitUntil: (p) => ctx.waitUntil(p) } : null;
  } catch {
    return null;
  }
}

/** Parameters that don't change what is sent: who is asking (never checked for showing a file) and the cache-busting version. */
const IGNORED = new Set(["share", "board"]);

/**
 * The address a request's answer is kept under, or null when it must not come from the cache: anything but a GET, and any
 * address with a parameter that changes the answer (`download`, `name`). `v` (a profile picture's version) stays in the key.
 */
export function edgeCacheKey(req: Request): string | null {
  if (req.method !== "GET") return null;
  const url = new URL(req.url);
  for (const k of url.searchParams.keys()) if (!IGNORED.has(k) && k !== "v") return null;
  const v = url.searchParams.get("v");
  return `${url.origin}${url.pathname}${v ? `?v=${encodeURIComponent(v)}` : ""}`;
}

/** Only whole, successful answers marked as never changing are kept. */
function keepable(res: Response) {
  const cc = res.headers.get("cache-control") ?? "";
  return res.status === 200 && cc.includes("immutable") && !cc.includes("no-store") && !res.headers.has("set-cookie");
}

/**
 * Answers `req` from the edge cache when it can, and otherwise with `make()`, keeping that answer for next time. The browser is
 * sent the same headers either way (the cache-control `make` chose); only the stored copy is marked public, which the edge needs
 * to keep it. Byte ranges of a stored file are cut by the cache itself.
 */
export async function edgeCached(req: Request, make: () => Promise<Response>, edge: Edge | null = workersEdge()): Promise<Response> {
  const key = edge && edgeCacheKey(req);
  if (!edge || !key) return make();
  const range = req.headers.get("range");
  const keyReq = new Request(key, range ? { headers: { range } } : undefined);
  try {
    const hit = await edge.cache.match(keyReq);
    if (hit) {
      const headers = new Headers(hit.headers);
      headers.set("cache-control", headers.get("x-browser-cache-control") ?? "private, max-age=31536000, immutable");
      headers.delete("x-browser-cache-control");
      return new Response(hit.body, { status: hit.status, headers });
    }
  } catch { /* the cache is a shortcut: answer from the source */ }
  const res = await make();
  if (!keepable(res) || !res.body) return res;
  try {
    const [toBrowser, toEdge] = res.body.tee();
    const headers = new Headers(res.headers);
    headers.set("x-browser-cache-control", res.headers.get("cache-control") ?? "");
    headers.set("cache-control", `public, max-age=${EDGE_SECONDS}, immutable`);
    edge.waitUntil(edge.cache.put(new Request(key), new Response(toEdge, { status: 200, headers })).catch(() => {}));
    return new Response(toBrowser, { status: res.status, headers: res.headers });
  } catch {
    return res;
  }
}
