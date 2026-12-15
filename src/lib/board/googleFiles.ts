// Google files on a board: Docs, Sheets, Slides, Forms, Drawings, other Drive files, Drive folders and Maps.
// A Google item is a link card (an "embed" element) that also knows which Google file it is (`google`), so the board can show
// the file live in a frame. Google serves that frame straight to each person's browser with their own Google sign-in: nothing of
// the file passes through Schema's servers or its database, which only keep the link, the title and the kind.
// The one exception is a picture someone chooses to put on the board as a normal image: their browser fetches it from Drive and
// uploads it like a dropped file (see downloadDriveFile).

export type GoogleKind = "document" | "spreadsheet" | "presentation" | "form" | "drawing" | "file" | "folder" | "map";

export type GoogleRef = {
  kind: GoogleKind;
  /** The file's id in Google Drive ("" for a map that isn't a Drive file). */
  id: string;
  /** Sheets: the tab the link pointed at. */
  gid?: string;
  /** Slides: the slide the link pointed at. */
  slide?: string;
  /** Older shared files need this key next to their id. */
  resourceKey?: string;
  /** "Published to the web" (a /d/e/… address): anyone can see it, no Google sign-in needed. */
  published?: boolean;
  /** Maps: the address the frame shows. */
  src?: string;
};

export const GOOGLE_KINDS: Record<GoogleKind, { label: string; color: string; width: number; height: number }> = {
  document: { label: "Google Docs", color: "#4285f4", width: 480, height: 620 },
  spreadsheet: { label: "Google Sheets", color: "#0f9d58", width: 720, height: 460 },
  presentation: { label: "Google Slides", color: "#f4b400", width: 640, height: 430 },
  form: { label: "Google Forms", color: "#7248b9", width: 520, height: 640 },
  drawing: { label: "Google Drawings", color: "#db4437", width: 560, height: 460 },
  file: { label: "Google Drive", color: "#5f6368", width: 520, height: 420 },
  folder: { label: "Google Drive folder", color: "#5f6368", width: 360, height: 120 },
  map: { label: "Google Maps", color: "#ea4335", width: 560, height: 420 },
};

/** Height of the bar with the icon and title, above the live file. */
export const GOOGLE_HEADER = 40;

const ID = /^[A-Za-z0-9_-]{10,200}$/;
const DOC_PATHS: Record<string, GoogleKind> = {
  document: "document", spreadsheets: "spreadsheet", presentation: "presentation", forms: "form", drawings: "drawing", file: "file",
};

/** The Google file a link points at, or null for any other link (short links like forms.gle can't be read without opening them). */
export function googleFileFromUrl(raw: string): GoogleRef | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.toLowerCase();
  const parts = u.pathname.split("/").filter(Boolean);
  const key = u.searchParams.get("resourcekey");
  const withKey = (r: GoogleRef): GoogleRef => (key && /^[A-Za-z0-9_-]{1,100}$/.test(key) ? { ...r, resourceKey: key } : r);

  if (host === "docs.google.com") {
    const kind = DOC_PATHS[parts[0] ?? ""];
    if (!kind) return null;
    // /document/d/<id>/…, /document/u/0/d/<id>/…, and published files at /document/d/e/<id>/pub
    const d = parts.indexOf("d");
    if (d < 0) return null;
    const published = parts[d + 1] === "e";
    const id = parts[d + (published ? 2 : 1)] ?? "";
    if (!ID.test(id)) return null;
    const ref: GoogleRef = { kind, id, ...(published ? { published: true } : {}) };
    if (kind === "spreadsheet") {
      const gid = u.searchParams.get("gid") ?? /[#&]gid=(\d+)/.exec(u.hash)?.[1];
      if (gid && /^\d{1,12}$/.test(gid)) ref.gid = gid;
    }
    if (kind === "presentation") {
      const slide = u.searchParams.get("slide") ?? /[#&]slide=([\w.-]+)/.exec(u.hash)?.[1];
      if (slide && /^[\w.-]{1,80}$/.test(slide)) ref.slide = slide;
    }
    return withKey(ref);
  }
  if (host === "drive.google.com") {
    const f = parts.indexOf("folders");
    if (parts[0] === "drive" && f > 0 && ID.test(parts[f + 1] ?? "")) return withKey({ kind: "folder", id: parts[f + 1] });
    const d = parts.indexOf("d");
    if (parts[0] === "file" && d > 0 && ID.test(parts[d + 1] ?? "")) return withKey({ kind: "file", id: parts[d + 1] });
    const id = u.searchParams.get("id") ?? "";
    if ((parts[0] === "open" || parts[0] === "uc" || parts[0] === "thumbnail") && ID.test(id)) return withKey({ kind: "file", id });
    return null;
  }
  if ((host === "www.google.com" || host === "google.com" || host === "maps.google.com") && (parts[0] === "maps" || host === "maps.google.com")) {
    const rest = host === "maps.google.com" && parts[0] !== "maps" ? parts : parts.slice(1);
    // A map someone made in My Maps.
    if (rest[0] === "d") {
      const mid = u.searchParams.get("mid") ?? "";
      return ID.test(mid) ? { kind: "map", id: mid, src: `https://www.google.com/maps/d/embed?mid=${mid}` } : null;
    }
    // The address Google Maps gives under Share → Embed a map.
    if (rest[0] === "embed" && u.searchParams.get("pb")) return { kind: "map", id: "", src: `https://www.google.com/maps/embed?pb=${encodeURIComponent(u.searchParams.get("pb")!)}` };
    // A place, a search or a spot on the map: /maps/place/<name>/@<lat>,<lng>,<zoom>z or /maps/@<lat>,<lng>,<zoom>z or ?q=
    const at = /^@(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)(?:,(\d{1,2}(?:\.\d+)?)z)?/.exec(rest.find((p) => p.startsWith("@")) ?? "");
    const named = (rest[0] === "place" || rest[0] === "search") && rest[1] ? safeDecode(rest[1]).replace(/\+/g, " ") : u.searchParams.get("q") ?? u.searchParams.get("query") ?? "";
    const q = named.trim().slice(0, 200) || (at ? `${at[1]},${at[2]}` : "");
    if (!q) return null;
    const zoom = at?.[3] ? Math.round(Number(at[3])) : named ? 15 : 14;
    return { kind: "map", id: "", src: `https://www.google.com/maps?q=${encodeURIComponent(q)}&z=${Math.min(21, Math.max(1, zoom))}&output=embed` };
  }
  return null;
}

function safeDecode(s: string) { try { return decodeURIComponent(s); } catch { return s; } }

const MIME_KINDS: Record<string, GoogleKind> = {
  "application/vnd.google-apps.document": "document",
  "application/vnd.google-apps.spreadsheet": "spreadsheet",
  "application/vnd.google-apps.presentation": "presentation",
  "application/vnd.google-apps.form": "form",
  "application/vnd.google-apps.drawing": "drawing",
  "application/vnd.google-apps.folder": "folder",
  "application/vnd.google-apps.map": "map",
};

/** A file picked in Google Drive, by its id and media type. */
export function googleFileFromMime(id: string, mimeType: string | undefined, resourceKey?: string): GoogleRef | null {
  if (!ID.test(id)) return null;
  const kind = MIME_KINDS[mimeType ?? ""] ?? "file";
  if (kind === "map") return { kind, id, src: `https://www.google.com/maps/d/embed?mid=${id}` };
  return { kind, id, ...(resourceKey && /^[A-Za-z0-9_-]{1,100}$/.test(resourceKey) ? { resourceKey } : {}) };
}

const PICTURE_MIME = /^image\/(jpeg|png|gif|webp|avif|bmp|svg\+xml)$/i;
const PICTURE_NAME = /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i;

/**
 * True for a Drive file that is a picture the board can show as a normal image: by its media type when Google gave one (the
 * picker does), by its name otherwise (an item already on the board only keeps its title).
 */
export function googlePictureLike(r: GoogleRef, mimeType?: string | null, name?: string | null): boolean {
  if (r.kind !== "file" || r.published || !r.id) return false;
  return mimeType ? PICTURE_MIME.test(mimeType) : PICTURE_NAME.test((name ?? "").trim());
}

const rk = (r: GoogleRef, first: boolean) => (r.resourceKey ? `${first ? "?" : "&"}resourcekey=${r.resourceKey}` : "");

/** Where the file opens in Google, in a tab of its own. */
export function googleOpenUrl(r: GoogleRef, fallback = ""): string {
  const e = r.published ? "e/" : "";
  switch (r.kind) {
    case "document": return `https://docs.google.com/document/d/${e}${r.id}/${r.published ? "pub" : "edit"}${rk(r, true)}`;
    case "spreadsheet": return `https://docs.google.com/spreadsheets/d/${e}${r.id}/${r.published ? "pubhtml" : "edit"}${rk(r, true)}${r.gid ? `#gid=${r.gid}` : ""}`;
    case "presentation": return `https://docs.google.com/presentation/d/${e}${r.id}/${r.published ? "pub" : "edit"}${rk(r, true)}${r.slide ? `#slide=${r.slide}` : ""}`;
    case "form": return `https://docs.google.com/forms/d/${e}${r.id}/viewform`;
    case "drawing": return `https://docs.google.com/drawings/d/${e}${r.id}/${r.published ? "pub" : "edit"}${rk(r, true)}`;
    case "file": return `https://drive.google.com/file/d/${r.id}/view${rk(r, true)}`;
    case "folder": return `https://drive.google.com/drive/folders/${r.id}${rk(r, true)}`;
    case "map": return fallback || (r.id ? `https://www.google.com/maps/d/viewer?mid=${r.id}` : r.src ?? "https://www.google.com/maps");
  }
}

/** The address of the frame that shows the file live; null for kinds that only open in Google (folders). */
export function googlePreviewUrl(r: GoogleRef): string | null {
  switch (r.kind) {
    case "document": return r.published ? `https://docs.google.com/document/d/e/${r.id}/pub?embedded=true` : `https://docs.google.com/document/d/${r.id}/preview${rk(r, true)}`;
    case "spreadsheet":
      return r.published ? `https://docs.google.com/spreadsheets/d/e/${r.id}/pubhtml?widget=true&headers=false${r.gid ? `&gid=${r.gid}` : ""}`
        : `https://docs.google.com/spreadsheets/d/${r.id}/preview${rk(r, true)}${r.gid ? `#gid=${r.gid}` : ""}`;
    case "presentation":
      return r.published ? `https://docs.google.com/presentation/d/e/${r.id}/embed?start=false&loop=false`
        : `https://docs.google.com/presentation/d/${r.id}/preview${rk(r, true)}${r.slide ? `${r.resourceKey ? "&" : "?"}slide=${r.slide}` : ""}`;
    case "form": return `https://docs.google.com/forms/d/${r.published ? "e/" : ""}${r.id}/viewform?embedded=true`;
    case "drawing": return r.published ? `https://docs.google.com/drawings/d/e/${r.id}/pub?w=960` : `https://docs.google.com/drawings/d/${r.id}/preview${rk(r, true)}`;
    case "file": return `https://drive.google.com/file/d/${r.id}/preview${rk(r, true)}`;
    case "folder": return null;
    case "map": return r.src && /^https:\/\/www\.google\.com\/maps[/?]/.test(r.src) ? r.src : null;
  }
}

/**
 * A tiny picture of the file that Google only serves to people who can open it. The board loads it in the person's browser
 * (with their Google sign-in) to learn whether the live frame would work for them, before showing the frame. Null for kinds
 * that need no check: published files, forms and maps are open to anyone.
 */
export function googleAccessProbeUrl(r: GoogleRef): string | null {
  if (r.published || !r.id) return null;
  if (r.kind === "form" || r.kind === "map" || r.kind === "folder") return null;
  return `https://drive.google.com/thumbnail?id=${r.id}&sz=w64${rk(r, false)}`;
}

/** What Google appends to a page's title ("Budget - Google Sheets"), taken off; "" for its sign-in pages. */
export function cleanGoogleTitle(title: string | null | undefined): string {
  const t = (title ?? "").replace(/\s+/g, " ").trim();
  if (!t || /^(sign in|google (docs|sheets|slides|forms|drawings|drive|maps|accounts?))\b/i.test(t) || /sign-?in/i.test(t)) return "";
  return t.replace(/\s[-–]\s(Google (Docs|Sheets|Slides|Forms|Drawings|Drive|Maps|My Maps))$/i, "").trim().slice(0, 200);
}

// ── A range of a spreadsheet as a table on the board ──

export const SHEET_TABLE_MAX = { rows: 60, cols: 20, cell: 300 };

/** A range as people type it ("A1:D20", "Budget!A1:D20", "'Q3 costs'!B2:F", or a tab's name); "" for none. Null when it can't be one. */
export function cleanRange(raw: string): string | null {
  const s = raw.trim();
  if (!s) return "";
  if (s.length > 200 || /[\u0000-\u001f]/.test(s)) return null;
  const bang = s.lastIndexOf("!");
  const cells = bang >= 0 ? s.slice(bang + 1) : s;
  const a1 = /^\$?[A-Za-z]{1,3}\$?\d{0,7}(:\$?[A-Za-z]{0,3}\$?\d{0,7})?$/;
  if (bang >= 0) return a1.test(cells) && bang > 0 ? s : null;
  return s;
}

/** True when a range without "!" is cells ("A1:D20") and not a tab's name. */
export const isCellRange = (s: string) => /^\$?[A-Za-z]{1,3}\$?\d{1,7}(:\$?[A-Za-z]{0,3}\$?\d{0,7})?$/.test(s) || /^\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}$/.test(s);

/** A tab's name as a range needs it: quoted, unless it is plain letters and digits. */
export const quoteSheet = (name: string) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`);

/** The values of a range as a table's cells: every row the same length, empty rows and columns at the end left out, sizes capped. */
export function cellsFromValues(values: unknown, max = SHEET_TABLE_MAX): { cells: string[][]; cut: boolean } {
  const rows = Array.isArray(values) ? values.filter(Array.isArray) as unknown[][] : [];
  const text = rows.map((r) => r.map((v) => (v == null ? "" : String(v))));
  while (text.length && text[text.length - 1].every((c) => !c.trim())) text.pop();
  let cols = 0;
  for (const r of text) for (let i = r.length - 1; i >= cols; i--) if (r[i].trim()) { cols = i + 1; break; }
  const cut = text.length > max.rows || cols > max.cols;
  const nCols = Math.min(cols, max.cols);
  const cells = text.slice(0, max.rows).map((r) => Array.from({ length: nCols }, (_, i) => (r[i] ?? "").slice(0, max.cell)));
  return { cells, cut };
}

/** Each kind's mark, drawn in white lines on a 22 × 22 square of the kind's color. */
export const GOOGLE_ICONS: Record<GoogleKind, string> = {
  document: "M6 7h10M6 11h10M6 15h6.5",
  spreadsheet: "M5.5 6.5h11v9h-11zM5.5 11h11M11 6.5v9",
  presentation: "M5.5 7.5h11v7h-11zM8.5 11h5",
  form: "M9.5 7.5h6.5M9.5 11h6.5M9.5 14.5h6.5M6 7.5h.6M6 11h.6M6 14.5h.6",
  drawing: "M5.5 9.5h6.5v6.5h-6.5zM16.5 8.5a3.5 3.5 0 1 1-7 0a3.5 3.5 0 0 1 7 0z",
  file: "M7 5.5h5l3.5 3.5v7.5h-8.5zM12 5.5v3.5h3.5",
  folder: "M5 7.5h4.5l1.5 1.5h6v7h-12z",
  map: "M11 17s-4.5-4.3-4.5-7.5a4.5 4.5 0 0 1 9 0c0 3.2-4.5 7.5-4.5 7.5zM11 8.2a1.3 1.3 0 1 0 0 2.6a1.3 1.3 0 0 0 0-2.6z",
};
