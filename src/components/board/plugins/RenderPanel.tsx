"use client";

import { useEffect, useRef, useState } from "react";
import { Brush, Coins, Copy, ExternalLink, ImagePlus, KeyRound, Maximize2, Sparkles, StickyNote, Workflow, X } from "lucide-react";
import { makeElement, newId, type BoardElement, type ConnectorElement, type ImageElement } from "@/lib/board/types";
import { DEFAULT_MODEL, FIDELITY, MAX_REFS, REFS_MAX, RENDER_MODELS, RENDER_STYLES, costLabel, costOf, modelFor, nearestRatio, pixelsFor, refGroups, renderCaption, sheetGrid, sizeOf, RENDER_MAX_SIDE, type Fidelity, type RenderSize } from "@/lib/board/render";
import { PluginPanel, Section, boxOf, type PluginContext } from "./shared";
import { tr, trj, trn } from "@/lib/i18n";

type Kind = "render" | "variation" | "edit" | "upscale";
type Use = { kind: Kind; images: number; credits: number | null; cents: number | null; provider: string; createdAt: string };
export type Status = {
  enabled: boolean; provider: "magnific" | "fal" | null; own?: boolean; signedIn: boolean; left: number | null; perDay: number;
  connected?: { hint: string; since: string } | null;
  usage?: { month: { credits: number; cents: number; images: number }; recent: Use[] };
};
/** "≈ 1,250 credits", "≈ $0.40", both, or "Nothing yet". */
const monthLabel = (m: { credits: number; cents: number }) =>
  [m.credits ? costLabel({ credits: m.credits }) : "", m.cents ? costLabel({ cents: m.cents }) : ""].filter(Boolean).join(" + ") || tr("Nothing yet");
const KIND_NAME: Record<string, string> = { render: "Render", variation: "Variation", edit: "Repaint", upscale: "Upscale", workflow: "ComfyUI workflow" };
const MAGNIFIC_KEYS = "https://www.magnific.com/user/organization/api-keys";

/** The Magnific model and picture size last picked for renders or for repaints, kept in this browser. */
export function useModel(use: "render" | "edit") {
  const store = `schema.render.model.${use}`, sizeStore = `schema.render.size.${use}`;
  const [id, setId] = useState<string>(DEFAULT_MODEL[use]);
  const [size, setSize] = useState<RenderSize | undefined>();
  useEffect(() => {
    const saved = localStorage.getItem(store);
    if (saved && modelFor(use, saved).id === saved) setId(saved);
    const s = localStorage.getItem(sizeStore);
    if (s === "1k" || s === "2k" || s === "4k") setSize(s);
  }, [store, sizeStore, use]);
  return [id, (v: string) => { setId(v); localStorage.setItem(store, v); }, size, (s: RenderSize) => { setSize(s); localStorage.setItem(sizeStore, s); }] as const;
}

/**
 * A dropdown of the Magnific models that can do `use`, with what the chosen one is good at under it and, with `onSize`, the sizes
 * it makes to pick from. Each model shows its credits a picture at the size picked.
 */
export function ModelPicker({ use, value, onChange, size, onSize }: {
  use: "render" | "edit"; value: string; onChange: (id: string) => void; size?: RenderSize; onSize?: (size: RenderSize) => void;
}) {
  const models = RENDER_MODELS.filter((m) => m.uses.includes(use));
  const chosen = modelFor(use, value);
  const at = sizeOf(chosen, size).id;
  return (
    <div className="space-y-0.5">
      <label className="flex items-center gap-2 text-xs text-slate-500">
        <span className="shrink-0">{tr("Model")}</span>
        <select className="input min-w-0 flex-1 py-1 text-xs" value={chosen.id} onChange={(e) => onChange(e.target.value)} aria-label={use === "edit" ? tr("Repaint model") : tr("Render model")}>
          {models.map((m) => <option key={m.id} value={m.id}>{m.name} · {costLabel({ credits: sizeOf(m, size).credits })}</option>)}
        </select>
      </label>
      {onSize && (
        <div className="flex items-center gap-2 text-xs text-slate-500" data-testid={`render-size-${use}`}>
          <span>{tr("Size")}</span>
          <div className="flex overflow-hidden rounded-md border border-slate-200">
            {chosen.sizes.map((s) => (
              <button key={s.id} type="button" onClick={() => onSize(s.id)} aria-pressed={at === s.id}
                className={`px-2 py-1 ${at === s.id ? "bg-rose-700 text-white" : "hover:bg-slate-50"}`}>{s.id.toUpperCase()}</button>
            ))}
          </div>
        </div>
      )}
      <p className="text-[11px] text-slate-400">{chosen.hint}</p>
    </div>
  );
}

export const loadImage = (src: string) => new Promise<HTMLImageElement>((ok, fail) => {
  const img = new window.Image();
  img.onload = () => ok(img);
  img.onerror = () => fail(new Error(tr("Couldn't read that picture.")));
  img.src = src;
});
export const toBlob = (c: HTMLCanvasElement, type: string) => new Promise<Blob>((ok, fail) =>
  c.toBlob((b) => (b ? ok(b) : fail(new Error(tr("Couldn't read that picture.")))), type, 0.92));
export const canvas = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });

/** A reference picture, made smaller so it goes up quickly. */
export async function shrink(file: Blob, side = 1024): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const k = Math.min(1, side / Math.max(img.width, img.height));
    const c = canvas(img.width * k, img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await toBlob(c, "image/jpeg");
  } finally { URL.revokeObjectURL(url); }
}

/** Several reference pictures side by side in one picture, each filling its square, for a model that reads fewer pictures than there are. */
export async function referenceSheet(pics: Blob[], side = RENDER_MAX_SIDE): Promise<Blob> {
  const { cols, rows } = sheetGrid(pics.length);
  const cell = Math.floor(side / cols), gap = Math.max(2, Math.round(cell / 60));
  const c = canvas(cols * cell, rows * cell);
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  for (const [i, pic] of pics.entries()) {
    const url = URL.createObjectURL(pic);
    try {
      const img = await loadImage(url);
      // the middle of the picture, as a square
      const s = Math.min(img.width, img.height);
      g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, (i % cols) * cell + gap, Math.floor(i / cols) * cell + gap, cell - 2 * gap, cell - 2 * gap);
    } finally { URL.revokeObjectURL(url); }
  }
  return toBlob(c, "image/jpeg");
}

/**
 * The reference pictures as a model that reads `takes` pictures gets them: each alone while they fit, else the last ones together as a
 * sheet (see refGroups). `sheet` says whether the last picture is one. `alone` readies a picture that goes by itself.
 */
export async function packReferences(pics: Blob[], takes: number, alone: (pic: Blob) => Blob | Promise<Blob> = shrink): Promise<{ files: Blob[]; sheet: boolean }> {
  const groups = refGroups(pics.length, takes);
  const files = await Promise.all(groups.map((g) => (g.length === 1 ? alone(pics[g[0]]) : referenceSheet(g.map((i) => pics[i])))));
  return { files, sheet: groups.some((g) => g.length > 1) };
}

/** The picture on white: see-through parts of the board would otherwise turn black in a JPEG. */
export async function onWhite(blob: Blob, color = "#fff"): Promise<Blob> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const c = canvas(img.width, img.height);
    const g = c.getContext("2d")!;
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0);
    return await toBlob(c, "image/jpeg");
  } finally { URL.revokeObjectURL(url); }
}

/** A see-through canvas the size of `mask` whose opacity follows the mask's white, softened by `feather` pixels. */
function alphaOf(mask: CanvasImageSource & { width: number; height: number }, feather: number, color = "#000") {
  const c = canvas(mask.width, mask.height);
  const g = c.getContext("2d")!;
  if (feather > 0) g.filter = `blur(${feather}px)`;
  g.drawImage(mask, 0, 0);
  g.filter = "none";
  const d = g.getImageData(0, 0, c.width, c.height);
  const [r, gr, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  for (let i = 0; i < d.data.length; i += 4) { d.data[i + 3] = d.data[i]; d.data[i] = r; d.data[i + 1] = gr; d.data[i + 2] = b; }
  g.putImageData(d, 0, 0);
  return c;
}

/**
 * Keeps the original outside the marked part: the edited picture (scaled to the original's size) shows through the mask, with a soft
 * edge. Services without masks can change the whole picture a little; this puts back everything that wasn't marked.
 */
export async function keepUnmarked(original: Blob, mask: Blob, edited: string): Promise<Blob> {
  const ou = URL.createObjectURL(original), mu = URL.createObjectURL(mask);
  try {
    const [o, m, e] = await Promise.all([loadImage(ou), loadImage(mu), loadImage(edited)]);
    const out = canvas(o.width, o.height);
    const g = out.getContext("2d")!;
    g.drawImage(o, 0, 0);
    const layer = canvas(o.width, o.height);
    const l = layer.getContext("2d")!;
    l.drawImage(e, 0, 0, o.width, o.height);
    l.globalCompositeOperation = "destination-in";
    l.drawImage(alphaOf(m, Math.max(2, Math.round(Math.max(o.width, o.height) / 150))), 0, 0);
    g.drawImage(layer, 0, 0);
    return await toBlob(out, "image/jpeg");
  } finally { URL.revokeObjectURL(ou); URL.revokeObjectURL(mu); }
}

/** The words on a note, text box or shape, as plain text. */
const wordsOf = (e: BoardElement) => (e.text ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
/** Elements that are only words (notes, text boxes, mind map topics): a render from them alone starts from the words, not a picture. */
const WORDS = new Set(["sticky", "text", "topic"]);

/**
 * A render as a small flow chart: pictures and notes joined by a connector to the selection (the arrow pointing at it; with no arrow
 * heads, from the connector's start) feed it, as reference pictures and as words for the prompt. Selecting the whole flow works too:
 * the items that feed another selected item are inputs, the rest is what gets rendered. When what's left is only words, the render
 * starts from the words and pictures alone, with no drawing.
 */
export function flowOf(selected: BoardElement[], elements: BoardElement[]) {
  const sel = selected.filter((e) => e.type !== "connector");
  const ids = new Set(sel.map((e) => e.id));
  const byId = new Map(elements.map((e) => [e.id, e]));
  const inputs = new Map<string, BoardElement>();
  const links: ConnectorElement[] = [];
  for (const c of elements) {
    if (c.type !== "connector") continue;
    const k = c as ConnectorElement;
    const [src, dst] = k.arrowStart && !k.arrowEnd ? [k.to.id, k.from.id] : [k.from.id, k.to.id];
    if (!src || !dst || src === dst || !ids.has(dst)) continue;
    const e = byId.get(src);
    if (!e || inputs.has(e.id) || !(e.type === "image" && !(e as ImageElement).animated) && !wordsOf(e)) continue;
    inputs.set(e.id, e); links.push(k);
  }
  let subject = sel.filter((e) => !inputs.has(e.id));
  // everything selected feeds something else selected (a loop): render the selection as it is
  if (!subject.length) { subject = sel; inputs.clear(); }
  const wordsOnly = subject.length > 0 && subject.every((e) => WORDS.has(e.type) && wordsOf(e));
  const pictures = [...inputs.values()].filter((e): e is ImageElement => e.type === "image");
  const notes = [...inputs.values()].filter((e) => e.type !== "image").map(wordsOf);
  if (wordsOnly) notes.unshift(...subject.map(wordsOf));
  return { subject, pictures, notes, wordsOnly, flow: inputs.size > 0 };
}

const overlaps = (a: BoardElement, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

/**
 * The picture as it shows on the board (crop and mirroring, not rotation) at most RENDER_MAX_SIDE pixels wide or high, and a mask the same
 * size that is white under the marks: rectangles and ellipses fill their shape, pen strokes are painted thick and filled when they loop
 * back to where they started (a lasso), anything else fills its box.
 */
export async function pictureAndMask(img: ImageElement, marks: BoardElement[]) {
  const k = pixelsFor(img.width, img.height);
  const pic = canvas(img.width * k, img.height * k);
  const source = await loadImage(img.src);
  const c = img.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const g = pic.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, pic.width, pic.height);
  g.save();
  g.translate(img.flipX ? pic.width : 0, img.flipY ? pic.height : 0);
  g.scale(img.flipX ? -1 : 1, img.flipY ? -1 : 1);
  g.drawImage(source, c.x * source.width, c.y * source.height, c.width * source.width, c.height * source.height, 0, 0, pic.width, pic.height);
  g.restore();

  if (!marks.length) return { picture: await toBlob(pic, "image/jpeg"), mask: null, marked: null, k };
  const mask = canvas(pic.width, pic.height);
  const m = mask.getContext("2d")!;
  m.fillStyle = "#000";
  m.fillRect(0, 0, mask.width, mask.height);
  m.fillStyle = m.strokeStyle = "#fff";
  m.lineCap = m.lineJoin = "round";
  // board units → the picture's pixels, undoing the picture's rotation about its top-left corner
  m.scale(k, k);
  m.rotate((-img.rotation * Math.PI) / 180);
  m.translate(-img.x, -img.y);
  const brush = Math.max(img.width, img.height) * 0.035;
  for (const e of marks) {
    m.save();
    m.translate(e.x, e.y);
    m.rotate((e.rotation * Math.PI) / 180);
    const pts = (e as unknown as { points?: number[] }).points;
    if (e.type === "ellipse") {
      m.beginPath();
      m.ellipse(e.width / 2, e.height / 2, e.width / 2, e.height / 2, 0, 0, Math.PI * 2);
      m.fill();
    } else if (Array.isArray(pts) && pts.length >= 4) {
      m.beginPath();
      m.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) m.lineTo(pts[i], pts[i + 1]);
      const n = pts.length;
      const closed = e.type === "area" || (n >= 12 && Math.hypot(pts[0] - pts[n - 2], pts[1] - pts[n - 1]) < 0.25 * Math.hypot(e.width, e.height));
      if (closed) { m.closePath(); m.fill(); }
      m.lineWidth = Math.max(brush, ((e as unknown as { strokeWidth?: number }).strokeWidth ?? 0) * 2);
      m.stroke();
    } else m.fillRect(0, 0, e.width, e.height);
    m.restore();
  }
  // nothing white: the marks missed the picture
  const px = m.getImageData(0, 0, mask.width, mask.height).data;
  let any = false;
  for (let i = 0; i < px.length && !any; i += 4 * 7) any = px[i] > 127;
  if (!any) throw new Error(tr("The marks don't touch the picture. Draw over the part to change."));
  // the picture with the marked part tinted magenta, for services that take no mask
  const marked = canvas(pic.width, pic.height);
  const mk = marked.getContext("2d")!;
  mk.drawImage(pic, 0, 0);
  mk.globalAlpha = 0.6;
  mk.drawImage(alphaOf(mask, 0, "#ff00ff"), 0, 0);
  return { picture: await toBlob(pic, "image/jpeg"), mask: await toBlob(mask, "image/png"), marked: await toBlob(marked, "image/jpeg"), k };
}

/**
 * AI render plug-in: turns the selection (a sketch, a massing model, a plan, a photo) into renders in a chosen look, makes variations of a
 * render, repaints the part of a picture someone has drawn over, and upscales renders (Magnific). The pictures are made on the server
 * (Magnific, or fal.ai) and land next to what they came from, each with a caption that says it is AI-made.
 */
export function RenderPanel({ ctx, query, onClose }: { ctx: PluginContext; query: string; onClose: () => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [style, setStyle] = useState(RENDER_STYLES[0].id);
  const [prompt, setPrompt] = useState("");
  const [fidelity, setFidelity] = useState<Fidelity>("balanced");
  const [count, setCount] = useState(2);
  const [references, setReferences] = useState<File[]>([]);
  const [change, setChange] = useState("");
  const [busy, setBusy] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refInput = useRef<HTMLInputElement>(null);
  const [connecting, setConnecting] = useState(false);
  const lastCost = useRef("");
  const [key, setKey] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [renderModel, setRenderModel, renderSize, setRenderSize] = useModel("render");
  const [editModel, setEditModel, editSize, setEditSize] = useModel("edit");

  const refresh = () => fetch(`/api/boards/${ctx.boardId}/render${query}`).then((r) => r.json()).then((s: Status) => setStatus(s)).catch(() => {});
  useEffect(() => {
    let live = true;
    fetch(`/api/boards/${ctx.boardId}/render${query}`).then((r) => r.json()).then((s: Status) => live && setStatus(s)).catch(() => {});
    return () => { live = false; };
  }, [ctx.boardId, query]);

  const connect = async () => {
    setKeyBusy(true); setKeyError(null);
    try {
      const res = await fetch("/api/me/magnific", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: key.trim() }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data.error && tr(data.error)) ?? tr("Couldn't connect"));
      setKey(""); setConnecting(false);
      ctx.toast(tr("Magnific connected. Your renders now use your own credits."));
      await refresh();
    } catch (e) {
      setKeyError(e instanceof Error ? e.message : tr("Couldn't connect"));
    } finally { setKeyBusy(false); }
  };
  const disconnect = async () => {
    await fetch("/api/me/magnific", { method: "DELETE" }).catch(() => {});
    ctx.toast(tr("Magnific disconnected."));
    await refresh();
  };
  /** The estimated cost of an action, for the label next to its button. */
  const priceOf = (kind: Kind, n: number) => (status?.provider
    ? costLabel(costOf(status.provider, kind, kind === "render" && refCount > 0, kind === "edit" ? editModel : renderModel, kind === "edit" ? editSize : renderSize), n) : "");
  const magnific = status?.provider === "magnific";

  const sel = ctx.selected.filter((e) => e.type !== "connector");
  const flow = flowOf(ctx.selected, ctx.elements);
  const refCount = flow.pictures.length + references.length;
  const usesRefs = magnific ? modelFor("render", renderModel).refs + (flow.wordsOnly ? 1 : 0) : MAX_REFS;
  const images = sel.filter((e): e is ImageElement => e.type === "image" && !(e as ImageElement).animated);
  // what a repaint or a variation works on: a render if one is selected, else the biggest picture
  const target = [...images].sort((a, b) => Number(!!b.meta?.render) - Number(!!a.meta?.render) || b.width * b.height - a.width * a.height)[0];
  const marks = target ? sel.filter((e) => e.id !== target.id && !(target.groupId && e.groupId === target.groupId) && overlaps(e, boxOf([target])!)) : [];
  const box = boxOf(flow.subject.length ? flow.subject : sel);

  const call = async (kind: Kind, form: FormData) => {
    const res = await fetch(`/api/boards/${ctx.boardId}/render${query}`, { method: "POST", body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data.error && tr(data.error)) ?? tr("Something went wrong"));
    refresh();
    const c = data.cost as { credits: number | null; cents: number | null } | undefined;
    lastCost.current = c ? costLabel({ credits: c.credits ?? undefined, cents: c.cents ?? undefined }) : "";
    return data.images as string[];
  };

  /** Puts the new pictures in a row to the right of what they came from (after earlier ones from the same source), each with a caption. */
  const place = async (kind: Kind, uris: string[], from: { x: number; y: number; width: number; height: number }, of: string, text: string,
    look: string | undefined, source: BoardElement[], finish?: (uri: string) => Promise<Blob>, link?: BoardElement) => {
    const h = from.height, added: BoardElement[] = [];
    // on empty space: right of the source, stepping past anything in the way (frames don't count, the source may sit in one)
    const obstacles = ctx.elements.filter((e) => e.type !== "frame" && e.type !== "connector");
    const free = (x: number, w: number) => {
      const r = { x: x - 16, y: from.y, width: w + 32, height: h + h / 10 };
      for (let i = 0; i < 500; i++) {
        const hit = [...obstacles, ...added].find((e) => overlaps(e, r));
        if (!hit) break;
        r.x = hit.x + hit.width + 16;
      }
      return r.x + 16;
    };
    let x = from.x + from.width + 48;
    const cap = renderCaption(kind, text, look);
    let z = Date.now();
    for (const [i, uri] of uris.entries()) {
      let blob = finish ? await finish(uri) : await (await fetch(uri)).blob();
      // very big results (an upscale as PNG) go up as JPEG, under the upload limit
      if (blob.size > 20 * 1024 * 1024) {
        const im = await loadImage(uri), c = canvas(im.width, im.height);
        c.getContext("2d")!.drawImage(im, 0, 0);
        blob = await toBlob(c, "image/jpeg");
      }
      const url = await ctx.upload(blob, `ai-${kind}-${i + 1}.${blob.type === "image/png" ? "png" : "jpg"}`);
      const im = await loadImage(url);
      const w = (im.width / Math.max(1, im.height)) * h;
      x = free(x, w);
      const groupId = newId();
      const pic = makeElement("image", x, from.y, { width: w, height: h, fill: "transparent", stroke: "transparent", z: z++, groupId,
        meta: { render: { kind, prompt: text, of, ...(look && { style: look }) } } }) as ImageElement;
      pic.src = url;
      const fs = Math.max(12, Math.round(h / 40));
      const label = makeElement("text", x, from.y + h + fs * 0.6, { width: w, height: fs * 3, text: cap, fontSize: fs, z: z++, groupId, meta: { render: { kind, prompt: text, of } } });
      added.push(pic, label);
      x += w + 32;
    }
    if (link) {
      for (const pic of added.filter((e) => e.type === "image")) {
        added.push(Object.assign(makeElement("connector", 0, 0, { z: z++ }) as ConnectorElement, {
          width: 0, height: 0, stroke: "#64748b", arrowEnd: true, arrowStart: false, style: "curved" as const,
          from: { id: link.id, x: link.x + link.width / 2, y: link.y + link.height / 2 },
          to: { id: pic.id, x: pic.x + pic.width / 2, y: pic.y + pic.height / 2 },
        }));
      }
    }
    ctx.api.add(added);
    ctx.focus([...source, ...added]);
    const spent = lastCost.current ? ` (${lastCost.current})` : "";
    ctx.toast(kind === "upscale" ? tr("Upscaled picture added{spent}.", { spent }) : (kind === "edit" ? trn(uris.length, "{n} AI repaint added{spent}.", "{n} AI repaints added{spent}.", { spent })
        : kind === "variation" ? trn(uris.length, "{n} AI variation added{spent}.", "{n} AI variations added{spent}.", { spent })
        : trn(uris.length, "{n} AI render added{spent}.", "{n} AI renders added{spent}.", { spent })));
  };

  const run = async (kind: Kind) => {
    setBusy(kind); setError(null);
    try {
      const form = new FormData();
      form.set("action", kind === "variation" ? "vary" : kind);
      form.set("count", String(count));
      if (magnific && kind !== "upscale") {
        form.set("model", kind === "edit" ? editModel : renderModel);
        const size = kind === "edit" ? editSize : renderSize;
        if (size) form.set("size", size);
      }
      let from: { x: number; y: number; width: number; height: number }, of: string, text: string, look: string | undefined, source: BoardElement[];
      let finish: ((uri: string) => Promise<Blob>) | undefined;
      let link: BoardElement | undefined;
      if (kind === "upscale") {
        if (!target) throw new Error(tr("Select a render or a picture first."));
        // the stored picture itself when it can go as it is (no re-encoding), else as the board shows it
        const stored = await fetch(target.src).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
        const plain = !target.crop && !target.flipX && !target.flipY;
        const pic = plain && stored && ["image/png", "image/jpeg", "image/webp"].includes(stored.type) && stored.size < 16 * 1024 * 1024
          ? stored : (await pictureAndMask(target, [])).picture;
        form.set("image", pic, "picture");
        form.set("count", "1");
        text = target.meta?.render?.prompt ?? "";
        from = { x: target.x, y: target.y, width: target.width, height: target.height }; of = target.id; look = target.meta?.render?.style; source = [target];
      } else if (kind === "edit") {
        if (!target) throw new Error(tr("Select a render or a picture first."));
        const { picture, mask, marked } = await pictureAndMask(target, marks);
        form.set("image", picture, "picture.jpg");
        if (mask) form.set("mask", mask, "mask.png");
        if (marked) form.set("marked", marked, "marked.jpg");
        if (mask) finish = (uri) => keepUnmarked(picture, mask, uri);
        text = change.trim();
        from = { x: target.x, y: target.y, width: target.width, height: target.height }; of = target.id; look = undefined; source = [target];
      } else {
        // a variation starts from the selected render (or picture); a render from everything selected, as the board shows it
        const src = kind === "variation" && target ? target : null;
        from = src ? { x: src.x, y: src.y, width: src.width, height: src.height } : box!;
        if (!from) throw new Error(tr("Select a sketch, model, plan or picture first."));
        const words = kind === "render" && flow.wordsOnly;
        if (!words) {
          const pic = await ctx.exportImage(from, pixelsFor(from.width, from.height), "image/png");
          if (!pic) throw new Error(tr("Couldn't take a picture of the selection."));
          form.set("image", await onWhite(pic), "selection.jpg");
        }
        if (kind === "render") {
          // the pictures joined to the selection first, then the ones added in the panel; past what the model reads they share a sheet
          const board = await Promise.all(flow.pictures.map((p) => fetch(p.src).then((r) => (r.ok ? r.blob() : null)).catch(() => null)));
          const refs = await packReferences([...board.filter((b): b is Blob => !!b), ...references], usesRefs);
          refs.files.forEach((r, i) => form.append("reference", r, `reference-${i + 1}.jpg`));
          if (refs.sheet) form.set("sheet", "1");
          if (flow.flow && board.some((b) => !b)) ctx.toast(tr("A connected picture couldn't be read, so it was left out."));
        }
        form.set("style", style);
        form.set("fidelity", kind === "variation" ? "exact" : fidelity);
        text = (kind === "variation" ? src?.meta?.render?.prompt ?? prompt : [...(kind === "render" ? flow.notes : []), prompt.trim()].filter(Boolean).join(". ")).trim().slice(0, 4000);
        if (words && !text && !form.getAll("reference").length) throw new Error(tr("Write on the notes what to make, or connect pictures to them."));
        of = src?.id ?? (flow.subject[0] ?? sel[0]).id;
        look = src ? src.meta?.render?.style : style;
        source = src ? [src] : flow.subject.length ? flow.subject : sel;
        // a render from a flow carries on the flow: an arrow from what was rendered to each result
        if (kind === "render" && flow.flow && flow.subject.length === 1) link = flow.subject[0];
        if (src?.meta?.render?.style) form.set("style", src.meta.render.style);
      }
      form.set("prompt", text);
      form.set("aspect", nearestRatio(from.width, from.height));
      await place(kind, await call(kind, form), from, of, text, look, source, finish, link);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Something went wrong"));
    } finally { setBusy(null); }
  };

  const can = !!status?.enabled && status.signedIn && !busy;
  const counter = (
    <div className="flex items-center gap-2 text-xs text-slate-500">
      <span>{tr("Pictures")}</span>
      <div className="flex overflow-hidden rounded-md border border-slate-200">
        {[1, 2, 3, 4].map((n) => (
          <button key={n} onClick={() => setCount(n)} className={`px-2.5 py-1 ${count === n ? "bg-rose-700 text-white" : "hover:bg-slate-50"}`}>{n}</button>
        ))}
      </div>
    </div>
  );

  return (
    <PluginPanel icon={Sparkles} title={tr("AI render")} onClose={onClose}>
      {status && !status.signedIn && <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{tr("Sign in with edit access to render.")}</p>}
      {status?.signedIn && (
        <div className="space-y-2 rounded-lg border border-slate-200 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 text-xs">
              <KeyRound size={14} className="shrink-0 text-slate-500" />
              {status.connected
                ? <span className="truncate" title={tr("Key ending {hint}", { hint: status.connected.hint })}>{tr("Your Magnific")}{" "}<span className="text-slate-400">· …{status.connected.hint}</span></span>
                : status.enabled
                  ? <span className="truncate text-slate-600">{tr("Using the studio's {provider} account", { provider: status.provider === "fal" ? "fal.ai" : "Magnific" })}</span>
                  : <span className="text-slate-600">{tr("Connect Magnific to render")}</span>}
            </span>
            {status.connected
              ? <button className="btn-ghost shrink-0 px-2 py-1 text-xs" onClick={disconnect}>{tr("Disconnect")}</button>
              : !connecting && <button className="btn-outline shrink-0 px-2 py-1 text-xs" onClick={() => setConnecting(true)}>{tr("Connect Magnific")}</button>}
          </div>
          {connecting && !status.connected && (
            <div className="space-y-1.5">
              <p className="text-[11px] text-slate-500">
                {trj("Your renders then use your own Magnific credits. Magnific connects apps with an API key: create one under {link} and paste it here. It's stored encrypted and only used for your renders.", {
                  link: <a className="underline" href={MAGNIFIC_KEYS} target="_blank" rel="noreferrer">Organization → API keys</a> })}
              </p>
              <input className="input py-1.5 font-mono text-xs" type="password" autoComplete="off" placeholder={tr("Magnific API key")} aria-label={tr("Magnific API key")}
                value={key} onChange={(e) => setKey(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && key.trim()) connect(); }} />
              {keyError && <p className="text-[11px] text-red-700">{keyError}</p>}
              <div className="flex gap-1">
                <button className="btn-primary flex-1 py-1 text-xs" disabled={!key.trim() || keyBusy} onClick={connect}>{keyBusy ? tr("Checking…") : tr("Connect")}</button>
                <button className="btn-ghost py-1 text-xs" onClick={() => { setConnecting(false); setKeyError(null); }}>{tr("Cancel")}</button>
              </div>
            </div>
          )}
          {status.usage && (
            <div className="border-t border-slate-100 pt-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-medium"><Coins size={14} className="text-amber-600" />{" "}{tr("This month")}</span>
                <span className="tabular-nums">{monthLabel(status.usage.month)}
                  <span className="text-slate-400">{" "}{trn(status.usage.month.images, "· {n} picture", "· {n} pictures")}</span>
                </span>
              </div>
              {status.usage.recent.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-[11px] text-slate-500">
                  {status.usage.recent.slice(0, 4).map((u, i) => (
                    <li key={i} className="flex justify-between gap-2">
                      <span>{tr(KIND_NAME[u.kind] ?? u.kind)}{u.images > 1 ? ` × ${u.images}` : ""}</span>
                      <span className="tabular-nums">{costLabel({ credits: u.credits ?? undefined, cents: u.cents ?? undefined }) || tr("cost not published")}</span>
                    </li>
                  ))}
                </ul>
              )}
              {status.provider === "magnific" && (
                <p className="mt-1.5 text-[11px] text-slate-400">
                  {tr("Estimates from Magnific's credit table. Magnific's API doesn't report the balance:")}{" "}
                  <a className="inline-flex items-center gap-0.5 underline" href="https://www.magnific.com" target="_blank" rel="noreferrer">{tr("see it on Magnific")}{" "}<ExternalLink size={10} /></a>
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <Section title={tr("Render the selection")}
        hint={!box ? tr("Select a sketch, massing model, plan view or photo. To combine several references and notes, connect them to it with arrows.")
          : flow.wordsOnly ? (refCount
            ? trn(flow.subject.length, "Makes a new picture from the words on the note and the reference pictures, with no drawing to follow.", "Makes a new picture from the words on the {n} notes and the reference pictures, with no drawing to follow.")
            : trn(flow.subject.length, "Makes a new picture from the words on the note, with no drawing to follow.", "Makes a new picture from the words on the {n} notes, with no drawing to follow."))
          : trn(flow.subject.length, "{n} item rendered as the board shows it.", "{n} items rendered as the board shows them.") + (flow.flow ? "" : " " + tr("Connect pictures and notes to it with arrows to use them as references and brief."))}>
        <div className="grid grid-cols-4 gap-1">
          {RENDER_STYLES.map((s) => (
            <button key={s.id} title={s.prompt} onClick={() => setStyle(s.id)}
              className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 text-[10px] leading-tight ${style === s.id ? "border-rose-700 bg-rose-50" : "border-slate-200 hover:bg-slate-50"}`}>
              <span className="h-5 w-full rounded" style={{ background: s.swatch }} />
              <span className="text-center">{s.name}</span>
            </button>
          ))}
        </div>
        {magnific && <ModelPicker use="render" value={renderModel} onChange={setRenderModel} size={renderSize} onSize={setRenderSize} />}
        <textarea className="input min-h-16 py-1.5" placeholder={tr("Materials, setting, season, people… e.g. timber facade, birch trees, autumn")} aria-label={tr("Prompt")}
          value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={2000} />
        {!flow.wordsOnly && <div className="flex items-center gap-2 text-xs text-slate-500">
          <span>{tr("Follow the drawing")}</span>
          <div className="flex overflow-hidden rounded-md border border-slate-200">
            {FIDELITY.map((f) => (
              <button key={f.id} title={f.prompt} onClick={() => setFidelity(f.id)} className={`px-2 py-1 ${fidelity === f.id ? "bg-rose-700 text-white" : "hover:bg-slate-50"}`}>{f.name}</button>
            ))}
          </div>
        </div>}
        {flow.flow && (
          <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs" data-testid="render-flow">
            <p className="flex items-center gap-1.5 font-medium"><Workflow size={14} className="text-rose-700" />{" "}{tr("Connected to")}{" "}{flow.wordsOnly ? tr("the notes") : tr("the selection")}</p>
            {flow.pictures.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {flow.pictures.map((p, i) => (
                  <img key={p.id} src={p.src} alt="" title={i < REFS_MAX ? tr("Reference picture") : tr("Not used: only the first {n} references go in", { n: REFS_MAX })}
                    className={`h-10 w-10 rounded border border-slate-200 object-cover ${i < REFS_MAX ? "" : "opacity-30"}`} />
                ))}
              </div>
            )}
            {flow.notes.slice(flow.wordsOnly ? flow.subject.length : 0).map((n, i) => (
              <p key={i} className="flex gap-1 text-slate-600"><StickyNote size={12} className="mt-0.5 shrink-0 text-amber-500" /><span className="line-clamp-2">{n}</span></p>
            ))}
          </div>
        )}
        <div className="space-y-1">
          {references.map((r, i) => (
            <div key={i} className={`flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs ${flow.pictures.length + i < REFS_MAX ? "" : "opacity-40"}`}>
              <ImagePlus size={13} className="shrink-0 text-slate-400" /><span className="min-w-0 flex-1 truncate">{r.name}</span>
              <button className="btn-ghost p-0.5" title={tr("Remove this reference")} onClick={() => setReferences(references.filter((_, j) => j !== i))}><X size={12} /></button>
            </div>
          ))}
          {refCount < REFS_MAX && (
            <button className="btn-outline w-full" onClick={() => refInput.current?.click()} title={tr("Pictures whose materials, light and mood to match")}>
              <ImagePlus size={15} /> {refCount ? tr("Add another reference") : tr("Match reference pictures")}
            </button>
          )}
          {refCount > usesRefs && (
            <p className="text-[11px] text-slate-500">
              {trn(usesRefs, "{model} reads {n} reference picture at a time, so the references go in together as one sheet.", "{model} reads {n} reference pictures at a time, so the last ones go in together as one sheet.", { model: magnific ? modelFor("render", renderModel).name : tr("This model") })}
              {refCount > REFS_MAX ? " " + tr("Only the first {n} references go in.", { n: REFS_MAX }) : ""}
            </p>
          )}
        </div>
        <input ref={refInput} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden
          onChange={(e) => { setReferences([...references, ...Array.from(e.target.files ?? [])].slice(0, Math.max(0, REFS_MAX - flow.pictures.length))); e.target.value = ""; }} />
        {counter}
        <button className="btn-primary w-full" disabled={!can || !box} onClick={() => run("render")}>
          <Sparkles size={15} /> {busy === "render" ? tr("Rendering… (up to a minute)") : (count > 1 ? tr("Render {count} options", { count }) : tr("Render"))}
          {busy !== "render" && priceOf("render", count) && <span className="text-xs opacity-75">{priceOf("render", count)}</span>}
        </button>
      </Section>

      <Section title={tr("Variations")} divided hint={target ? (magnific ? tr("New takes on the selected picture: same building and view, different light and details, with {model}.", { model: modelFor("variation", renderModel).name }) : tr("New takes on the selected picture: same building and view, different light and details.")) : tr("Select a render to get more takes on it.")}>
        <button className="btn-outline w-full" disabled={!can || !target} onClick={() => run("variation")}>
          <Copy size={15} /> {busy === "variation" ? tr("Making variations…") : trn(count, "Make {n} variation", "Make {n} variations")}
          {busy !== "variation" && priceOf("variation", count) && <span className="text-xs text-slate-400">{priceOf("variation", count)}</span>}
        </button>
      </Section>

      <Section title={tr("Repaint part of a picture")} divided
        hint={target ? (marks.length ? trn(marks.length, "Repaints what the selected mark covers, keeping the rest.", "Repaints what the {n} selected marks cover, keeping the rest.")
          : tr("No marks selected, so the whole picture changes. To change one part, draw over it with the pen, a rectangle or an ellipse and select the marks with the picture."))
          : tr("Select a render or picture, plus pen strokes, rectangles or ellipses drawn over the part to change.")}>
        {magnific && <ModelPicker use="edit" value={editModel} onChange={setEditModel} size={editSize} onSize={setEditSize} />}
        <input className="input py-1.5" placeholder={tr("e.g. replace the cladding with brick, add a tree here")} aria-label={tr("What to change")} value={change}
          onChange={(e) => setChange(e.target.value)} maxLength={2000} onKeyDown={(e) => { if (e.key === "Enter" && can && target && change.trim()) run("edit"); }} />
        <button className="btn-outline w-full" disabled={!can || !target || !change.trim()} onClick={() => run("edit")}>
          <Brush size={15} /> {busy === "edit" ? tr("Repainting…") : marks.length ? tr("Repaint the marked part") : tr("Change the picture")}
          {busy !== "edit" && priceOf("edit", count) && <span className="text-xs text-slate-400">{priceOf("edit", count)}</span>}
        </button>
      </Section>

      {status?.provider === "magnific" && (
        <Section title={tr("Upscale")} divided hint={target ? tr("Twice the pixels for the selected picture, with sharper detail, for print or a closer look.") : tr("Select a render to upscale it.")}>
          <button className="btn-outline w-full" disabled={!can || !target} onClick={() => run("upscale")}>
            <Maximize2 size={15} /> {busy === "upscale" ? tr("Upscaling… (up to a minute)") : tr("Upscale 2×")}
          </button>
        </Section>
      )}

      {error && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700">{error}</p>}
      <p className="text-[11px] text-slate-400">
        {status?.provider === "fal"
          ? tr("Pictures of the selection go to fal.ai to be rendered, at most {RENDER_MAX_SIDE} px. About $0.04 a render or variation, $0.05–0.12 a repaint.", { RENDER_MAX_SIDE })
          : (status?.own ? tr("Pictures of the selection go to Magnific to be rendered, at most {px} px, using credits from your Magnific account.", { px: RENDER_MAX_SIDE }) : tr("Pictures of the selection go to Magnific to be rendered, at most {px} px, using credits from the studio's Magnific account.", { px: RENDER_MAX_SIDE }))}
        {status?.enabled && status.signedIn && status.left != null ? " " + tr("{left} of {perDay} pictures left today on the studio's account.", { left: status.left, perDay: status.perDay }) : ""}
      </p>
    </PluginPanel>
  );
}
