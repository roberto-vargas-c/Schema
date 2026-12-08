// GIF search for the sticker picker, through KLIPY (https://klipy.com), with KLIPY_API_KEY kept on the server.
// Google closed the Tenor API to new apps on June 30, 2026, and KLIPY is the free replacement most apps moved to
// (its API is free for apps; a test key works at once, production access is asked for in KLIPY's partner panel).
// Without a key the picker shows no search, and uploading, pasting or dropping GIFs still works.

export type GifResult = {
  id: string;
  title: string;
  /** Small animated preview for the picker grid. */
  preview: string;
  /** The GIF that goes on the board (medium size, so boards stay light). */
  url: string;
  width: number;
  height: number;
};
export type GifPage = { items: GifResult[]; page: number; hasNext: boolean };

export const gifSearchEnabled = () => !!process.env.KLIPY_API_KEY;

/** A file on KLIPY's CDN, as GIF search results link to (the only GIFs the board copies for the picker). */
export const isGifSearchFile = (u: URL) => u.protocol === "https:" && !u.username && !u.password && /(^|\.)klipy\.com$/i.test(u.hostname);

const base = () => (process.env.KLIPY_API_URL || "https://api.klipy.com").replace(/\/$/, "");
/** Content rating: g, pg, pg-13 or r. */
const rating = () => (/^(g|pg|pg-13|r)$/.test(process.env.GIF_RATING ?? "") ? process.env.GIF_RATING! : "pg-13");

type Format = { url?: string; width?: number; height?: number; size?: number };
type Sizes = Partial<Record<"hd" | "md" | "sm" | "xs", Partial<Record<"gif" | "webp" | "mp4" | "jpg", Format>>>>;
type RawItem = { id?: string | number; slug?: string; title?: string; type?: string; file?: Sizes; files?: Sizes };

/** Turns one KLIPY result into ours, or null when it has no GIF file (KLIPY also mixes in ads and clips). */
export function toGifResult(raw: RawItem): GifResult | null {
  const f = raw.file ?? raw.files;
  if (!f || (raw.type && raw.type !== "gif")) return null;
  const full = f.md?.gif ?? f.hd?.gif ?? f.sm?.gif;
  const small = f.sm?.webp ?? f.sm?.gif ?? f.xs?.webp ?? f.xs?.gif ?? full;
  if (!full?.url || !small?.url) return null;
  const width = Number(full.width) || 0, height = Number(full.height) || 0;
  if (!/^https:\/\//.test(full.url) || !/^https:\/\//.test(small.url)) return null;
  return { id: String(raw.id ?? raw.slug ?? full.url), title: (raw.title ?? "").slice(0, 120), preview: small.url, url: full.url, width, height };
}

export function parseGifPage(json: unknown): GifPage {
  const d = (json as { data?: { data?: RawItem[]; current_page?: number; has_next?: boolean } })?.data;
  const items = (Array.isArray(d?.data) ? d!.data : []).map(toGifResult).filter((x): x is GifResult => !!x);
  return { items, page: Number(d?.current_page) || 1, hasNext: !!d?.has_next };
}

/** Trending GIFs when `q` is empty, search results otherwise. */
export async function searchGifs(q: string, page: number): Promise<GifPage> {
  const key = process.env.KLIPY_API_KEY;
  if (!key) throw new Error("not set up");
  const query = q.trim().slice(0, 100);
  const u = new URL(`${base()}/api/v1/${encodeURIComponent(key)}/gifs/${query ? "search" : "trending"}`);
  if (query) u.searchParams.set("q", query);
  u.searchParams.set("page", String(Math.max(1, Math.min(50, Math.floor(page) || 1))));
  u.searchParams.set("per_page", "24");
  u.searchParams.set("rating", rating());
  const res = await fetch(u, { signal: AbortSignal.timeout(8000), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`KLIPY answered ${res.status}`);
  return parseGifPage(await res.json());
}

