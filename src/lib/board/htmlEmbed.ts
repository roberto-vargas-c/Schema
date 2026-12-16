// HTML embeds: small interactive pages (pasted, uploaded or written by the board AI) that run on the board.
//
// The page is somebody's code, so it never runs as part of Schema. It is stored as a file, served from another origin
// (EMBED_ORIGIN) with the headers below, and shown in a sandboxed frame. The frame gets an opaque origin of its own: no
// cookies, no storage, no way to reach the board, the API or the page around it, and no network beyond a few script and
// font CDNs. What is here is shared by the browser, the Next.js app and the Worker.

/** Largest page kept, in bytes. */
export const HTML_EMBED_MAX_BYTES = 512 * 1024;
/** How an embed's file is marked among a board's files; nothing else is ever served by the embed route. */
export const EMBED_MIME = "text/x-schema-embed";
/** Where embeds are served, on the embed origin: `/embed-html/<key>`. */
export const EMBED_PATH = "/embed-html/";
/** The page that shows code not saved yet (the dialog's preview); the code reaches it in a message. */
export const EMBED_PREVIEW_KEY = "preview";
/** Embeds one person runs at a time; starting another stops the one started first. */
export const MAX_RUNNING_EMBEDS = 6;
/** Height of the title strip drawn over an embed on the board. */
export const EMBED_HEADER = 34;
/** Room kept at the right of the title strip for a running embed's buttons: take a picture, full screen, stop. */
export const EMBED_STOP_ROOM = 116;

/**
 * What our own pages may do in their frame: run scripts, handle their own forms, and hold the pointer after a click (how
 * a 3D scene is walked through; Esc always gives it back). Nothing else.
 */
export const HTML_SANDBOX = "allow-scripts allow-forms allow-pointer-lock";
/**
 * Another site's page (a Claude artifact, a prototype…) keeps its own origin, or most pages would break; that origin is
 * theirs, not ours. It still can't navigate the board away or open dialogs.
 */
export const PAGE_SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups allow-presentation allow-pointer-lock";

/** CDNs a page may load scripts, styles and fonts from. Everything else on the network is closed, `fetch` included. */
const SCRIPT_CDNS = "https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com https://esm.sh";
const STYLE_CDNS = "https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com https://fonts.googleapis.com";
const FONT_CDNS = "https://fonts.gstatic.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com";

const origins = (list: (string | null | undefined)[]) => {
  const out = new Set<string>();
  for (const raw of list) {
    try { if (raw) out.add(new URL(raw).origin); } catch { /* not an address */ }
  }
  return [...out];
};

/**
 * The policy an embed is served with. `sandbox` gives the page an opaque origin even when its address is opened in a tab
 * of its own, and `frame-ancestors` lets only the app show it.
 */
export function embedCsp(appOrigins: (string | null | undefined)[]): string {
  const apps = origins(appOrigins);
  return [
    "default-src 'none'",
    `script-src 'unsafe-inline' 'unsafe-eval' blob: ${SCRIPT_CDNS}`,
    `style-src 'unsafe-inline' ${STYLE_CDNS}`,
    `font-src data: ${FONT_CDNS}`,
    "img-src data: blob:",
    "media-src data: blob:",
    "worker-src blob:",
    "connect-src 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors ${apps.length ? apps.join(" ") : "'self'"}`,
    `sandbox ${HTML_SANDBOX}`,
  ].join("; ");
}

/** Every header an embed goes out with. Each saved version has its own key, so it can be cached for good. */
export function embedHeaders(appOrigins: (string | null | undefined)[], cache = true): Record<string, string> {
  return {
    "content-type": "text/html; charset=utf-8",
    "content-security-policy": embedCsp(appOrigins),
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "permissions-policy": "accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), midi=(), payment=(), usb=(), xr-spatial-tracking=()",
    "cross-origin-resource-policy": "cross-origin",
    // The code view reads the page as text. It holds nothing private: whoever has the address can open it anyway.
    "access-control-allow-origin": "*",
    "x-robots-tag": "noindex, nofollow",
    "cache-control": cache ? "public, max-age=31536000, immutable" : "no-store",
  };
}

/** A key as the server makes them (128 random bits in hex). */
export const isEmbedKey = (key: string) => /^[0-9a-f]{32}$/.test(key);

/** The key in a request path, or null when the path isn't an embed's. */
export function embedKeyOf(pathname: string): string | null {
  if (!pathname.startsWith(EMBED_PATH)) return null;
  const key = pathname.slice(EMBED_PATH.length);
  return isEmbedKey(key) || key === EMBED_PREVIEW_KEY ? key : null;
}

/** Address of an embed. `origin` is EMBED_ORIGIN, or empty to use the app's own address (still sandboxed by its headers). */
export const embedSrc = (origin: string, key: string) => `${origin.replace(/\/+$/, "")}${EMBED_PATH}${key}`;

/**
 * Whether a request for an embed came to the right host. With an embed origin set, embeds are served only there, so
 * nobody's code is ever answered from the app's own address.
 */
export function onEmbedHost(requestHost: string, embedOrigin: string | null | undefined): boolean {
  if (!embedOrigin) return true;
  try { return new URL(embedOrigin).host.toLowerCase() === requestHost.toLowerCase(); } catch { return true; }
}

// ── Who added it ────────────────────────────────────────────────────────────
// The server writes who saved the page, and when, in a comment on the file's first line. The board's own record of an
// item's author can be changed by anyone who can edit the board; this line can't, so the "run" prompt shows this one.

export type EmbedStamp = { by: { id: string | null; name: string }; at: string };

const STAMP = /^<!--schema-embed (\{[^\n]*\})-->\n/;

/** Removes anything at the top that reads like our stamp, so a pasted page can't bring its own. */
function unstamped(html: string): string {
  let out = html.replace(/^﻿/, "");
  while (/^\s*<!--\s*schema-embed\b/i.test(out)) {
    const end = out.indexOf("-->");
    out = end < 0 ? "" : out.slice(end + 3);
  }
  return out.replace(/^\s+/, "");
}

/**
 * A few lines put right after the page's doctype so it can follow the board's light or dark mode: a frame from another
 * origin only ever sees the system's setting. The board says which mode it is in (in the address's #theme, and in a
 * message when it changes) and this sets the page's `color-scheme`, which `light-dark()` colors and form controls follow.
 */
export const THEME_HOOK = `<script>(function(){function t(v){if(v==="dark"||v==="light")document.documentElement.style.colorScheme=v}t((location.hash.match(/theme=(dark|light)/)||[])[1]);addEventListener("message",function(e){if(e.data&&e.data.type==="schema:theme")t(e.data.theme)})})()</script>\n`;

/**
 * A few more lines for pages that draw on a canvas (a 3D scene, a chart), so the board can put a picture of what the page
 * shows next to it. The page tells the board when it starts drawing (and whether in 3D), and answers a request from the
 * board with a JPEG of its largest canvas. A 3D canvas is asked to keep its last frame, or the picture would be empty.
 * Nothing but the page's own drawing goes out, and only to the board that frames it.
 */
export const VIEW_HOOK = `<script>(function(){var P=HTMLCanvasElement.prototype,g=P.getContext,told=0;function tell(gl){var v=gl?2:1;if(v>told){told=v;try{parent.postMessage({type:"schema:view",gl:gl},"*")}catch(e){}}}P.getContext=function(t,a){var gl=/webgl/.test(t);if(gl)a=Object.assign({},a,{preserveDrawingBuffer:true});var c=g.call(this,t,a);if(c)tell(gl);return c};function paper(el){for(;el&&el.nodeType===1;el=el.parentNode){var b=getComputedStyle(el).backgroundColor;if(b&&b!=="transparent"&&!/,\\s*0\\)$/.test(b))return b}return "#ffffff"}addEventListener("message",function(e){if(e.source!==parent||!e.data||e.data.type!=="schema:shot")return;var out={type:"schema:shot-result",n:e.data.n,url:null};try{var best=null,area=0,all=document.querySelectorAll("canvas");for(var i=0;i<all.length;i++){var r=all[i].getBoundingClientRect(),s=r.width*r.height;if(s>area&&all[i].width&&all[i].height){area=s;best=all[i]}}if(best){var k=Math.min(1,2400/Math.max(best.width,best.height)),c=document.createElement("canvas");c.width=Math.max(1,Math.round(best.width*k));c.height=Math.max(1,Math.round(best.height*k));var x=g.call(c,"2d");x.fillStyle=paper(best);x.fillRect(0,0,c.width,c.height);x.drawImage(best,0,0,c.width,c.height);out.url=c.toDataURL("image/jpeg",0.92)}}catch(err){}parent.postMessage(out,"*")})})()</script>\n`;

/** The lines the server puts in: stripped before the code is shown, and before they are put in again. */
const withoutHooks = (page: string) => page.replace(THEME_HOOK, "").replace(VIEW_HOOK, "");

/** The page as it runs: a whole page (see asPage) with the hooks after its doctype. */
export function runnable(html: string): string {
  const page = withoutHooks(asPage(html));
  const doctype = page.match(/^<!doctype[^>]*>\s*/i)?.[0] ?? "";
  return `${doctype || "<!doctype html>\n"}${THEME_HOOK}${VIEW_HOOK}${page.slice(doctype.length)}`;
}

/** The file to store: the stamp, then the page. */
export function stampEmbed(html: string, stamp: EmbedStamp): string {
  const by = { id: stamp.by.id, name: stamp.by.name.replace(/\s+/g, " ").trim().slice(0, 80) };
  // No "<", ">" or "-" in the line, so nothing in a name can close the comment.
  const json = JSON.stringify({ by, at: stamp.at }).replace(/[<>-]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return `<!--schema-embed ${json}-->\n${runnable(unstamped(html))}`;
}

/** Splits a stored file into its stamp (null when it has none) and the page as it was written. */
export function readStamp(file: string): { stamp: EmbedStamp | null; html: string } {
  const m = file.match(STAMP);
  if (!m) return { stamp: null, html: file };
  try {
    const j = JSON.parse(m[1]) as { by?: { id?: unknown; name?: unknown }; at?: unknown };
    if (typeof j.by?.name !== "string" || typeof j.at !== "string") return { stamp: null, html: file };
    // The code as the person wrote it: without the hook the server put in.
    return { stamp: { by: { id: typeof j.by.id === "string" ? j.by.id : null, name: j.by.name }, at: j.at }, html: withoutHooks(file.slice(m[0].length)) };
  } catch {
    return { stamp: null, html: file };
  }
}

/** Byte length of text as stored (UTF-8). */
export const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;

/** A name for a page: its <title>, else its first heading. */
export function htmlTitle(html: string): string | null {
  const pick = (re: RegExp) => html.match(re)?.[1]?.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
  const t = pick(/<title[^>]*>([\s\S]{0,200}?)<\/title>/i) || pick(/<h1[^>]*>([\s\S]{0,200}?)<\/h1>/i);
  return t ? t.slice(0, 80) : null;
}

/** Whether pasted text is a page (so it opens in the code dialog) rather than a note. */
export function looksLikeHtmlPage(text: string): boolean {
  const t = text.trimStart().slice(0, 400).toLowerCase();
  return t.startsWith("<!doctype html") || t.startsWith("<html") || (/^<(head|body|style|script|div|svg|canvas)\b/.test(t) && /<\/(script|style|html|body)>/i.test(text));
}

/** A bare fragment gets a page around it, so it renders in standards mode with sensible defaults. */
export function asPage(html: string): string {
  const t = html.trim();
  if (/^<!doctype html/i.test(t) || /^<html[\s>]/i.test(t)) return t;
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n</head>\n<body>\n${t}\n</body>\n</html>`;
}

// ── Pages from other sites ──────────────────────────────────────────────────

/**
 * A page to show live on the board, from what was pasted: a published Claude artifact's link, or the "embed code"
 * (an <iframe> snippet) a site hands out. Null for anything else, which stays an ordinary link card. Only https.
 */
export function liveUrlFor(raw: string): { url: string; site: string } | null {
  const text = raw.trim();
  const snippet = /<iframe\b/i.test(text);
  let address = text;
  if (snippet) {
    const src = text.match(/<iframe\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    address = (src?.[1] ?? src?.[2] ?? src?.[3] ?? "").replace(/&amp;/g, "&").trim();
  }
  let u: URL;
  try { u = new URL(address); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  // A published artifact: claude.ai/public/artifacts/<id>, shown through its embed address on claude.site.
  const artifact = (host === "claude.ai" || host === "claude.site") ? u.pathname.match(/^\/public\/artifacts\/([0-9a-f-]{16,64})(?:\/embed)?\/?$/i) : null;
  if (artifact) return { url: `https://claude.site/public/artifacts/${artifact[1]}/embed`, site: "Claude" };
  return snippet ? { url: u.href, site: host } : null;
}

/**
 * A link to an artifact page on claude.ai (claude.ai/artifact/<id>, claude.ai/code/artifact/<id>). Unlike a published
 * chat artifact's embed address, claude.ai answers these pages with `frame-ancestors 'self'`: no other site may show
 * them in a frame, so on a board they can only be a card that opens the artifact in a tab of its own.
 */
export function isClaudeArtifactLink(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && u.hostname.toLowerCase().replace(/^www\./, "") === "claude.ai" && /^\/(code\/)?artifact\/[\w-]{6,}\/?$/.test(u.pathname);
  } catch {
    return false;
  }
}

/** An address that may go in a frame: https only (never `javascript:` or `data:`), whatever the board's content says. */
export function safeFrameUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * The page behind the dialog's preview. It waits for the code in a message from the app and writes it over itself, so
 * unsaved code runs under the same headers, on the same separate origin, as a saved embed.
 */
export function previewShell(appOrigins: (string | null | undefined)[]): string {
  const apps = JSON.stringify(origins(appOrigins));
  return `<!doctype html><meta charset="utf-8"><title>Preview</title><script>
(function () {
  var apps = ${apps};
  addEventListener("message", function (e) {
    if (apps.indexOf(e.origin) < 0 || !e.data || e.data.type !== "schema:embed-preview" || typeof e.data.html !== "string") return;
    document.open(); document.write(e.data.html); document.close();
  });
  for (var i = 0; i < apps.length; i++) parent.postMessage({ type: "schema:embed-ready" }, apps[i]);
})();
</script>`;
}
