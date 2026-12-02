// Reading a link's preview (title, description, picture) out of a page, for link cards on the board.

export interface LinkPreview {
  title: string | null;
  description: string | null;
  site: string;
  /** Absolute http(s) address of the page's preview picture, if it names one. */
  image: string | null;
}

const NAMED: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };

export function decodeEntities(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
    }
    return NAMED[code.toLowerCase()] ?? all;
  });
}

function clean(s: string | undefined, max = 300) {
  const v = s ? decodeEntities(s).replace(/\s+/g, " ").trim().slice(0, max) : "";
  return v || undefined;
}

/** The content of a <meta property|name="prop" content="…">, in either attribute order. */
export function metaTag(html: string, prop: string) {
  const p = prop.replace(/[.:]/g, (c) => `\\${c}`);
  const m = html.match(new RegExp(`<meta[^>]+(?:property|name)\\s*=\\s*["']${p}["'][^>]*content\\s*=\\s*("[^"]*"|'[^']*')`, "i")) ??
    html.match(new RegExp(`<meta[^>]+content\\s*=\\s*("[^"]*"|'[^']*')[^>]*(?:property|name)\\s*=\\s*["']${p}["']`, "i"));
  return m ? clean(m[1].slice(1, -1)) : undefined;
}

/** An http(s) address resolved against the page it came from, or null. */
export function absoluteUrl(raw: string | undefined, base: URL): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw, base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch { return null; }
}

export function hostLabel(u: URL) {
  return u.hostname.replace(/^www\./, "");
}

/** Title, description, site name and preview picture from a page's HTML (Open Graph, Twitter cards, then plain tags). */
export function parsePreview(html: string, page: URL): LinkPreview {
  const linkImage = html.match(/<link[^>]+rel\s*=\s*["']image_src["'][^>]*href\s*=\s*["']([^"']+)["']/i)?.[1];
  return {
    title: metaTag(html, "og:title") ?? metaTag(html, "twitter:title") ?? clean(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]) ?? null,
    description: metaTag(html, "og:description") ?? metaTag(html, "twitter:description") ?? metaTag(html, "description") ?? null,
    site: metaTag(html, "og:site_name") ?? hostLabel(page),
    image: absoluteUrl(
      metaTag(html, "og:image:secure_url") ?? metaTag(html, "og:image") ?? metaTag(html, "og:image:url") ??
      metaTag(html, "twitter:image") ?? metaTag(html, "twitter:image:src") ?? (linkImage ? decodeEntities(linkImage) : undefined),
      page,
    ),
  };
}

/** The video id of a YouTube watch, short, shorts or embed link, or null. */
export function youtubeId(raw: string | URL): string | null {
  let u: URL;
  try { u = typeof raw === "string" ? new URL(raw) : raw; } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  let id: string | null | undefined = null;
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = u.searchParams.get("v") ?? u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]+)/)?.[1];
  } else if (host === "youtu.be") {
    id = u.pathname.slice(1).split("/")[0];
  }
  return id && /^[\w-]{6,20}$/.test(id) ? id : null;
}

/** Sites whose pages don't serve a usable preview to servers, but answer oEmbed. */
export function oembedEndpoint(u: URL): string | null {
  const host = u.hostname.replace(/^www\./, "");
  if (youtubeId(u)) return `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(u.href)}`;
  if (host === "vimeo.com" || host === "player.vimeo.com") return `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(u.href)}`;
  return null;
}

/** Fills a preview from an oEmbed answer. */
export function fromOembed(json: unknown, page: URL): LinkPreview {
  const j = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const str = (k: string) => (typeof j[k] === "string" ? clean(j[k] as string) : undefined);
  const yt = youtubeId(page);
  return {
    title: str("title") ?? null,
    description: str("author_name") ?? null,
    site: str("provider_name") ?? hostLabel(page),
    // YouTube's oEmbed picture (hqdefault) is 4:3 with black bars; mqdefault is the same frame at 16:9 and always exists.
    image: yt ? `https://i.ytimg.com/vi/${yt}/mqdefault.jpg` : absoluteUrl(str("thumbnail_url"), page),
  };
}
