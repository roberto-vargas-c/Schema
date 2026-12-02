"use client";

import { useEffect, useRef, useState } from "react";
import { Brush, Copy, ImagePlus, Maximize2, Sparkles, X } from "lucide-react";
import { makeElement, newId, type BoardElement, type ImageElement } from "@/lib/board/types";
import { FIDELITY, RENDER_STYLES, nearestRatio, pixelsFor, renderCaption, RENDER_MAX_SIDE, type Fidelity } from "@/lib/board/render";
import { PluginPanel, Section, boxOf, type PluginContext } from "./shared";

type Kind = "render" | "variation" | "edit" | "upscale";
type Status = { enabled: boolean; provider: "magnific" | "fal" | null; signedIn: boolean; left: number; perDay: number };

const loadImage = (src: string) => new Promise<HTMLImageElement>((ok, fail) => {
  const img = new window.Image();
  img.onload = () => ok(img);
  img.onerror = () => fail(new Error("Couldn't read that picture."));
  img.src = src;
});
const toBlob = (c: HTMLCanvasElement, type: string) => new Promise<Blob>((ok, fail) =>
  c.toBlob((b) => (b ? ok(b) : fail(new Error("Couldn't read that picture."))), type, 0.92));
const canvas = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });

/** A reference picture, made smaller so it goes up quickly. */
async function shrink(file: File, side = 1024): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const k = Math.min(1, side / Math.max(img.width, img.height));
    const c = canvas(img.width * k, img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await toBlob(c, "image/jpeg");
  } finally { URL.revokeObjectURL(url); }
}

/** The picture on white: see-through parts of the board would otherwise turn black in a JPEG. */
async function onWhite(blob: Blob): Promise<Blob> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const c = canvas(img.width, img.height);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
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
  if (!any) throw new Error("The marks don't touch the picture. Draw over the part to change.");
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
  const [reference, setReference] = useState<File | null>(null);
  const [change, setChange] = useState("");
  const [busy, setBusy] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/boards/${ctx.boardId}/render${query}`).then((r) => r.json()).then((s: Status) => live && setStatus(s)).catch(() => {});
    return () => { live = false; };
  }, [ctx.boardId, query]);

  const sel = ctx.selected.filter((e) => e.type !== "connector");
  const images = sel.filter((e): e is ImageElement => e.type === "image" && !(e as ImageElement).animated);
  // what a repaint or a variation works on: a render if one is selected, else the biggest picture
  const target = [...images].sort((a, b) => Number(!!b.meta?.render) - Number(!!a.meta?.render) || b.width * b.height - a.width * a.height)[0];
  const marks = target ? sel.filter((e) => e.id !== target.id && !(target.groupId && e.groupId === target.groupId) && overlaps(e, boxOf([target])!)) : [];
  const box = boxOf(sel);

  const call = async (kind: Kind, form: FormData) => {
    const res = await fetch(`/api/boards/${ctx.boardId}/render${query}`, { method: "POST", body: form });
    const data = await res.json().catch(() => ({}));
    if (typeof data.left === "number") setStatus((s) => (s ? { ...s, left: data.left } : s));
    if (!res.ok) throw new Error(data.error ?? "Something went wrong");
    return data.images as string[];
  };

  /** Puts the new pictures in a row to the right of what they came from (after earlier ones from the same source), each with a caption. */
  const place = async (kind: Kind, uris: string[], from: { x: number; y: number; width: number; height: number }, of: string, text: string,
    look: string | undefined, source: BoardElement[], finish?: (uri: string) => Promise<Blob>) => {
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
    ctx.api.add(added);
    ctx.focus([...source, ...added]);
    ctx.toast(kind === "upscale" ? "Upscaled picture added." : `${uris.length} AI ${kind === "edit" ? "repaint" : kind === "variation" ? "variation" : "render"}${uris.length > 1 ? "s" : ""} added.`);
  };

  const run = async (kind: Kind) => {
    setBusy(kind); setError(null);
    try {
      const form = new FormData();
      form.set("action", kind === "variation" ? "vary" : kind);
      form.set("count", String(count));
      let from: { x: number; y: number; width: number; height: number }, of: string, text: string, look: string | undefined, source: BoardElement[];
      let finish: ((uri: string) => Promise<Blob>) | undefined;
      if (kind === "upscale") {
        if (!target) throw new Error("Select a render or a picture first.");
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
        if (!target) throw new Error("Select a render or a picture first.");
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
        if (!from) throw new Error("Select a sketch, model, plan or picture first.");
        const pic = await ctx.exportImage(from, pixelsFor(from.width, from.height), "image/png");
        if (!pic) throw new Error("Couldn't take a picture of the selection.");
        form.set("image", await onWhite(pic), "selection.jpg");
        if (kind === "render" && reference) form.set("reference", await shrink(reference), "reference.jpg");
        form.set("style", style);
        form.set("fidelity", kind === "variation" ? "exact" : fidelity);
        text = (kind === "variation" ? src?.meta?.render?.prompt ?? prompt : prompt).trim();
        of = src?.id ?? sel[0].id;
        look = src ? src.meta?.render?.style : style;
        source = src ? [src] : sel;
        if (src?.meta?.render?.style) form.set("style", src.meta.render.style);
      }
      form.set("prompt", text);
      form.set("aspect", nearestRatio(from.width, from.height));
      await place(kind, await call(kind, form), from, of, text, look, source, finish);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally { setBusy(null); }
  };

  const off = status && !status.enabled;
  const can = !!status?.enabled && status.signedIn && !busy;
  const counter = (
    <div className="flex items-center gap-2 text-xs text-slate-500">
      <span>Pictures</span>
      <div className="flex overflow-hidden rounded-md border border-slate-200">
        {[1, 2, 3, 4].map((n) => (
          <button key={n} onClick={() => setCount(n)} className={`px-2.5 py-1 ${count === n ? "bg-rose-700 text-white" : "hover:bg-slate-50"}`}>{n}</button>
        ))}
      </div>
    </div>
  );

  return (
    <PluginPanel icon={Sparkles} title="AI render" onClose={onClose}>
      {off && (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
          AI renders aren&apos;t set up on this server yet. An admin needs to add a Magnific API key as <code>MAGNIFIC_API_KEY</code>.
        </p>
      )}
      {status && status.enabled && !status.signedIn && <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">Sign in with edit access to render.</p>}

      <Section title="Render the selection"
        hint={box ? `${sel.length} item${sel.length > 1 ? "s" : ""} selected. They're rendered as the board shows them.` : "Select a sketch, massing model, plan view or photo."}>
        <div className="grid grid-cols-4 gap-1">
          {RENDER_STYLES.map((s) => (
            <button key={s.id} title={s.prompt} onClick={() => setStyle(s.id)}
              className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 text-[10px] leading-tight ${style === s.id ? "border-rose-700 bg-rose-50" : "border-slate-200 hover:bg-slate-50"}`}>
              <span className="h-5 w-full rounded" style={{ background: s.swatch }} />
              <span className="text-center">{s.name}</span>
            </button>
          ))}
        </div>
        <textarea className="input min-h-16 py-1.5" placeholder="Materials, setting, season, people… e.g. timber facade, birch trees, autumn" aria-label="Prompt"
          value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={2000} />
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span>Follow the drawing</span>
          <div className="flex overflow-hidden rounded-md border border-slate-200">
            {FIDELITY.map((f) => (
              <button key={f.id} title={f.prompt} onClick={() => setFidelity(f.id)} className={`px-2 py-1 ${fidelity === f.id ? "bg-rose-700 text-white" : "hover:bg-slate-50"}`}>{f.name}</button>
            ))}
          </div>
        </div>
        <div className="flex gap-1">
          <button className={`btn-outline min-w-0 flex-1 ${reference ? "border-rose-400" : ""}`} onClick={() => refInput.current?.click()} title="A picture whose materials, light and mood to match">
            <ImagePlus size={15} /> <span className="truncate">{reference ? reference.name : "Match a reference look"}</span>
          </button>
          {reference && <button className="btn-ghost p-1" title="No reference" onClick={() => setReference(null)}><X size={14} /></button>}
        </div>
        <input ref={refInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { setReference(e.target.files?.[0] ?? null); e.target.value = ""; }} />
        {counter}
        <button className="btn-primary w-full" disabled={!can || !box} onClick={() => run("render")}>
          <Sparkles size={15} /> {busy === "render" ? "Rendering… (up to a minute)" : `Render ${count > 1 ? `${count} options` : ""}`}
        </button>
      </Section>

      <Section title="Variations" divided hint={target ? "New takes on the selected picture: same building and view, different light and details." : "Select a render to get more takes on it."}>
        <button className="btn-outline w-full" disabled={!can || !target} onClick={() => run("variation")}>
          <Copy size={15} /> {busy === "variation" ? "Making variations…" : `Make ${count} variation${count > 1 ? "s" : ""}`}
        </button>
      </Section>

      <Section title="Repaint part of a picture" divided
        hint={target ? (marks.length ? `Repaints what the ${marks.length} selected mark${marks.length > 1 ? "s" : ""} cover${marks.length > 1 ? "" : "s"}, keeping the rest.`
          : "No marks selected, so the whole picture changes. To change one part, draw over it with the pen, a rectangle or an ellipse and select the marks with the picture.")
          : "Select a render or picture, plus pen strokes, rectangles or ellipses drawn over the part to change."}>
        <input className="input py-1.5" placeholder="e.g. replace the cladding with brick, add a tree here" aria-label="What to change" value={change}
          onChange={(e) => setChange(e.target.value)} maxLength={2000} onKeyDown={(e) => { if (e.key === "Enter" && can && target && change.trim()) run("edit"); }} />
        <button className="btn-outline w-full" disabled={!can || !target || !change.trim()} onClick={() => run("edit")}>
          <Brush size={15} /> {busy === "edit" ? "Repainting…" : marks.length ? "Repaint the marked part" : "Change the picture"}
        </button>
      </Section>

      {status?.provider === "magnific" && (
        <Section title="Upscale" divided hint={target ? "Twice the pixels for the selected picture, with sharper detail, for print or a closer look." : "Select a render to upscale it."}>
          <button className="btn-outline w-full" disabled={!can || !target} onClick={() => run("upscale")}>
            <Maximize2 size={15} /> {busy === "upscale" ? "Upscaling… (up to a minute)" : "Upscale 2×"}
          </button>
        </Section>
      )}

      {error && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700">{error}</p>}
      <p className="text-[11px] text-slate-400">
        {status?.provider === "fal"
          ? `Pictures of the selection go to fal.ai to be rendered, at most ${RENDER_MAX_SIDE} px. About $0.04 a render or variation, $0.05–0.12 a repaint.`
          : `Pictures of the selection go to Magnific to be rendered, at most ${RENDER_MAX_SIDE} px. Each picture uses credits from the studio's Magnific account.`}
        {status?.enabled && status.signedIn ? ` ${status.left} of ${status.perDay} left today.` : ""}
      </p>
    </PluginPanel>
  );
}
