// Turns Miro board items (REST API v2) into Schema elements, and Miro clipboard text into sticky notes.
import {
  makeElement, newId, STICKY_COLORS, type BoardElement, type CardElement, type ConnectorElement, type ConnectorSide, type DocElement, type ImageElement, type ShapeElement, type StickerElement, type TopicElement,
} from "./types";
import { miroStickyFill, stickyFontFor } from "./miroSticky";

/** A Miro board item as the REST API v2 returns it (only the fields we read). */
export type MiroItem = {
  id: string;
  type: string;
  data?: Record<string, unknown> & { content?: string; title?: string; shape?: string; imageUrl?: string; url?: string; description?: string };
  style?: Record<string, string | undefined>;
  position?: { x: number; y: number; origin?: string; relativeTo?: string };
  geometry?: { width?: number; height?: number; rotation?: number };
  parent?: { id: string } | null;
};

/** Where a connector meets its item: percentages of the item's box ("50%", "0%"), as Miro sends them. */
type MiroEnd = { id: string; position?: { x?: string | number; y?: string | number } };

export type MiroConnector = {
  id: string;
  shape?: "straight" | "elbowed" | "curved";
  startItem?: MiroEnd;
  endItem?: MiroEnd;
  style?: {
    strokeColor?: string; strokeWidth?: string; strokeStyle?: string; startStrokeCap?: string; endStrokeCap?: string;
    /** Caption text color and size. */
    color?: string; fontSize?: string;
  };
  captions?: { content?: string; position?: string }[];
};

/** A Miro group: the ids of the items in it (strings, or objects with an id, depending on the endpoint). */
export type MiroGroup = { id: string; data?: { items?: (string | { id: string })[] }; items?: (string | { id: string })[] };

/** Board id from a Miro link such as https://miro.com/app/board/uXjVN1234=/?share_link_id=… */
export function miroBoardId(link: string): string | null {
  const m = link.trim().match(/miro\.com\/app\/board\/([^/?#]+)/i);
  if (m) return decodeURIComponent(m[1]);
  // A bare board id (they end in "=").
  return /^[A-Za-z0-9_-]{6,}=?$/.test(link.trim()) ? link.trim() : null;
}

/** Miro shape name -> our element type (and diagram shape id for "shape" elements). */
const SHAPES: Record<string, ["rect" | "ellipse" | "diamond"] | ["shape", string]> = {
  rectangle: ["rect"], square: ["rect"], flow_chart_process: ["rect"],
  round_rectangle: ["shape", "rounded"], flow_chart_predefined_process: ["shape", "predefined"],
  circle: ["ellipse"], ellipse: ["ellipse"], cloud: ["shape", "cloud-shape"], flow_chart_connector: ["shape", "connector-circle"],
  flow_chart_terminator: ["shape", "terminator"],
  rhombus: ["diamond"], flow_chart_decision: ["diamond"],
  triangle: ["shape", "triangle"], hexagon: ["shape", "hexagon"], flow_chart_preparation: ["shape", "hexagon"], pentagon: ["shape", "pentagon"],
  octagon: ["shape", "octagon"],
  parallelogram: ["shape", "parallelogram"], flow_chart_input_output: ["shape", "parallelogram"], trapezoid: ["shape", "trapezoid"],
  flow_chart_manual_operation: ["shape", "manual-operation"], can: ["shape", "cylinder"], flow_chart_magnetic_disk: ["shape", "cylinder"],
  flow_chart_magnetic_drum: ["shape", "drum"], flow_chart_online_storage: ["shape", "stored-data"],
  star: ["shape", "star"], right_arrow: ["shape", "arrow"], left_arrow: ["shape", "arrow-left"], left_right_arrow: ["shape", "arrow-both"],
  cross: ["shape", "plus"], left_brace: ["shape", "brace-left"], right_brace: ["shape", "brace-right"],
  wedge_round_rectangle_callout: ["shape", "callout"], flow_chart_document: ["shape", "document"], flow_chart_multidocuments: ["shape", "documents"], flow_chart_multidocument: ["shape", "documents"],
  pentagon_arrow: ["shape", "tag"], chevron: ["shape", "chevron"],
  flow_chart_manual_input: ["shape", "manual-input"], flow_chart_delay: ["shape", "delay"], flow_chart_display: ["shape", "display"],
  flow_chart_merge: ["shape", "merge"], flow_chart_offpage_connector: ["shape", "off-page"], flow_chart_or: ["shape", "or"],
  flow_chart_summing_junction: ["shape", "summing"], flow_chart_note_square: ["shape", "annotation"],
  flow_chart_note_curly_left: ["shape", "brace-left"], flow_chart_note_curly_right: ["shape", "brace-right"],
  flow_chart_predefined_process_2: ["shape", "predefined"], flow_chart_internal_storage: ["shape", "internal-storage"],
};

/** Words in a Miro shape name -> the closest shape here, for names the table above doesn't have. The first match wins. */
const SHAPE_WORDS: [RegExp, ["rect" | "ellipse" | "diamond"] | ["shape", string]][] = [
  [/left_right|double|both/, ["shape", "arrow-both"]], [/left.*arrow|arrow.*left|back/, ["shape", "arrow-left"]], [/chevron/, ["shape", "chevron"]],
  [/arrow/, ["shape", "arrow"]],
  [/callout|speech|bubble|comment/, ["shape", "callout"]], [/cloud|thought/, ["shape", "cloud-shape"]],
  [/right_(brace|bracket)|curly_right/, ["shape", "brace-right"]], [/brace|curly/, ["shape", "brace-left"]], [/bracket|annotation|note_square/, ["shape", "annotation"]],
  [/multi.*doc|documents/, ["shape", "documents"]], [/doc/, ["shape", "document"]], [/note|page/, ["shape", "note"]],
  [/drum|direct_access/, ["shape", "drum"]], [/disk|database|can|cylinder/, ["shape", "cylinder"]], [/sequential|magnetic_tape/, ["shape", "tape"]],
  [/punched_tape|tape/, ["shape", "punched-tape"]], [/card/, ["shape", "card"]], [/stor/, ["shape", "stored-data"]],
  [/collate/, ["shape", "collate"]], [/sort/, ["shape", "sort"]], [/merge/, ["shape", "merge"]], [/extract|triangle/, ["shape", "triangle"]],
  [/loop/, ["shape", "loop-limit"]], [/off_?page/, ["shape", "off-page"]], [/display/, ["shape", "display"]], [/delay/, ["shape", "delay"]],
  [/manual_input/, ["shape", "manual-input"]], [/manual/, ["shape", "manual-operation"]], [/predefined|subroutine/, ["shape", "predefined"]],
  [/summing/, ["shape", "summing"]], [/(^|_)or($|_)/, ["shape", "or"]], [/connector/, ["shape", "connector-circle"]],
  [/terminat|pill|stadium|start|end/, ["shape", "terminator"]], [/alternate|round/, ["shape", "rounded"]],
  [/lightning|bolt/, ["shape", "lightning"]], [/folder/, ["shape", "folder"]], [/star|burst/, ["shape", "star"]], [/cross|plus/, ["shape", "plus"]],
  [/tag|flag|label/, ["shape", "tag"]], [/parallelogram|input_output|data/, ["shape", "parallelogram"]], [/trapez/, ["shape", "trapezoid"]],
  [/pentagon/, ["shape", "pentagon"]], [/hexagon|preparation/, ["shape", "hexagon"]], [/octagon|stop/, ["shape", "octagon"]],
  [/rhomb|diamond|decision/, ["diamond"]], [/circle|ellipse|oval/, ["ellipse"]],
];

/** Our element type (and diagram shape) for a Miro shape name; for a name we don't know, the closest by its words, or a rectangle. */
export function miroShape(name: string | undefined): ["rect" | "ellipse" | "diamond"] | ["shape", string] {
  const n = (name ?? "").toLowerCase();
  return SHAPES[n] ?? SHAPE_WORDS.find(([re]) => re.test(n))?.[1] ?? ["rect"];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

/** Miro stores text as simple HTML; keep the words and line breaks. */
export function htmlToText(html: string | undefined): string {
  if (!html) return "";
  return html
    // Numbered lists keep their numbers.
    .replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_, inner: string) => { let n = 0; return inner.replace(/<li\b[^>]*>/gi, () => `${++n}. `); })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e: string) => {
      if (e[0] === "#") { const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * The box for a Miro text item. Schema draws a text item's words 10 units in from each side, so the box grows by
 * that much (the words stay where they were and break where Miro broke them), and it is at least as tall as the
 * lines, so the whole text can be grabbed. Miro sizes text by width only and may leave the height out.
 */
function textBox(g: { x: number; y: number; width: number; height: number }, text: string, fontSize: number) {
  const lines = Math.max(1, text.split("\n").length);
  return { x: g.x - 10, y: g.y, width: g.width + 20, height: Math.max(g.height, Math.ceil(lines * fontSize * 1.25)) };
}

const color = (c: string | undefined, fallback: string) =>
  !c ? fallback : c === "transparent" ? "transparent" : /^#[0-9a-f]{3,8}$/i.test(c) ? c : fallback;
const num = (v: string | number | undefined, fallback: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : fallback; };
/** A number that may be 0 (Miro sends opacities and widths as strings such as "0.0"). */
const num0 = (v: string | number | undefined, fallback: number) => {
  if (v === undefined || v === null || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

/** A color with an opacity (0–1): "transparent" when invisible, #rrggbbaa when see-through. */
export function withOpacity(c: string, opacity: number): string {
  if (c === "transparent" || opacity <= 0.01) return "transparent";
  if (opacity >= 0.99) return c;
  let hex = c.slice(1);
  if (hex.length === 3 || hex.length === 4) hex = [...hex].map((ch) => ch + ch).join("");
  if (hex.length === 8) {
    // Already see-through: combine the two.
    const a = (parseInt(hex.slice(6), 16) / 255) * opacity;
    hex = hex.slice(0, 6) + Math.round(a * 255).toString(16).padStart(2, "0");
    return `#${hex}`;
  }
  if (hex.length !== 6) return c;
  return `#${hex}${Math.round(opacity * 255).toString(16).padStart(2, "0")}`;
}

/** Miro's fonts -> the closest of ours (sans when nothing is closer). */
const MIRO_FONTS: Record<string, string> = {
  georgia: "serif", eb_garamond: "serif", pt_serif: "serif", roboto_slab: "serif", times_new_roman: "serif", plex_serif: "serif",
  tiempos_text: "serif", abril_fatface: "serif", gravitas_one: "serif",
  roboto_mono: "mono", plex_mono: "mono",
  caveat: "hand", permanent_marker: "hand", lemon_tuesday: "hand", spoof: "hand",
  pt_sans_narrow: "condensed", roboto_condensed: "condensed", bangers: "condensed", graduate: "condensed",
  fredoka_one: "rounded", rammetto_one: "rounded", titan_one: "rounded",
};
const font = (f: string | undefined) => (f ? MIRO_FONTS[f] : undefined);
const hAlign = (a: string | undefined): "left" | "right" | "center" | undefined => (a === "left" || a === "right" || a === "center" ? a : undefined);
const vAlign = (a: string | undefined): "top" | "middle" | "bottom" | undefined => (a === "top" || a === "middle" || a === "bottom" ? a : undefined);

/** A Miro shape's look: fill, border (color, opacity, width, pattern) and text (color, size, font, alignment). */
export function miroShapeStyle(s: Record<string, string | undefined>) {
  const fillColor = color(s.fillColor, "#ffffff");
  // Miro: fillOpacity defaults to 1 when a fill color is set, otherwise 0 (no fill).
  const fillOpacity = num0(s.fillOpacity, s.fillColor ? 1 : 0);
  const borderWidth = num0(s.borderWidth, 2);
  const borderOpacity = num0(s.borderOpacity, 1);
  const stroke = borderWidth === 0 ? "transparent" : withOpacity(color(s.borderColor, "#1a1a1a"), Math.min(1, borderOpacity));
  return {
    fill: withOpacity(fillColor, Math.min(1, fillOpacity)),
    stroke,
    weight: stroke === "transparent" ? 0 : borderWidth,
    pattern: s.borderStyle === "dashed" ? "dashed" as const : s.borderStyle === "dotted" ? "dotted" as const : undefined,
    textColor: s.color ? color(s.color, "#1a1a1a") : undefined,
    fontSize: num(s.fontSize, 14),
    font: font(s.fontFamily),
    align: hAlign(s.textAlign) === "center" ? undefined : hAlign(s.textAlign),
    valign: vAlign(s.textAlignVertical) === "middle" ? undefined : vAlign(s.textAlignVertical),
  };
}

/** A document (PDF or other file) on a Miro board, still to copy: its element is an empty picture where Miro had the item. */
export type MiroDocument = { elementId: string; miroUrl: string; name: string };

export type MiroImport = {
  elements: BoardElement[];
  /** Image elements whose src is still the Miro image API link; the server swaps in a stored copy. */
  images: { elementId: string; miroUrl: string }[];
  /** Documents to copy (see copyMiroDocuments): PDFs become PDF items that expand into their pages, other files file cards. */
  documents: MiroDocument[];
  skipped: Record<string, number>;
  /** Items Miro doesn't share the content of and nothing here resembles, kept as labelled boxes where they were. */
  placeholders: Record<string, number>;
  /** Items Miro doesn't share the content of, brought over as the closest item here (a table for a table), empty, where they were. */
  standIns: Record<string, number>;
};

/** Items whose content Miro's API doesn't give apps: kept as a labelled box so the layout survives. */
const PLACEHOLDER_LABEL: Record<string, string> = {
  preview: "Link preview", table: "Table", table_text: "Table", data_table_format: "Table", doc_format: "Doc",
  kanban: "Kanban", mindmap_node: "Mind map", unsupported: "Miro item", usm: "Story map", code: "Code block",
};

/** Miro types that are a grid of cells. */
const GRID_TYPES = new Set(["table", "data_table_format", "usm"]);
/** Miro types that are a small picture stuck on the board. */
const STICKER_TYPES = new Set(["emoji", "stamp"]);
const hasEmoji = (t: string) => /\p{Extended_Pictographic}/u.test(t) && t.length <= 16 && !/[\p{L}\d]/u.test(t);

type Box = { x: number; y: number; width: number; height: number };

/**
 * The closest item here for a Miro item whose content Miro's API doesn't give: the same kind of thing, empty, in the same
 * place and size, so the person fills it in instead of rebuilding it. Null when nothing here resembles it.
 * A kanban answers its frame first, then the frames of its columns.
 */
function closestItem(type: string, g: Box): BoardElement[] | null {
  if (GRID_TYPES.has(type)) {
    const cols = Math.max(2, Math.min(8, Math.round(g.width / 160))), rows = Math.max(2, Math.min(12, Math.round(g.height / 48)));
    return [makeElement("table", g.x, g.y, { ...g, cells: Array.from({ length: rows }, () => Array<string>(cols).fill("")), header: true } as Partial<BoardElement>)];
  }
  if (type === "doc_format" || type === "document" || type === "code") {
    const doc = makeElement("doc", g.x, g.y, { ...g, ...(type === "code" ? { font: "mono" } : {}) }) as DocElement;
    doc.title = type === "code" ? "Code block" : "Doc";
    return [doc];
  }
  if (type === "kanban") {
    // What a kanban is here: a frame of column frames, for task cards.
    const names = ["To do", "In progress", "Done"], pad = Math.min(24, g.width / 20), top = Math.min(48, g.height / 6);
    const cw = (g.width - pad * (names.length + 1)) / names.length;
    return [
      makeElement("frame", g.x, g.y, { ...g, text: "Kanban", z: 0 }),
      ...names.map((text, i) => makeElement("frame", g.x + pad + i * (cw + pad), g.y + top, { width: cw, height: g.height - top - pad, text, fill: "#f8fafc", z: 0 })),
    ];
  }
  if (STICKER_TYPES.has(type)) {
    const side = Math.min(g.width, g.height);
    const st = makeElement("sticker", g.x + (g.width - side) / 2, g.y + (g.height - side) / 2, { width: side, height: side, fill: "transparent", stroke: "transparent" }) as StickerElement;
    st.emoji = "🙂";
    return [st];
  }
  if (type === "mockup") {
    const el = makeElement("shape", g.x, g.y, { ...g, text: "Mockup", fill: "#f8fafc", stroke: "#94a3b8" }) as ShapeElement;
    el.shape = "header-box";
    return [el];
  }
  return null;
}

/**
 * A table's cells from its cell items, when Miro lists them (each with its words and its place in the table): cells in
 * the same row share a height on the board, cells in the same column a distance from the left.
 */
function cellsFromParts(parts: MiroItem[]): string[][] | null {
  const cells = parts.map((p) => ({ x: p.position?.x, y: p.position?.y, w: p.geometry?.width ?? 0, h: p.geometry?.height ?? 0, text: anyText(p.data) }))
    .filter((c): c is { x: number; y: number; w: number; h: number; text: string } => typeof c.x === "number" && typeof c.y === "number");
  if (cells.length < 2 || !cells.some((c) => c.text)) return null;
  const lines = (vals: number[], tol: number) => {
    const out: number[] = [];
    for (const v of [...vals].sort((a, b) => a - b)) if (!out.length || v - out[out.length - 1] > tol) out.push(v);
    return out;
  };
  const tolOf = (sizes: number[]) => Math.max(4, Math.min(...sizes.filter((n) => n > 0), 80) / 2);
  const xs = lines(cells.map((c) => c.x), tolOf(cells.map((c) => c.w))), ys = lines(cells.map((c) => c.y), tolOf(cells.map((c) => c.h)));
  if (xs.length > 30 || ys.length > 200) return null;
  const nearest = (ls: number[], v: number) => ls.reduce((best, l, i) => (Math.abs(l - v) < Math.abs(ls[best] - v) ? i : best), 0);
  const grid = ys.map(() => xs.map(() => ""));
  for (const c of cells) {
    const r = nearest(ys, c.y), k = nearest(xs, c.x);
    grid[r][k] = grid[r][k] ? `${grid[r][k]}\n${c.text}` : c.text;
  }
  return grid;
}

/** Text a Miro item carries in any of the fields its different types use. */
function anyText(d: Record<string, unknown> | undefined): string {
  if (!d) return "";
  for (const k of ["content", "text", "title", "plainText", "description"]) {
    const v = d[k];
    if (typeof v === "string" && v.trim()) return htmlToText(v);
    if (v && typeof v === "object" && typeof (v as { content?: unknown }).content === "string") return htmlToText((v as { content: string }).content);
  }
  return "";
}

/** A data table's cells, when Miro gives them (rows of cells, or columns plus rows). */
function tableCells(d: Record<string, unknown> | undefined): string[][] | null {
  if (!d) return null;
  const cellText = (c: unknown): string =>
    typeof c === "string" ? htmlToText(c) : typeof c === "number" || typeof c === "boolean" ? String(c)
      : c && typeof c === "object" ? anyText(c as Record<string, unknown>) || String((c as { value?: unknown }).value ?? "") : "";
  const cols = Array.isArray(d.columns) ? (d.columns as unknown[]).map(cellText) : null;
  const rows = Array.isArray(d.rows) ? (d.rows as unknown[]) : null;
  if (!rows?.length && !cols?.length) return null;
  const body = (rows ?? []).slice(0, 200).map((r) => {
    if (Array.isArray(r)) return r.map(cellText);
    const o = (r ?? {}) as Record<string, unknown>;
    const cells = Array.isArray(o.cells) ? o.cells : Array.isArray(o.values) ? o.values : null;
    return cells ? (cells as unknown[]).map(cellText) : Object.values(o).map(cellText);
  });
  const all = cols?.length ? [cols, ...body] : body;
  const width = Math.min(30, Math.max(1, ...all.map((r) => r.length)));
  return all.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
}

/** Leaves out keys whose value is undefined (Yjs can't store them, and defaults should stay implicit). */
function defined<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** Miro rotates an item about its center; Schema about its top-left corner. Moves the corner so the center stays put. */
function turnAboutCenter(el: BoardElement, deg: number) {
  const r = (deg * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
  const cx = el.x + el.width / 2, cy = el.y + el.height / 2;
  el.x = cx - ((el.width / 2) * cos - (el.height / 2) * sin);
  el.y = cy - ((el.width / 2) * sin + (el.height / 2) * cos);
  el.rotation = deg;
}

/** "50%" (or 0.5) -> 0.5; null when missing. */
function fraction(v: string | number | undefined): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = parseFloat(String(v));
  if (!Number.isFinite(n)) return null;
  return String(v).includes("%") || n > 1 ? n / 100 : n;
}

/** The connection point at the middle of a side, when a connector end is on one. */
function sideAt(fx: number, fy: number): ConnectorSide | undefined {
  const near = (a: number, b: number) => Math.abs(a - b) < 0.03;
  if (near(fx, 0.5) && near(fy, 0)) return "t";
  if (near(fx, 1) && near(fy, 0.5)) return "r";
  if (near(fx, 0.5) && near(fy, 1)) return "b";
  if (near(fx, 0) && near(fy, 0.5)) return "l";
  return undefined;
}

/**
 * Maps Miro items and connectors to elements with the content's top-left corner at (0, 0).
 * Miro positions are item centers; children of a frame are relative to the frame's top-left corner.
 */
export function mapMiroBoard(
  listed: MiroItem[], connectors: MiroConnector[],
  more: { refs?: MiroItem[]; mindmap?: MiroItem[]; groups?: MiroGroup[] } = {},
): MiroImport {
  // Mind map nodes: the board listing says where they are, the (experimental) mind map listing what they say and
  // which node each hangs from. A node's `parent` there is its parent node, not a frame.
  const nodes = new Map((more.mindmap ?? []).map((n) => [n.id, n]));
  const mindParent = new Map<string, string>();
  for (const n of nodes.values()) if (n.parent?.id && n.parent.id !== n.id && nodes.has(n.parent.id)) mindParent.set(n.id, n.parent.id);
  const items = listed.map((i) => {
    const n = nodes.get(i.id);
    if (!n) return i;
    return { ...i, type: "mindmap_node", data: { ...i.data, ...n.data }, style: { ...i.style, ...n.style }, position: i.position ?? n.position, geometry: i.geometry ?? n.geometry };
  });
  const seen = new Set(listed.map((i) => i.id));
  for (const n of nodes.values()) {
    if (seen.has(n.id) || !n.position) continue;
    items.push({ ...n, type: "mindmap_node", parent: n.parent?.id && nodes.has(n.parent.id) ? null : n.parent });
  }

  // Groups: every item of a Miro group gets the same group id, so they select and move together.
  const groupOf = new Map<string, string>();
  for (const g of more.groups ?? []) {
    const ids = (g.data?.items ?? g.items ?? []).map((x) => (typeof x === "string" ? x : x?.id)).filter((x): x is string => !!x);
    if (ids.length < 2) continue;
    const gid = newId();
    for (const id of ids) groupOf.set(id, gid);
  }

  // `refs`: items fetched one by one because a connector ends on them, only used for where they are.
  const byId = new Map([...(more.refs ?? []), ...items].map((i) => [i.id, i]));
  const centers = new Map<string, { x: number; y: number }>();
  const centerOf = (it: MiroItem, depth = 0): { x: number; y: number } => {
    const known = centers.get(it.id);
    if (known) return known;
    let x = it.position?.x ?? 0, y = it.position?.y ?? 0;
    const parent = it.parent?.id ? byId.get(it.parent.id) : undefined;
    if (parent && depth < 10 && it.position?.relativeTo !== "canvas_center") {
      const pc = centerOf(parent, depth + 1);
      x += pc.x - (parent.geometry?.width ?? 0) / 2;
      y += pc.y - (parent.geometry?.height ?? 0) / 2;
    }
    const c = { x, y };
    centers.set(it.id, c);
    return c;
  };

  const elements: BoardElement[] = [];
  const images: MiroImport["images"] = [];
  const documents: MiroDocument[] = [];
  const skipped: Record<string, number> = {};
  const placeholders: Record<string, number> = {};
  const standIns: Record<string, number> = {};
  const idMap = new Map<string, string>();
  /** Each element's box before it was turned, and how far it was turned: where connectors meet it. */
  const boxes = new Map<string, { x: number; y: number; width: number; height: number; rotation: number }>();
  // Frames first so they sit underneath their contents, and a frame inside another frame above that one.
  const depth = (it: MiroItem, d = 0): number => {
    const p = it.parent?.id ? byId.get(it.parent.id) : undefined;
    return p && d < 10 ? 1 + depth(p, d + 1) : 0;
  };
  const ordered = [...items].sort((a, b) =>
    Number(b.type === "frame") - Number(a.type === "frame") || (a.type === "frame" && b.type === "frame" ? depth(a) - depth(b) : 0));
  let z = 1;

  // A data table Miro gives the cells of comes over whole, so its cell items are already in it.
  const tables = new Set(items.filter((i) => (i.type === "table" || i.type === "data_table_format") && tableCells(i.data)).map((i) => i.id));
  // A table Miro gives only the cell items of is put back together from them.
  const rebuilt = new Map<string, string[][]>();
  for (const i of items) {
    if (!GRID_TYPES.has(i.type) || tables.has(i.id)) continue;
    const cells = cellsFromParts(items.filter((p) => p.parent?.id === i.id));
    if (cells) { rebuilt.set(i.id, cells); tables.add(i.id); }
  }

  for (const it of ordered) {
    if (it.parent?.id && tables.has(it.parent.id)) continue;
    const w = it.geometry?.width ?? 0, h = it.geometry?.height ?? 0;
    const c = centerOf(it);
    const at = (dw: number, dh: number) => ({ x: c.x - (w || dw) / 2, y: c.y - (h || dh) / 2, width: w || dw, height: h || dh });
    const s = it.style ?? {};
    const text = htmlToText(it.data?.content);
    let el: BoardElement | null = null;

    switch (it.type) {
      case "sticky_note": {
        const g = at(200, 230);
        // Like a note drawn here: words in proportion to the note (they still shrink to fit long text), our colors.
        el = makeElement("sticky", g.x, g.y, defined({
          ...g, text,
          fill: miroStickyFill(s.fillColor) ?? color(s.fillColor, STICKY_COLORS[0]), fontSize: stickyFontFor(g.width, g.height),
          align: hAlign(s.textAlign) === "center" ? undefined : hAlign(s.textAlign),
          valign: vAlign(s.textAlignVertical) === "middle" ? undefined : vAlign(s.textAlignVertical),
        }));
        break;
      }
      case "shape": {
        const g = at(180, 120);
        const [type, shape] = miroShape(it.data?.shape);
        const look = miroShapeStyle(s);
        // Leave out what matches our defaults, so the element stays as small as one drawn here.
        const extra = Object.fromEntries(Object.entries(look).filter(([, v]) => v !== undefined));
        if (extra.weight === 2) delete extra.weight;
        el = makeElement(type, g.x, g.y, { ...g, text, ...extra });
        if (type === "shape") (el as ShapeElement).shape = shape!;
        break;
      }
      case "text": {
        const g = textBox(at(240, 40), text, num(s.fontSize, 18));
        el = makeElement("text", g.x, g.y, {
          ...g, text: text || " ", fontSize: num(s.fontSize, 18), stroke: color(s.color, "#111827"),
          fill: withOpacity(color(s.fillColor, "transparent"), Math.min(1, num0(s.fillOpacity, 1))),
          align: s.textAlign === "center" || s.textAlign === "right" ? s.textAlign : "left",
          ...(font(s.fontFamily) ? { font: font(s.fontFamily) } : {}),
        });
        break;
      }
      case "frame": {
        const g = at(800, 520);
        el = makeElement("frame", g.x, g.y, { ...g, text: htmlToText(it.data?.title) || "Frame", fill: color(s.fillColor, "#ffffff"), z: 0 });
        break;
      }
      case "card":
      case "app_card": {
        const g = at(320, 120);
        const d = it.data ?? {};
        const desc = htmlToText(d.description);
        // App cards: the fields an app shows under the title ("Status: Open", "Owner: Ana").
        const fields = Array.isArray(d.fields)
          ? (d.fields as { value?: string; tooltip?: string }[]).map((f) => [f?.tooltip, f?.value].filter((v) => typeof v === "string" && v.trim()).map((v) => htmlToText(v)).join(": ")).filter(Boolean)
          : [];
        const due = typeof d.dueDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(d.dueDate) ? d.dueDate.slice(0, 10) : undefined;
        // A card's color is its theme (the bar on its left); an app card's is its fill.
        const accent = s.cardTheme ?? s.fillColor;
        el = makeElement("card", g.x, g.y, defined({
          ...g, text: [htmlToText(it.data?.title), desc, fields.join(" · ")].filter(Boolean).join("\n") || "Card",
          due, accent: accent && /^#[0-9a-f]{3,8}$/i.test(accent) ? accent : undefined,
        }) as Partial<CardElement>);
        break;
      }
      case "image": {
        const g = at(400, 300);
        const url = typeof it.data?.imageUrl === "string" ? it.data.imageUrl : "";
        if (!url) break;
        el = makeElement("image", g.x, g.y, { ...g, fill: "transparent", stroke: "transparent" });
        (el as ImageElement).src = "";
        images.push({ elementId: el.id, miroUrl: url });
        break;
      }
      case "document":
        if (typeof it.data?.documentUrl === "string" && it.data.documentUrl) {
          // The file itself is copied afterwards (one request each); until then an empty picture keeps its place and size.
          const g = at(300, 400);
          el = makeElement("image", g.x, g.y, { ...g, fill: "transparent", stroke: "transparent" });
          (el as ImageElement).src = "";
          documents.push({ elementId: el.id, miroUrl: it.data.documentUrl, name: htmlToText(it.data.title) || "Document" });
          break;
        }
      // falls through: no file, but maybe a link or a preview picture
      case "embed": {
        const d = it.data ?? {};
        const html = typeof d.html === "string" ? d.html : "";
        const url = [d.url, html.match(/\b(?:src|href)\s*=\s*["']([^"']+)["']/i)?.[1]]
          .find((v): v is string => typeof v === "string" && /^https?:\/\//i.test(v.replace(/&amp;/g, "&")))?.replace(/&amp;/g, "&") ?? "";
        const preview = typeof d.previewUrl === "string" ? d.previewUrl : "";
        if (url) {
          const g = at(360, 120);
          el = makeElement("embed", g.x, g.y, { ...g, width: Math.max(g.width, 240), height: Math.max(g.height, 100) });
          Object.assign(el, { url, title: htmlToText(d.title as string | undefined) || undefined, site: typeof d.providerName === "string" ? d.providerName : undefined });
        } else if (preview) {
          // No link, but Miro keeps a picture of it.
          const g = at(400, 300);
          el = makeElement("image", g.x, g.y, { ...g, fill: "transparent", stroke: "transparent" });
          (el as ImageElement).src = "";
          images.push({ elementId: el.id, miroUrl: preview });
        }
        break;
      }
      case "usm":
      case "data_table_format":
      case "table": {
        const cells = tableCells(it.data) ?? rebuilt.get(it.id);
        if (!cells) break;
        const g = at(480, 160);
        el = makeElement("table", g.x, g.y, { ...g, cells, header: true });
        break;
      }
      case "preview": {
        // A link preview: Miro gives its link.
        const url = typeof it.data?.url === "string" && /^https?:\/\//i.test(it.data.url) ? it.data.url : "";
        if (!url) break;
        const g = at(360, 120);
        el = makeElement("embed", g.x, g.y, { ...g, width: Math.max(g.width, 240), height: Math.max(g.height, 100) });
        Object.assign(el, { url });
        break;
      }
      case "mindmap_node": {
        const view = (it.data?.nodeView ?? {}) as { data?: { content?: string }; style?: Record<string, string | undefined> };
        // A node Miro doesn't give the words of stays in the map, empty.
        const t = htmlToText(view.data?.content) || anyText(it.data);
        if (!t) standIns[it.type] = (standIns[it.type] ?? 0) + 1;
        const vs = view.style ?? {};
        const fs = num(vs.fontSize ?? s.fontSize, 14);
        const longest = Math.max(...t.split("\n").map((l) => l.length));
        const g = at(Math.max(80, longest * fs * 0.6 + 32), t.split("\n").length * fs * 1.25 + 24);
        const nodeColor = color(s.nodeColor, "#1a1a1a");
        const isRoot = !mindParent.has(it.id);
        // Miro draws a node as its words in an outline of the branch color, filled only when it says so.
        const fill = withOpacity(color(vs.fillColor, nodeColor), Math.min(1, num0(vs.fillOpacity, 0)));
        el = makeElement("topic", g.x, g.y, defined({
          ...g, text: t, fontSize: fs, stroke: nodeColor, fill: isRoot && fill !== "transparent" ? fill : "#ffffff",
          textColor: vs.color ? color(vs.color, "#1a1a1a") : undefined,
        }));
        break;
      }
    }
    /** The frames of a kanban's columns, which go on the board right after its own frame. */
    let more: BoardElement[] = [];
    if (!el && it.type !== "paint" && it.type !== "connector") {
      const t = anyText(it.data);
      if (STICKER_TYPES.has(it.type) && (!t || hasEmoji(t))) {
        // An emoji or a stamp: a sticker, with Miro's emoji when it says which.
        [el] = closestItem(it.type, at(96, 96))!;
        if (t) (el as StickerElement).emoji = t; else standIns[it.type] = (standIns[it.type] ?? 0) + 1;
      } else if (t) {
        // Text in a type we don't model (table text, say) still comes over as text; code keeps its even letters.
        const g = textBox(at(240, 40), t, num(s.fontSize, 16));
        el = makeElement("text", g.x, g.y, {
          ...g, text: t, fontSize: num(s.fontSize, 16), stroke: color(s.color, "#111827"), fill: "transparent", align: "left",
          ...(it.type === "code" ? { font: "mono" } : {}),
        });
      } else if (w > 0 && h > 0 && !(it.parent?.id && byId.get(it.parent.id)?.type !== "frame")) {
        // (Parts of a bigger item, like a table's cells, are covered by that item's box.)
        // Nothing to show. The closest item we have takes its place, empty: a table for a table, a document for a doc.
        const close = closestItem(it.type, { x: c.x - w / 2, y: c.y - h / 2, width: w, height: h });
        if (close) {
          [el, ...more] = close;
          standIns[it.type] = (standIns[it.type] ?? 0) + 1;
        } else {
          // Nothing here resembles it: a labelled box keeps the layout, so the person can see what to bring over by hand.
          const label = PLACEHOLDER_LABEL[it.type] ?? "Miro item";
          el = makeElement("rect", c.x - w / 2, c.y - h / 2, {
            width: w, height: h, text: `${label} (Miro doesn't share this with apps)`, fontSize: Math.max(12, Math.min(28, w / 16)),
            fill: "#f8fafc", stroke: "#94a3b8",
          });
          placeholders[it.type] = (placeholders[it.type] ?? 0) + 1;
        }
      }
    }
    if (!el) { skipped[it.type] = (skipped[it.type] ?? 0) + 1; continue; }
    const rotation = it.geometry?.rotation ?? 0;
    boxes.set(el.id, { x: el.x, y: el.y, width: el.width, height: el.height, rotation });
    if (rotation) turnAboutCenter(el, rotation);
    const gid = groupOf.get(it.id);
    if (gid) el.groupId = gid;
    if (el.type !== "frame") el.z = z++;
    idMap.set(it.id, el.id);
    elements.push(el, ...more);
  }

  // Mind maps: topics know their root and how deep they are, and a curved line joins each to its parent.
  const topicOf = (id: string) => elements.find((e) => e.id === idMap.get(id)) as TopicElement | undefined;
  for (const id of nodes.keys()) {
    const t = topicOf(id);
    if (!t || t.type !== "topic") continue;
    let root = id, level = 0;
    while (mindParent.has(root) && level < 50) { root = mindParent.get(root)!; level++; }
    t.root = idMap.get(root) ?? t.id;
    t.level = level;
  }
  for (const [child, parent] of mindParent) {
    const a = topicOf(parent), b = topicOf(child);
    if (!a || !b) continue;
    const link = makeElement("connector", 0, 0) as ConnectorElement;
    Object.assign(link, {
      width: 0, height: 0, z: z++, stroke: b.stroke, arrowEnd: false, arrowStart: false, style: "curved",
      from: { id: a.id, x: a.x + a.width / 2, y: a.y + a.height / 2 }, to: { id: b.id, x: b.x + b.width / 2, y: b.y + b.height / 2 },
    });
    elements.push(link);
  }

  for (const cn of connectors) {
    // An end on an item we couldn't bring over (a drawing, say) stays where that item was, unattached.
    // An end on the middle of a side stays on that side's connection point, as in Miro.
    const end = (ref: MiroEnd | undefined): ConnectorElement["from"] | null => {
      const id = ref?.id ? idMap.get(ref.id) : undefined;
      if (id) {
        const b = boxes.get(id)!;
        const fx = fraction(ref?.position?.x), fy = fraction(ref?.position?.y);
        const side = !b.rotation && fx !== null && fy !== null ? sideAt(fx, fy) : undefined;
        const at = !b.rotation && fx !== null && fy !== null ? { x: b.x + fx * b.width, y: b.y + fy * b.height } : { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        return side ? { id, ...at, side } : { id, ...at };
      }
      const raw = ref?.id ? byId.get(ref.id) : undefined;
      return raw ? centerOf(raw) : null;
    };
    const fromEnd = end(cn.startItem), toEnd = end(cn.endItem);
    if (!fromEnd || !toEnd) { skipped.connector = (skipped.connector ?? 0) + 1; continue; }
    const s = cn.style ?? {};
    const el = makeElement("connector", 0, 0) as ConnectorElement;
    Object.assign(el, {
      width: 0, height: 0, z: z++,
      stroke: color(s.strokeColor, "#1a1a1a"),
      from: fromEnd,
      to: toEnd,
      arrowEnd: (s.endStrokeCap ?? "stealth") !== "none",
      arrowStart: !!s.startStrokeCap && s.startStrokeCap !== "none",
      style: cn.shape === "curved" ? "curved" : cn.shape === "elbowed" ? "elbow" : "straight",
      pattern: s.strokeStyle === "dashed" ? "dashed" : s.strokeStyle === "dotted" ? "dotted" : "solid",
    });
    // Miro's lines are 1 thick unless set otherwise; 2 is ours, so that one is left implicit.
    const weight = num(s.strokeWidth, 1);
    if (weight !== 2) el.weight = weight;
    const caption = cn.captions?.map((x) => htmlToText(x.content)).filter(Boolean).join(" ");
    if (caption) {
      el.text = caption;
      if (s.fontSize) el.fontSize = num(s.fontSize, 14);
      if (s.color) el.textColor = color(s.color, "#1a1a1a");
    }
    elements.push(el);
  }

  // Move everything so the content's top-left corner is at (0, 0).
  const placed = elements.filter((e) => e.type !== "connector");
  if (placed.length) {
    const minX = Math.min(...placed.map((e) => e.x)), minY = Math.min(...placed.map((e) => e.y));
    for (const e of elements) {
      if (e.type === "connector") {
        const c = e as ConnectorElement;
        c.from = { ...c.from, x: c.from.x - minX, y: c.from.y - minY };
        c.to = { ...c.to, x: c.to.x - minX, y: c.to.y - minY };
      } else { e.x -= minX; e.y -= minY; }
    }
  }
  return { elements, images, documents, skipped, placeholders, standIns };
}

/**
 * Where a PDF copied from Miro goes, from the box the Miro item had and the PDF's page sizes (in points).
 * Miro's API doesn't say whether a document shows one page or all of them ("expanded"), so the box's shape tells:
 * a box shaped like the first page shows that page; any other shape, for a PDF with several pages, is its pages
 * laid out in a grid, and the grid whose shape is closest to the box is the one used.
 * Answers the first page's box and, when expanded, the boxes of the pages after it.
 */
export function miroDocLayout(box: { x: number; y: number; width: number; height: number }, sizes: { w: number; h: number }[]) {
  const first = sizes[0] ?? { w: box.width, h: box.height };
  const fit = (w: number, h: number) => Math.min(box.width / w, box.height / h);
  const single = () => {
    const k = fit(first.w, first.h);
    return { expanded: false, cover: { x: box.x + (box.width - first.w * k) / 2, y: box.y + (box.height - first.h * k) / 2, width: first.w * k, height: first.h * k }, pages: [] as { page: number; x: number; y: number; width: number; height: number }[] };
  };
  const aspect = box.width / Math.max(1, box.height);
  const off = (a: number) => Math.abs(Math.log(a / aspect));
  if (sizes.length < 2 || !(box.width > 0 && box.height > 0) || off(first.w / first.h) < 0.15) return single();
  // Grids of 1…n columns, with the gap between pages a twentieth of a page.
  const pw = Math.max(...sizes.map((s) => s.w)), ph = Math.max(...sizes.map((s) => s.h)), gap = Math.max(pw, ph) / 20;
  let best = { cols: 1, off: Infinity };
  for (let cols = 1; cols <= sizes.length; cols++) {
    const rows = Math.ceil(sizes.length / cols);
    const o = off((cols * pw + (cols - 1) * gap) / (rows * ph + (rows - 1) * gap));
    if (o < best.off) best = { cols, off: o };
  }
  // A grid that fits no better than the first page alone: the box is just a page with another shape.
  if (best.off >= off(first.w / first.h)) return single();
  const cols = best.cols, rows = Math.ceil(sizes.length / cols);
  const k = fit(cols * pw + (cols - 1) * gap, rows * ph + (rows - 1) * gap);
  const cells = sizes.map((s, i) => ({
    page: i + 1, x: box.x + (i % cols) * (pw + gap) * k, y: box.y + Math.floor(i / cols) * (ph + gap) * k, width: s.w * k, height: s.h * k,
  }));
  return { expanded: true, cover: cells[0], pages: cells.slice(1) };
}

/**
 * Splits pasted text into sticky-note texts. Copying sticky notes in Miro puts each note's text on its own
 * line (or paragraph) in the plain-text clipboard; HTML, when there is any, keeps notes with several lines together.
 */
export function pastedNotes(plain: string, html?: string): string[] {
  if (html) {
    // Miro (and most apps) put each item in its own block element.
    // Innermost blocks first (paragraphs, list items, cells), then divs without nested blocks.
    for (const re of [/<(p|li|h[1-6]|td)\b[^>]*>([\s\S]*?)<\/\1>/gi, /<(div)\b[^>]*>((?:(?!<div\b)[\s\S])*?)<\/div>/gi]) {
      const blocks = Array.from(html.matchAll(re)).map((m) => htmlToText(m[2])).filter((t) => t.trim());
      if (blocks.length > 1) return blocks.slice(0, 200);
    }
  }
  const text = plain.replace(/\r\n?/g, "\n").trim();
  if (!text) return [];
  const parts = text.includes("\n\n") ? text.split(/\n\s*\n/) : text.split("\n");
  return parts.map((t) => t.trim()).filter(Boolean).slice(0, 200);
}

/** Something copied in Miro that carries a file (picture, PDF, video, other document). */
export type MiroClipFile = {
  /** Miro's id for the item on its board (used with the REST API). */
  itemId: string;
  kind: string;
  name?: string;
  /** Size on the Miro board, when known. */
  width?: number;
  height?: number;
};

/** What Miro's own clipboard payload says about a copy. */
export type MiroClip = { boardId: string | null; files: MiroClipFile[]; widgetTypes: string[] };

/** Widgets that hold only text or drawing; everything else may carry a file. */
const MIRO_TEXT_WIDGETS = new Set(["sticker", "shape", "text", "line", "paint", "frame", "grid_text", "data_table_widget", "card", "mindmap_node", "kanban", "comment"]);

/**
 * Reads the payload Miro puts in the copied HTML: `data-meta="<--(miro-data-v1)BASE64(/miro-data-v1)-->"`.
 * The base64 bytes are the payload's UTF-8 JSON with every byte shifted by 59.
 */
export function decodeMiroClipboard(html: string | undefined): MiroClip | null {
  const m = html?.match(/\(miro-data-v1\)([A-Za-z0-9+/=\s]+?)\(\/miro-data-v1\)/);
  if (!m) return null;
  let doc: { boardId?: string; data?: { objects?: unknown[] } };
  try {
    const bin = atob(m[1].replace(/\s+/g, ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = (bin.charCodeAt(i) - 59 + 256) & 255;
    doc = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  const files: MiroClipFile[] = [];
  const widgetTypes: string[] = [];
  for (const raw of doc.data?.objects ?? []) {
    const o = raw as { initialId?: string | number; widgetData?: { type?: string; json?: unknown } };
    const type = o.widgetData?.type;
    if (!type) continue;
    widgetTypes.push(type);
    if (MIRO_TEXT_WIDGETS.has(type) || o.initialId == null) continue;
    let j: Record<string, unknown> = {};
    try { j = (typeof o.widgetData!.json === "string" ? JSON.parse(o.widgetData!.json) : o.widgetData!.json) ?? {}; } catch { /* keep the id */ }
    const res = (j.resource ?? {}) as Record<string, unknown>;
    const size = (j.size ?? {}) as { width?: number; height?: number };
    const scale = Number((j.scale as { scale?: number } | undefined)?.scale) || 1;
    const name = [res.name, j.title, j.name, res.title].find((v): v is string => typeof v === "string" && !!v.trim());
    files.push({
      itemId: String(o.initialId),
      kind: type,
      name: name ? htmlToText(name) : undefined,
      width: Number(size.width) ? Number(size.width) * scale : undefined,
      height: Number(size.height) ? Number(size.height) * scale : undefined,
    });
  }
  return { boardId: typeof doc.boardId === "string" && doc.boardId ? doc.boardId : null, files, widgetTypes };
}

/** Picture sources in copied HTML (from browsers, docs, Miro's fallback HTML), skipping tracking pixels. */
export function htmlImageSources(html: string | undefined): string[] {
  if (!html) return [];
  const out: string[] = [];
  for (const m of html.matchAll(/<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi)) {
    const tag = m[0];
    const src = (m[1] ?? m[2] ?? m[3] ?? "").replace(/&amp;/g, "&").trim();
    if (!/^(https?:|data:image\/)/i.test(src)) continue;
    if (/\b(width|height)\s*=\s*["']?1["'\s>]/i.test(tag)) continue;
    if (!out.includes(src)) out.push(src);
  }
  return out.slice(0, 50);
}
