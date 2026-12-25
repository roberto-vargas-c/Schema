// What the Rhino plug-in (rhino/ in this repository) puts on boards: a model, a picture of a viewport, an AI image node
// fed by that picture, and material swatches. Each item remembers the key Rhino sent it with, so sending the same thing
// again changes the item that is already there instead of adding another. Kept free of the server so it can be tested.
import { makeElement, type BoardElement, type GenElement, type ImageElement, type Material, type ModelElement } from "./types";
import { materialCaption, materialSwatch, nextMaterialCode } from "./extract";
import { nodeAfter } from "./gen";
import { readModelView, type ModelView } from "./models";
import { RENDER_STYLES } from "./render";

export type RhinoKind = "model" | "view" | "material";
/** On an item sent from Rhino: what it is, the key it is found by when it is sent again, and the Rhino file it came from. */
export type RhinoMeta = { key: string; kind: RhinoKind; doc?: string };

/** Keys are made by the plug-in (a document id, then a name); anything else is refused. */
export const rhinoKey = (v: unknown) => (typeof v === "string" && /^[\w.:\- ]{1,160}$/.test(v) ? v : null);

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** The item sent from Rhino with this key, if it is still on the board. */
export function findRhino(els: BoardElement[], key: string, kind: RhinoKind) {
  return els.find((e) => e.meta?.rhino?.key === key && e.meta.rhino.kind === kind);
}

const meta = (kind: RhinoKind, key: string | null, doc: string) => (key ? { rhino: { key, kind, ...(doc && { doc }) } } : undefined);

export type RhinoModel = {
  src: string; name: string; size: number; key: string | null; doc: string;
  poster?: { src: string; width: number; height: number }; view?: ModelView | null; layers?: string[];
};

/** What a model item holds besides its place: the same fields the board writes when a file is dropped on it. */
const modelFields = (m: RhinoModel) => ({
  src: m.src, name: m.name, format: "3dm" as const, size: m.size,
  ...(m.poster && { poster: m.poster.src }), ...(m.view && { view: m.view }), ...(m.layers?.length && { layers: m.layers }),
});

/** A model item at (0, 0), as wide as the board makes them and as tall as its picture asks. */
export function modelItem(m: RhinoModel): ModelElement {
  const width = 480;
  const height = m.poster ? Math.round(Math.min(960, Math.max(200, (width * m.poster.height) / m.poster.width))) : 392;
  const el = makeElement("model", 0, 0, { width, height, fill: "transparent", stroke: "transparent", meta: meta("model", m.key, m.doc) }) as ModelElement;
  return Object.assign(el, modelFields(m));
}

/** The change that puts a newer file on a model item: it keeps its place and width, and what people wrote on it. */
export function modelPatch(cur: BoardElement, m: RhinoModel): Partial<BoardElement> {
  const patch: Partial<ModelElement> = { ...modelFields(m), meta: { ...cur.meta, ...meta("model", m.key, m.doc) } };
  // Without a new picture or view the old ones would show the old model.
  if (!m.poster) patch.poster = undefined;
  if (!m.view) patch.view = undefined;
  if (!m.layers?.length) patch.layers = undefined;
  if (m.poster) patch.height = Math.round(Math.min(cur.width * 2, Math.max(cur.width * 0.4, (cur.width * m.poster.height) / m.poster.width)));
  return patch as Partial<BoardElement>;
}

/** A view sent with a model, as JSON in a form field: null unless it is well formed. */
export function readViewField(v: unknown): ModelView | null {
  if (typeof v !== "string" || !v || v.length > 20000) return null;
  try { return readModelView(JSON.parse(v)); } catch { return null; }
}

/** Layer names sent with a model, as a JSON list in a form field. */
export function readLayersField(v: unknown): string[] {
  if (typeof v !== "string" || !v || v.length > 200000) return [];
  try {
    const list: unknown = JSON.parse(v);
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 500).map((x) => x.slice(0, 200)) : [];
  } catch { return []; }
}

/** What to make of a view with AI, sent along with it: the words and the look (one of RENDER_STYLES). */
export type RhinoRender = { prompt: string; style?: string };
export function readRenderField(prompt: unknown, style: unknown): RhinoRender | null {
  const p = clean(prompt, 4000);
  const s = RENDER_STYLES.find((x) => x.id === style)?.id;
  return p || s ? { prompt: p, ...(s && { style: s }) } : null;
}

/** Height of a viewport picture on the board. */
const VIEW_H = 600;

export type RhinoView = { src: string; width: number; height: number; name: string; key: string | null; doc: string; made?: { prompt: string; style?: string } };

/**
 * A picture of a Rhino viewport at (0, 0). With `render`, an AI image node next to it, already joined to the picture as
 * the drawing to follow and holding the words and the look, so one click on the node makes the render.
 * A picture that is itself an AI render made inside Rhino (`made`) says so, like renders made on the board.
 */
export function viewItems(v: RhinoView, render?: RhinoRender | null): BoardElement[] {
  const pic = makeElement("image", 0, 0, {
    width: Math.round((v.width / v.height) * VIEW_H), height: VIEW_H, fill: "transparent", stroke: "transparent",
    meta: { ...meta("view", v.key, v.doc), ...(v.made && { render: { kind: "render" as const, prompt: v.made.prompt, ...(v.made.style && { style: v.made.style }) } }) },
  }) as ImageElement;
  pic.src = v.src;
  if (v.name) pic.plan = { name: v.name };
  if (!render) return [pic];
  const { node, link } = nodeAfter(pic, [pic], 360, 520, "image");
  Object.assign(node as GenElement, { text: render.prompt, ...(render.style && { style: render.style }), fidelity: "exact" as const, count: 1 });
  return [pic, node, link];
}

/** The change that puts a newer picture on a view item: same place and width, the height its new shape asks. */
export function viewPatch(cur: BoardElement, v: RhinoView): Partial<BoardElement> {
  return {
    src: v.src, height: Math.round((cur.width * v.height) / v.width), ...(v.name && { plan: { ...(cur as ImageElement).plan, name: v.name } }),
    meta: { ...cur.meta, ...meta("view", v.key, v.doc) },
  } as Partial<BoardElement>;
}

/** A material as Rhino sends it: its name and color, what else Rhino knows about it, and the key it is found by. */
export type RhinoMaterial = { key: string; name: string; color: string; finish?: string; supplier?: string; cost?: number };

/** The materials in a request, as a JSON list: only well-formed ones, at most 60. */
export function readMaterialsField(v: unknown): RhinoMaterial[] {
  if (typeof v !== "string" || !v || v.length > 200000) return [];
  let list: unknown;
  try { list = JSON.parse(v); } catch { return []; }
  if (!Array.isArray(list)) return [];
  const out: RhinoMaterial[] = [];
  for (const raw of list.slice(0, 60)) {
    if (!raw || typeof raw !== "object") continue;
    const o = raw as Record<string, unknown>;
    const key = rhinoKey(o.key), name = clean(o.name, 80);
    const color = typeof o.color === "string" && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color.toLowerCase() : null;
    if (!key || !name || !color || out.some((m) => m.key === key)) continue;
    const finish = clean(o.finish, 80), supplier = clean(o.supplier, 80);
    const cost = typeof o.cost === "number" && Number.isFinite(o.cost) && o.cost > 0 ? o.cost : undefined;
    out.push({ key, name, color, ...(finish && { finish }), ...(supplier && { supplier }), ...(cost && { cost }) });
  }
  return out;
}

const SWATCH = 220, COLS = 4, CELL_W = 280, CELL_H = 360, PAD = 80, HEAD = 60;

/**
 * Rhino's materials as a material board. Materials already on the board (found by their keys) are brought up to date where
 * they are: the swatch's picture or color and the caption under it, keeping the code, supplier and cost people gave them.
 * The others come as new swatches in a frame of their own, laid out from (0, 0), with the next free codes.
 * `pictures` gives the uploaded texture of a material, by its key.
 */
export function materialsChange(els: BoardElement[], mats: RhinoMaterial[], pictures: Map<string, string>, title: string, doc: string) {
  const update: { id: string; patch: Partial<BoardElement> }[] = [];
  const fresh: BoardElement[] = [];
  const taken: string[] = [];
  let n = 0;
  for (const m of mats) {
    const cur = findRhino(els, m.key, "material");
    const src = pictures.get(m.key) ?? "";
    if (cur?.meta?.material) {
      const mat: Material = { ...cur.meta.material, name: m.name, color: m.color, ...(m.finish && { finish: m.finish }), ...(src && { texture: undefined }) };
      const patch: Partial<BoardElement> = { meta: { ...cur.meta, material: mat } };
      if (cur.type === "image" && src) (patch as Partial<ImageElement>).src = src;
      if (cur.type !== "image") patch.fill = m.color;
      update.push({ id: cur.id, patch });
      const caption = cur.groupId ? els.find((e) => e.type === "text" && e.groupId === cur.groupId) : undefined;
      if (caption) update.push({ id: caption.id, patch: { text: materialCaption(mat).join("\n") } });
      continue;
    }
    const code = nextMaterialCode(els, taken);
    taken.push(code);
    const mat: Material = { code, name: m.name, color: m.color, ...(m.finish && { finish: m.finish }), ...(m.supplier && { supplier: m.supplier }), ...(m.cost && { cost: m.cost }) };
    const x = PAD + (n % COLS) * CELL_W, y = PAD + HEAD + Math.floor(n / COLS) * CELL_H;
    n++;
    for (const el of materialSwatch(mat, src, SWATCH)) {
      if (el.meta?.material) el.meta = { ...el.meta, ...meta("material", m.key, doc) };
      fresh.push({ ...el, x: el.x + x, y: el.y + y });
    }
  }
  if (!n) return { update, add: [] as BoardElement[], added: 0 };
  const cols = Math.min(n, COLS), rows = Math.ceil(n / COLS);
  const frame = makeElement("frame", 0, 0, { width: 2 * PAD + cols * CELL_W - (CELL_W - SWATCH), height: 2 * PAD + HEAD + rows * CELL_H - 40, text: title });
  return { update, add: [frame, ...fresh], added: n };
}

/** A material on a board, as the plug-in reads it to make a Rhino material: the swatch's picture is its texture. */
export type BoardMaterial = Material & { id: string; picture?: string; rhinoKey?: string };

/** The material swatches on a board, in the order of their codes. `pictureUrl` turns a swatch's picture into a full address. */
export function boardMaterials(els: BoardElement[], pictureUrl: (src: string) => string): BoardMaterial[] {
  const seen = new Set<string>();
  const out: BoardMaterial[] = [];
  for (const e of els) {
    const m = e.meta?.material;
    // Tags placed on plans carry the code only (materialTag); a swatch carries the material itself.
    if (!m || typeof m.code !== "string" || typeof m.name !== "string" || seen.has(m.code)) continue;
    seen.add(m.code);
    const src = e.type === "image" ? (e as ImageElement).src : m.texture ? `/textures/${m.texture}.webp` : "";
    const { texture: _texture, ...rest } = m;
    out.push({ ...rest, color: /^#[0-9a-f]{6}$/i.test(m.color ?? "") ? m.color : "#cccccc", id: e.id, ...(src && { picture: pictureUrl(src) }), ...(e.meta?.rhino?.kind === "material" && { rhinoKey: e.meta.rhino.key }) });
  }
  return out.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}
