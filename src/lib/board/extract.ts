// Materials and objects found in a picture (the Color swatches plug-in): what the AI names and roughly boxes, the tile of a
// material that is cropped from the picture, the cleaned-up mask of an object cut out of it, and the items both become on the
// board. Kept free of React and the DOM so it can be tested with node --test.
import { makeElement, newId, type BoardElement, type EmbedElement, type ImageElement, type Material } from "./types";
import { hexOf, type RGB } from "./palette";

/** A part of a picture, in fractions of its width and height (0–1), from its top left corner. */
export type Box = { x: number; y: number; width: number; height: number };
/**
 * A material seen in a picture: what it is, and a box around a part of the picture that shows it. `library` is the id of the
 * closest material in the bundled library (materialLibrary.ts), if one is close; `search` is what to look for in a stock
 * library to find a picture of it, in English.
 */
export type FoundMaterial = { name: string; finish: string; box: Box; library?: string; search: string };
/** A piece of furniture or an object in a picture: its name, the box around it, a point that is on it, and its stock search. */
export type FoundObject = { name: string; box: Box; point: { x: number; y: number }; search: string };
export type Found = { materials: FoundMaterial[]; objects: FoundObject[] };

export const MAX_MATERIALS = 8;
export const MAX_OBJECTS = 12;
/** Longest side, in pixels, of the picture sent to be looked at (more adds cost and no detail the model uses). */
export const LOOK_MAX_SIDE = 1568;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const label = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : NaN);

/** A box from [x0, y0, x1, y1] in thousandths of the picture; null when it isn't one or is too small to use. */
function boxOf(v: unknown, least: number): Box | null {
  if (!Array.isArray(v) || v.length !== 4) return null;
  const [a, b, c, d] = v.map((n) => clamp01(num(n) / 1000));
  if ([a, b, c, d].some(Number.isNaN)) return null;
  const x = Math.min(a, c), y = Math.min(b, d), width = Math.abs(c - a), height = Math.abs(d - b);
  return width >= least && height >= least ? { x, y, width, height } : null;
}

/**
 * What the model answered, made safe to use: boxes inside the picture and big enough to crop, names trimmed, each material
 * once (by name and finish), at most MAX_MATERIALS and MAX_OBJECTS. A point that is not inside its object's box becomes the
 * box's middle. A library id that isn't in `libraryIds` is dropped, and a missing search phrase is made from the name.
 */
export function cleanFound(raw: unknown, libraryIds?: ReadonlySet<string>): Found {
  const r = (raw ?? {}) as { materials?: unknown; objects?: unknown };
  const materials: FoundMaterial[] = [];
  const seen = new Set<string>();
  for (const m of Array.isArray(r.materials) ? r.materials : []) {
    const name = label(m?.name, 60), finish = label(m?.finish, 60), box = boxOf(m?.box, 0.03);
    const key = `${name}|${finish}`.toLowerCase();
    if (!name || !box || seen.has(key)) continue;
    seen.add(key);
    const library = label(m?.library, 60);
    materials.push({ name, finish, box, ...(library && libraryIds?.has(library) ? { library } : {}), search: label(m?.search, 80) || `${name} texture` });
    if (materials.length >= MAX_MATERIALS) break;
  }
  const objects: FoundObject[] = [];
  for (const o of Array.isArray(r.objects) ? r.objects : []) {
    const name = label(o?.name, 60), box = boxOf(o?.box, 0.02);
    if (!name || !box) continue;
    const p = Array.isArray(o?.point) && o.point.length === 2 ? { x: num(o.point[0]) / 1000, y: num(o.point[1]) / 1000 } : null;
    const inside = p && p.x > box.x && p.x < box.x + box.width && p.y > box.y && p.y < box.y + box.height;
    objects.push({ name, box, point: inside ? p! : { x: box.x + box.width / 2, y: box.y + box.height / 2 }, search: label(o?.search, 80) || `${name} isolated on white` });
    if (objects.length >= MAX_OBJECTS) break;
  }
  return { materials, objects };
}

// ── A material's tile ──

/** A square of the picture, in pixels. */
export type Tile = { x: number; y: number; side: number };

/**
 * The most even square inside `box` of a picture given as RGBA bytes: the tile that best shows a material on its own, without
 * the edge of the next surface, a shadow line or a highlight across it. The model's box is rough, so the tile is searched for
 * inside it: squares of two sizes are slid over the box and each is scored by how much its sixteen parts differ in average
 * color (a wood grain or a weave differs little from part to part; a tile that crosses onto the wall differs a lot). The
 * larger square wins unless the smaller one is clearly more even. The picture should be small (a few hundred pixels a side).
 */
export function bestTile(rgba: ArrayLike<number>, width: number, height: number, box: Box): Tile {
  const bx = Math.max(0, Math.floor(box.x * width)), by = Math.max(0, Math.floor(box.y * height));
  const bw = Math.max(1, Math.min(width - bx, Math.round(box.width * width))), bh = Math.max(1, Math.min(height - by, Math.round(box.height * height)));
  const full = Math.max(1, Math.min(bw, bh));
  // Sums of each channel over any rectangle in one step (an integral image of the box).
  const W = bw + 1;
  const sum = [0, 1, 2].map(() => new Float64Array(W * (bh + 1)));
  for (let y = 0; y < bh; y++) {
    const row = [0, 0, 0];
    for (let x = 0; x < bw; x++) {
      const i = ((by + y) * width + bx + x) * 4;
      for (let c = 0; c < 3; c++) { row[c] += rgba[i + c]; sum[c][(y + 1) * W + x + 1] = sum[c][y * W + x + 1] + row[c]; }
    }
  }
  const mean = (c: number, x0: number, y0: number, x1: number, y1: number) =>
    (sum[c][y1 * W + x1] - sum[c][y0 * W + x1] - sum[c][y1 * W + x0] + sum[c][y0 * W + x0]) / Math.max(1, (x1 - x0) * (y1 - y0));
  /** How much the sixteen parts of a square differ in average color (0 for one flat color). */
  const unevenness = (x: number, y: number, s: number) => {
    const parts: number[][] = [];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const x0 = x + Math.floor((i * s) / 4), x1 = x + Math.floor(((i + 1) * s) / 4), y0 = y + Math.floor((j * s) / 4), y1 = y + Math.floor(((j + 1) * s) / 4);
      parts.push([0, 1, 2].map((c) => mean(c, x0, y0, Math.max(x0 + 1, x1), Math.max(y0 + 1, y1))));
    }
    const avg = [0, 1, 2].map((c) => parts.reduce((n, p) => n + p[c], 0) / parts.length);
    return Math.sqrt(parts.reduce((n, p) => n + (p[0] - avg[0]) ** 2 + (p[1] - avg[1]) ** 2 + (p[2] - avg[2]) ** 2, 0) / parts.length);
  };
  let best = { x: 0, y: 0, side: full, score: Infinity };
  for (const [share, handicap] of [[1, 0], [0.6, 3]] as const) {
    const s = Math.max(Math.min(full, 8), Math.round(full * share));
    const step = Math.max(1, Math.floor(s / 6));
    const cx = (bw - s) / 2, cy = (bh - s) / 2;
    for (let y = 0; y + s <= bh; y += step) for (let x = 0; x + s <= bw; x += step) {
      // a little pull to the middle of the box, where the model was pointing, to settle near-ties
      const score = unevenness(x, y, s) + handicap + (Math.hypot(x - cx, y - cy) / Math.max(1, Math.hypot(bw, bh))) * 2;
      if (score < best.score) best = { x, y, side: s, score };
    }
  }
  return { x: bx + best.x, y: by + best.y, side: best.side };
}

/** The average color of RGBA pixels (a tile's), as "#a1b2c3"; see-through pixels are left out. */
export function averageHex(rgba: ArrayLike<number>): string {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; n++;
  }
  return hexOf((n ? [r / n, g / n, b / n] : [148, 163, 184]) as RGB);
}

/** The biggest square in the middle of a w × h picture (a stock texture is used by its middle). */
export function centerSquare(width: number, height: number): Tile {
  const side = Math.max(1, Math.min(width, height));
  return { x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), side };
}

/** A picture found in the stock library: its id there, a preview to show, who made it and its page. */
export type StockPicture = { id: number; title: string; preview: string; author: string; page: string };

/**
 * The phrases to ask the stock library for, the most exact first: the AI's whole phrase, then the same with fewer describing
 * words in front of what it is ("exposed dark rubble stone wall texture" → "rubble stone wall texture" → "stone wall texture"),
 * since the library answers a long phrase it can't match in full with nothing at all. The ending that says which kind of
 * photo is wanted ("texture", "isolated on white") stays on; for an object the last try is its plain name.
 */
export function stockSearches(term: string): string[] {
  const words = term.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lower = words.map((w) => w.toLowerCase());
  const ends = (...tail: string[]) => lower.length > tail.length && tail.every((w, i) => lower[lower.length - tail.length + i] === w);
  const tail = ends("isolated", "on", "white") ? 3 : ends("texture") ? 1 : 0;
  const core = words.slice(0, words.length - tail), end = words.slice(words.length - tail);
  const out = [words.join(" ")];
  for (const keep of [3, 2]) if (core.length > keep) out.push([...core.slice(-keep), ...end].join(" "));
  if (tail === 3 && core.length >= 2) out.push(core.slice(-2).join(" "));
  return [...new Set(out)].filter((q) => q.length >= 2);
}

/**
 * The pictures in the stock library's answer to a search that can be shown: each needs an id and an https preview (`anyWeb`
 * lets http through too, for a stand-in service in tests). Left out, when the answer says so: what isn't a photo, and what
 * only a paid license covers (the search asks the library to leave those out, but may have had to ask without its filters).
 * The answer comes from outside, so nothing about it is taken for granted.
 */
export function stockPictures(answer: unknown, anyWeb = false): StockPicture[] {
  const data = (answer as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  type Answered = { id?: unknown; title?: unknown; url?: unknown; licenses?: unknown; image?: { type?: unknown }; author?: { name?: unknown } };
  return data.flatMap((r: Answered | null) => {
    const id = typeof r?.id === "string" && /^\d+$/.test(r.id) ? Number(r.id) : r?.id;
    const preview = stockPreview(r, anyWeb);
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0 || !preview) return [];
    const kind = text(r?.image?.type).toLowerCase();
    if (kind && kind !== "photo") return [];
    const licenses = Array.isArray(r?.licenses) ? r.licenses.map((l: { type?: unknown } | null) => text(l?.type).toLowerCase()).filter(Boolean) : [];
    if (licenses.length && !licenses.includes("freemium")) return [];
    const page = text(r?.url);
    return [{ id, title: text(r?.title).slice(0, 120), preview, author: text(r?.author?.name).slice(0, 80), page: /^https:\/\//.test(page) ? page : "" }];
  });
}

/**
 * The address of the preview picture in one item of the stock library's answer, as https; "" if it has none. It is looked for
 * where the service documents it (image.source.url) and then anywhere else under the item's picture fields, since the live
 * service has not always answered in the documented shape. An address without a scheme, or with http, is read as https.
 */
function stockPreview(item: unknown, anyWeb: boolean): string {
  const usable = (v: unknown): string => {
    if (typeof v !== "string") return "";
    const u = v.trim().replace(/^\/\//, "https://");
    if (/^https:\/\/\S+$/.test(u)) return u;
    if (/^http:\/\/\S+$/.test(u)) return anyWeb ? u : u.replace(/^http:/, "https:");
    return "";
  };
  /** The first usable address under `v`, the fields named like an address first. */
  const within = (v: unknown, depth: number): string => {
    if (typeof v === "string") return usable(v);
    if (!v || typeof v !== "object" || depth > 4) return "";
    const entries = Object.entries(v as Record<string, unknown>);
    for (const [k, x] of entries) if (/^(url|src|href|large|medium|small|preview|thumbnail)$/i.test(k) && usable(x)) return usable(x);
    for (const [, x] of entries) { const found = within(x, depth + 1); if (found) return found; }
    return "";
  };
  const r = item as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return "";
  for (const k of ["image", "preview", "previews", "thumbnail", "thumbnails", "images"]) { const found = within(r[k], 0); if (found) return found; }
  return "";
}

/** A stock product picture shows one object and little else: the whole frame is the object's box, its middle the point on it. */
export const wholeFrame = (name: string): FoundObject =>
  ({ name, box: { x: 0.02, y: 0.02, width: 0.96, height: 0.96 }, point: { x: 0.5, y: 0.5 }, search: "" });

// ── An object's mask ──

/** The part of a picture cropped to cut an object out: its box and a margin around it, kept inside the picture (pixels). */
export function cropAround(box: Box, width: number, height: number, margin = 0.15) {
  const mx = box.width * width * margin, my = box.height * height * margin;
  const x = Math.max(0, Math.floor(box.x * width - mx)), y = Math.max(0, Math.floor(box.y * height - my));
  const x1 = Math.min(width, Math.ceil((box.x + box.width) * width + mx)), y1 = Math.min(height, Math.ceil((box.y + box.height) * height + my));
  return { x, y, width: Math.max(1, x1 - x), height: Math.max(1, y1 - y) };
}

/**
 * The hints the cut-out model gets for an object, in fractions of the crop: a loop around its box (as someone would circle
 * it) and the point that is on it.
 */
export function hintsFor(o: FoundObject, crop: { x: number; y: number; width: number; height: number }, width: number, height: number) {
  const nx = (v: number) => Math.max(0.001, Math.min(0.999, (v * width - crop.x) / crop.width));
  const ny = (v: number) => Math.max(0.001, Math.min(0.999, (v * height - crop.y) / crop.height));
  const { x, y, width: w, height: h } = o.box;
  const loop: { x: number; y: number }[] = [];
  const N = 12;
  for (let i = 0; i <= N; i++) loop.push({ x: nx(x + (w * i) / N), y: ny(y) });
  for (let i = 1; i <= N; i++) loop.push({ x: nx(x + w), y: ny(y + (h * i) / N) });
  for (let i = 1; i <= N; i++) loop.push({ x: nx(x + w - (w * i) / N), y: ny(y + h) });
  for (let i = 1; i <= N; i++) loop.push({ x: nx(x), y: ny(y + h - (h * i) / N) });
  return { loop, point: { x: nx(o.point.x), y: ny(o.point.y) } };
}

/**
 * A cut-out model's mask (how sure it is of every pixel, 0–1) turned into the cutout's see-through channel: sure pixels solid,
 * unsure ones gone, a soft step between so edges aren't jagged; and specks away from the object dropped (only pieces at least
 * a twentieth the size of the biggest piece stay). Returns the alpha bytes, the box of what is left (null for nothing) and the
 * share of the mask it covers.
 */
export function shapeMask(mask: ArrayLike<number>, width: number, height: number) {
  const n = width * height;
  const alpha = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) {
    const t = Math.max(0, Math.min(1, (mask[i] - 0.3) / 0.4));
    alpha[i] = Math.round(t * t * (3 - 2 * t) * 255);
  }
  // Pieces: pixels at least half solid that touch side to side.
  const piece = new Int32Array(n);
  const sizes: number[] = [0];
  const stack = new Int32Array(n);
  for (let s = 0; s < n; s++) {
    if (alpha[s] < 128 || piece[s]) continue;
    const id = sizes.length;
    let top = 0, size = 0;
    stack[top++] = s; piece[s] = id;
    while (top) {
      const i = stack[--top];
      size++;
      const x = i % width;
      if (x > 0 && alpha[i - 1] >= 128 && !piece[i - 1]) { piece[i - 1] = id; stack[top++] = i - 1; }
      if (x < width - 1 && alpha[i + 1] >= 128 && !piece[i + 1]) { piece[i + 1] = id; stack[top++] = i + 1; }
      if (i >= width && alpha[i - width] >= 128 && !piece[i - width]) { piece[i - width] = id; stack[top++] = i - width; }
      if (i + width < n && alpha[i + width] >= 128 && !piece[i + width]) { piece[i + width] = id; stack[top++] = i + width; }
    }
    sizes.push(size);
  }
  const keep = Math.max(...sizes) / 20;
  // A pixel stays when it belongs to a kept piece, or is the soft edge next to one.
  const kept = (i: number) => piece[i] > 0 && sizes[piece[i]] >= keep;
  let x0 = width, y0 = height, x1 = -1, y1 = -1, solid = 0;
  for (let i = 0; i < n; i++) {
    if (!alpha[i]) continue;
    const x = i % width, y = (i - x) / width;
    const stays = piece[i] ? kept(i)
      : (x > 0 && kept(i - 1)) || (x < width - 1 && kept(i + 1)) || (y > 0 && kept(i - width)) || (y < height - 1 && kept(i + width));
    if (!stays) { alpha[i] = 0; continue; }
    if (alpha[i] >= 128) solid++;
    if (alpha[i] >= 26) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return { alpha, box: x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }, cover: solid / Math.max(1, n) };
}

/** Whether a shaped mask is worth using: it holds a real part of the crop, and not all of it (which is the crop, uncut). */
export const maskUsable = (m: { box: unknown; cover: number }) => !!m.box && m.cover >= 0.04 && m.cover <= 0.97;

// ── On the board ──

/** What an item keeps of the stock picture it shows, so it can be credited and found again. */
export const stockCredit = (p: StockPicture) => ({ id: p.id, author: p.author, page: p.page });

/** Where to look a found material or object up on the web: a search for it by name. */
export const findOnlineUrl = (query: string) => `https://www.google.com/search?q=${encodeURIComponent(query.replace(/\s+/g, " ").trim())}`;
/** What goes under an item to find it on the web: the label of the link and what is searched for. */
export type FindLink = { label: string; query: string };

/** A link pill (see EmbedElement.chip) that opens a web search for an item, to go under it in its group. */
function findChip(find: FindLink, box: { x: number; y: number; width: number; height: number }, groupId: string, z: number): BoardElement {
  const el = makeElement("embed", box.x, box.y, { width: box.width, height: box.height, groupId, z }) as EmbedElement;
  el.url = findOnlineUrl(find.query);
  el.title = find.label;
  el.chip = true;
  return el;
}

/** The next free material code on a board: M01, M02… */
export function nextMaterialCode(els: BoardElement[], taken: string[] = []) {
  const used = new Set([...els.map((e) => e.meta?.material?.code), ...taken]);
  for (let i = 1; ; i++) { const c = `M${String(i).padStart(2, "0")}`; if (!used.has(c)) return c; }
}

/** A material swatch's caption lines: its code and name, then finish, supplier and cost when it has them. */
export const materialCaption = (m: Material) =>
  [`${m.code} · ${m.name}`, m.finish, m.supplier, m.cost ? `${m.cost.toLocaleString()} /m²` : ""].filter(Boolean) as string[];

/**
 * A material swatch as the Material board plug-in makes them, at (0, 0): a square `side` wide showing a picture (`src`) or,
 * without one, the material's color, and a caption under it, grouped. `of` is the picture a sample was cropped from.
 */
export function materialSwatch(mat: Material, src: string, side = 220, opts: { of?: string; groupId?: string; z?: number; stock?: StockPicture; find?: FindLink } = {}): BoardElement[] {
  const groupId = opts.groupId ?? newId();
  const k = side / 220;
  const meta = { material: mat, ...(opts.of ? { sampleOf: opts.of } : {}), ...(opts.stock ? { stock: stockCredit(opts.stock) } : {}) };
  const z = opts.z ?? Date.now();
  let swatch: BoardElement;
  if (src) {
    swatch = makeElement("image", 0, 0, { width: side, height: side, fill: "transparent", stroke: "transparent", groupId, z, meta });
    (swatch as ImageElement).src = src;
  } else {
    swatch = makeElement("rect", 0, 0, { width: side, height: side, fill: mat.color, stroke: "#cbd5e1", text: "", groupId, z, meta });
  }
  const lines = materialCaption(mat);
  const caption = makeElement("text", 0, side + 12 * k, {
    width: side, height: lines.length * 22 * k + 8, fontSize: Math.round(15 * k), groupId, z: z + 1, text: lines.join("\n"),
  });
  if (!opts.find) return [swatch, caption];
  return [swatch, caption, findChip(opts.find, { x: 0, y: caption.y + caption.height + 6 * k, width: side, height: 30 * k }, groupId, z + 2)];
}

/**
 * An object cut out of a picture, at (0, 0): the cutout (a see-through PNG at `src`) `width` × `height` and its name under
 * it, grouped. It remembers its name and the picture it came from. `fontSize` is the name's, so cutouts of one picture can
 * share a size; without it the name is sized to the cutout. `find` adds a link under the name that looks it up on the web.
 *
 * With `cell`, the group is one square of a grid instead: the cutout is made to fit a square `cell` wide (never cropped),
 * standing on its bottom edge in the middle, and the name is wrapped under it within the cell's width, so squares set out
 * side by side line up and don't run into each other.
 */
export function cutoutItems(name: string, src: string, width: number, height: number, opts: { of?: string; groupId?: string; z?: number; fontSize?: number; stock?: StockPicture; find?: FindLink; cell?: number } = {}): BoardElement[] {
  const groupId = opts.groupId ?? newId();
  const z = opts.z ?? Date.now();
  const meta = { cutout: { name, ...(opts.of ? { of: opts.of } : {}) }, ...(opts.stock ? { stock: stockCredit(opts.stock) } : {}) };
  const cell = opts.cell;
  if (cell) { const k = Math.min(cell / width, cell / height); width *= k; height *= k; }
  const pic = makeElement("image", cell ? (cell - width) / 2 : 0, cell ? cell - height : 0, { width, height, fill: "transparent", stroke: "transparent", groupId, z, meta }) as ImageElement;
  pic.src = src;
  const fontSize = Math.max(4, Math.round((opts.fontSize ?? (cell ? cell * 0.085 : Math.max(width, height) * 0.06)) * 10) / 10);
  // about 0.6 of the font size a letter, and the 10 units of padding text has each side
  const letter = fontSize * 0.6;
  let caption: BoardElement;
  if (cell) {
    // as many lines as the name needs at this width (a long word may take a line of its own)
    const perLine = Math.max(4, Math.floor((cell - 20) / letter));
    let lines = 1, used = 0;
    for (const word of name.split(" ")) {
      if (used && used + 1 + word.length > perLine) { lines++; used = 0; }
      used += (used ? 1 : 0) + word.length;
      while (used > perLine) { lines++; used -= perLine; }
    }
    caption = makeElement("text", 0, cell + fontSize * 0.6, { width: cell, height: lines * fontSize * 1.3 + 8, fontSize, align: "center", groupId, z: z + 1, text: name, meta });
  } else {
    // wide enough for the name on one line
    const w = Math.max(width, name.length * letter + 22);
    caption = makeElement("text", (width - w) / 2, height + fontSize * 0.6, { width: w, height: fontSize * 1.5 + 8, fontSize, align: "center", groupId, z: z + 1, text: name, meta });
  }
  if (!opts.find) return [pic, caption];
  // in a grid the links line up under names of one or two lines
  const chipH = fontSize * 2, chipW = cell ?? Math.max(width, fontSize * 10);
  return [pic, caption, findChip(opts.find, { x: cell ? 0 : (width - chipW) / 2, y: caption.y + (cell ? Math.max(caption.height, 2 * fontSize * 1.3 + 8) : caption.height) + fontSize * 0.3, width: chipW, height: chipH }, groupId, z + 2)];
}

/** How many squares across a grid of `n` cutouts under a picture is: four to six, in about two rows. */
export const cutoutColumns = (n: number) => Math.min(6, Math.max(4, Math.ceil(n / 2)));

/**
 * Runs `job` over every item, at most `limit` at a time, and gives the results in the items' order. Stops handing out new
 * items after the first failure and rejects with it.
 */
export async function mapLimited<T, R>(items: T[], limit: number, job: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let at = 0, failed = false;
  const lane = async () => {
    while (!failed && at < items.length) {
      const i = at++;
      try { out[i] = await job(items[i], i); } catch (e) { failed = true; throw e; }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, lane));
  return out;
}

/**
 * Groups of items (each from (0, 0), like materialSwatch's) set out in rows from (x, y), left to right, wrapping after
 * `maxWidth`; rows are as tall as their tallest group.
 */
export function flowGroups(groups: BoardElement[][], x: number, y: number, maxWidth: number, gap: number): BoardElement[] {
  const out: BoardElement[] = [];
  let cx = 0, cy = 0, rowH = 0;
  for (const g of groups) {
    const w = Math.max(...g.map((e) => e.x + e.width)) - Math.min(0, ...g.map((e) => e.x));
    const h = Math.max(...g.map((e) => e.y + e.height));
    const left = -Math.min(0, ...g.map((e) => e.x));
    if (cx > 0 && cx + w > maxWidth) { cx = 0; cy += rowH + gap; rowH = 0; }
    for (const e of g) out.push({ ...e, x: x + cx + left + e.x, y: y + cy + e.y } as BoardElement);
    cx += w + gap;
    rowH = Math.max(rowH, h);
  }
  return out;
}

/** The picture an item was taken from (a color swatch, a material sample or a cutout), if it is still on the board. */
export function sourcePicture(el: BoardElement, elements: BoardElement[]): BoardElement | null {
  const id = el.meta?.cutout?.of ?? el.meta?.sampleOf ?? el.meta?.swatch?.of;
  return (id && elements.find((e) => e.id === id && e.type === "image")) || null;
}
