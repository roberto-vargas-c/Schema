import type { FolderElement, FolderFile } from "./types";
import { tr, trn } from "@/lib/i18n";

/** What a file in a folder is, for its icon and whether it can be previewed. */
export type FileKind = "image" | "video" | "pdf" | "doc" | "sheet" | "slides" | "cad" | "model" | "archive" | "audio" | "text" | "file";

const BY_EXT: Record<string, FileKind> = {
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", svg: "image", heic: "image", tif: "image", tiff: "image", bmp: "image", avif: "image",
  mp4: "video", m4v: "video", mov: "video", webm: "video", ogv: "video", avi: "video",
  pdf: "pdf",
  doc: "doc", docx: "doc", odt: "doc", rtf: "doc", pages: "doc",
  xls: "sheet", xlsx: "sheet", csv: "sheet", ods: "sheet", numbers: "sheet",
  ppt: "slides", pptx: "slides", key: "slides", odp: "slides",
  dwg: "cad", dxf: "cad", dwf: "cad", rvt: "cad", rfa: "cad", ifc: "cad", pln: "cad", vwx: "cad",
  skp: "model", "3dm": "model", obj: "model", fbx: "model", stl: "model", glb: "model", gltf: "model", blend: "model", max: "model", c4d: "model",
  zip: "archive", rar: "archive", "7z": "archive", tar: "archive", gz: "archive",
  mp3: "audio", wav: "audio", m4a: "audio", aac: "audio", ogg: "audio", flac: "audio",
  txt: "text", md: "text", json: "text", xml: "text",
};

export const extOf = (name: string) => name.match(/\.([a-z0-9]{1,5})$/i)?.[1].toLowerCase() ?? "";

export function kindOfFile(f: Pick<FolderFile, "name" | "type">): FileKind {
  const t = f.type || "";
  if (/^image\/(png|jpeg|gif|webp)$/.test(t)) return "image";
  if (/^video\//.test(t)) return "video";
  if (t === "application/pdf") return "pdf";
  return BY_EXT[extOf(f.name)] ?? (t.startsWith("audio/") ? "audio" : t.startsWith("text/") ? "text" : "file");
}

/**
 * The name a file gets when someone types a new one: tidied, and with its extension kept when they left it off
 * ("Site plan" for "plan.pdf" becomes "Site plan.pdf"). A different known extension typed on purpose stays. Nothing typed keeps the old name.
 */
export function renamedFile(old: string, typed: string) {
  // eslint-disable-next-line no-control-regex
  const name = typed.replace(/[\u0000-\u001f\u007f\\/]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+$/, "");
  if (!name) return old;
  const ext = extOf(old), now = extOf(name);
  const keep = ext && now !== ext && !(now in BY_EXT) ? `.${ext}` : "";
  const max = 120 - keep.length;
  return (name.length > max ? name.slice(0, max).trim() : name) + keep;
}

/** How much of a file's name to select when renaming starts: everything before its extension. */
export const baseLength = (name: string) => (extOf(name) && name.lastIndexOf(".") > 0 ? name.lastIndexOf(".") : name.length);

/** Pictures and videos the board can show (the server serves only those inline; the rest are downloads). */
export function canPreview(f: Pick<FolderFile, "name" | "type">) {
  const k = kindOfFile(f);
  return (k === "image" && /^image\/(png|jpeg|gif|webp)$/.test(f.type)) || (k === "video" && /^video\/(mp4|webm|quicktime|ogg)$/.test(f.type));
}

/** Accent color for each kind of file (its badge in the folder panel). */
export const KIND_COLOR: Record<FileKind, string> = {
  image: "#0ea5e9", video: "#8b5cf6", pdf: "#e5484d", doc: "#2563eb", sheet: "#16a34a", slides: "#ea580c", cad: "#0f766e",
  model: "#a855f7", archive: "#a16207", audio: "#db2777", text: "#64748b", file: "#64748b",
};

export function formatBytes(n: number) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : n < 1024 ** 3 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`;
}

/** "3 files · 12.4 MB", or "Empty". */
export function folderSummary(el: Pick<FolderElement, "files">) {
  const files = el.files ?? [];
  if (!files.length) return tr("Empty");
  const total = files.reduce((a, f) => a + (f.size || 0), 0);
  return `${trn(files.length, "{n} file", "{n} files")} · ${formatBytes(total)}`;
}

function rgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const n = m ? parseInt(m[1], 16) : 0xf2b84b;
  return [n >> 16, (n >> 8) & 255, n & 255];
}
const toHex = (c: number[]) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;

/** The color mixed toward black (k < 0) or white (k > 0). */
export function shade(hex: string, k: number) {
  const c = rgb(hex);
  return toHex(c.map((v) => (k < 0 ? v * (1 + k) : v + (255 - v) * k)));
}

/** True when dark text reads better than white on this color. */
export function isLight(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.42;
}

/** How the folder panel lays out its files. */
export type FolderView = "grid" | "list";
/** Where this browser keeps the last view chosen (one choice for every folder). */
export const FOLDER_VIEW_KEY = "schema.folderView";
/** The saved view, or tiles when nothing (or nonsense) is saved. */
export const folderViewOf = (raw: unknown): FolderView => (raw === "list" ? "list" : "grid");
