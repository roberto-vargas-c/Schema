"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Armchair, ImageIcon, Layers, Loader2, Plus, RefreshCw, Sparkles } from "lucide-react";
import {
  LOOK_MAX_SIDE, averageHex, bestTile, cropAround, cutoutItems, flowGroups, materialSwatch, nextMaterialCode, sourcePicture,
  type Found, type FoundMaterial, type FoundObject,
} from "@/lib/board/extract";
import { newId, type BoardElement, type ImageElement, type Material } from "@/lib/board/types";
import { loadImage } from "../imageCache";
import { cutOut, type Cutout } from "../cutout";
import { PanelNote, Section, type PluginContext } from "./shared";
import { currentLocale, tr, trn } from "@/lib/i18n";

// Materials and objects found in a picture (the Materials and Objects tabs of the Color swatches plug-in). One AI request
// names both and boxes them roughly; this file then crops a texture tile for each material and cuts each object out, here in
// the browser. Nothing is uploaded until an item is placed on the board, and then it goes up like any other picture.

/** Longest side, in pixels, of the copy of the picture that tiles and cutouts are taken from. */
const WORK_SIDE = 2400;
/** Longest side of the small copy a material's tile is searched in. */
const SEARCH_SIDE = 320;
/** Side of a material's tile as it goes on the board. */
const TILE_SIDE = 512;

type MaterialFind = FoundMaterial & {
  /** The tile, in pixels of the working copy. */
  tile: { x: number; y: number; side: number };
  color: string; thumb: string;
  /** Where the tile was uploaded, once it has been placed. */
  url?: string;
};
type ObjectFind = FoundObject & {
  /** The plain crop, shown until the cutout is ready. */
  thumb: string;
  state: "waiting" | "cutting" | "done";
  cut?: Cutout; cutThumb?: string; url?: string;
};
type Finds = {
  state: "looking" | "done" | "failed";
  error?: string;
  picture?: HTMLCanvasElement;
  materials: MaterialFind[];
  objects: ObjectFind[];
  /** Objects are cut out once the Objects tab is first opened. */
  cutting?: boolean;
};

// What was found, kept for the page by picture, so closing the panel or looking at another picture doesn't spend a second
// request on the same one.
const store = new Map<string, Finds>();
const listeners = new Set<() => void>();
let version = 0;
const changed = () => { version++; for (const l of listeners) l(); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const keyOf = (boardId: string, el: ImageElement) => `${boardId}|${el.src}|${JSON.stringify(el.crop ?? null)}`;

const canvasOf = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const blobOf = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("no picture"))), type, q));
function shrunk(src: HTMLCanvasElement, side: number, sx = 0, sy = 0, sw = src.width, sh = src.height) {
  const k = Math.min(1, side / Math.max(sw, sh));
  const c = canvasOf(sw * k, sh * k);
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}

/** The picture (its crop only) on a canvas, at most WORK_SIDE: from its file; from the board as drawn when the file can't be read back. */
async function pictureCanvas(el: ImageElement, ctx: PluginContext): Promise<HTMLCanvasElement | null> {
  const img = await loadImage(el.src);
  if (img?.naturalWidth) {
    const cr = el.crop ?? { x: 0, y: 0, width: 1, height: 1 };
    const W = img.naturalWidth, H = img.naturalHeight;
    const sw = cr.width * W, sh = cr.height * H, k = Math.min(1, WORK_SIDE / Math.max(sw, sh));
    const c = canvasOf(sw * k, sh * k);
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.imageSmoothingQuality = "high";
    g.drawImage(img, cr.x * W, cr.y * H, sw, sh, 0, 0, c.width, c.height);
    try { g.getImageData(0, 0, 1, 1); return c; } catch { /* from a site that doesn't allow reading it */ }
  }
  const blob = await ctx.exportImage({ x: el.x, y: el.y, width: el.width, height: el.height }, Math.min(4, WORK_SIDE / Math.max(el.width, el.height)), "image/png");
  if (!blob) return null;
  const bmp = await createImageBitmap(blob);
  try {
    const c = canvasOf(bmp.width, bmp.height);
    c.getContext("2d", { willReadFrequently: true })!.drawImage(bmp, 0, 0);
    return c;
  } finally { bmp.close(); }
}

/** Sends the picture to be looked at and works out the tiles; the answer lands in the store. */
async function look(key: string, el: ImageElement, ctx: PluginContext, share: string) {
  store.set(key, { state: "looking", materials: [], objects: [] });
  changed();
  const fail = (error: string) => { store.set(key, { state: "failed", error, materials: [], objects: [] }); changed(); };
  try {
    const picture = await pictureCanvas(el, ctx);
    if (!picture) return fail(tr("Couldn't read that picture."));
    const form = new FormData();
    form.set("image", await blobOf(shrunk(picture, LOOK_MAX_SIDE), "image/jpeg", 0.85), "picture.jpg");
    form.set("lang", currentLocale());
    const res = await fetch(`/api/boards/${ctx.boardId}/extract${share}`, { method: "POST", body: form });
    const data = (await res.json().catch(() => ({}))) as Partial<Found> & { error?: string };
    if (!res.ok) return fail((data.error && tr(data.error)) ?? tr("Something went wrong"));
    const W = picture.width, H = picture.height;
    const small = shrunk(picture, SEARCH_SIDE);
    const px = small.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, small.width, small.height).data;
    const up = W / small.width;
    const materials = (data.materials ?? []).map((m): MaterialFind => {
      const t = bestTile(px, small.width, small.height, m.box);
      const tile = { x: Math.round(t.x * up), y: Math.round(t.y * up), side: Math.max(1, Math.min(Math.round(t.side * up), W - Math.round(t.x * up), H - Math.round(t.y * up))) };
      const thumb = shrunk(picture, 160, tile.x, tile.y, tile.side, tile.side);
      const data = thumb.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, thumb.width, thumb.height).data;
      return { ...m, tile, color: averageHex(data), thumb: thumb.toDataURL("image/jpeg", 0.85) };
    });
    const objects = (data.objects ?? []).map((o): ObjectFind => {
      const r = cropAround(o.box, W, H, 0);
      return { ...o, state: "waiting", thumb: shrunk(picture, 200, r.x, r.y, r.width, r.height).toDataURL("image/jpeg", 0.8) };
    });
    store.set(key, { state: "done", picture, materials, objects });
    changed();
  } catch (e) {
    console.error("[extract]", e);
    fail(tr("Something went wrong"));
  }
}

/** Cuts the objects out one after the other; each shows as soon as it is ready. */
async function cutAll(key: string) {
  const f = store.get(key);
  if (!f?.picture || f.cutting) return;
  f.cutting = true;
  for (const o of f.objects) {
    if (store.get(key) !== f) return; // looked at again meanwhile
    if (o.state !== "waiting") continue;
    o.state = "cutting";
    changed();
    o.cut = await cutOut(f.picture, o);
    o.cutThumb = URL.createObjectURL(o.cut.blob);
    o.state = "done";
    changed();
  }
}

/** The lowest point of a picture and of everything on the board that was taken from it (its palette, samples, their captions). */
function bottomOf(image: ImageElement, elements: BoardElement[]) {
  const linked = elements.filter((e) => sourcePicture(e, elements)?.id === image.id);
  const groups = new Set(linked.map((e) => e.groupId).filter(Boolean));
  const all = elements.filter((e) => e.id === image.id || linked.includes(e) || (e.groupId && groups.has(e.groupId)));
  return Math.max(...all.filter((e) => e.x < image.x + image.width && e.x + e.width > image.x).map((e) => e.y + e.height));
}

/**
 * The Materials and Objects tabs. `image` is the one selected picture, if any. Both tabs share one "look at the picture"
 * request; what it found stays for the page.
 */
export function PictureFinds({ ctx, image, tab, status }: {
  ctx: PluginContext; image: ImageElement | null; tab: "materials" | "objects";
  /** Whether the server has AI and this person may use it; null while that is being asked. */
  status: { enabled: boolean; allowed: boolean } | null;
}) {
  useSyncExternalStore(subscribe, () => version, () => 0);
  const share = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("share");
  const q = share ? `?share=${encodeURIComponent(share)}` : "";
  const key = image ? keyOf(ctx.boardId, image) : "";
  const f = key ? store.get(key) : undefined;
  // Objects are cut out when their tab is first looked at, so someone after materials only never downloads the model.
  useEffect(() => { if (tab === "objects" && f?.state === "done") void cutAll(key); }, [tab, key, f?.state]);

  const title = tab === "materials" ? tr("Materials in the picture") : tr("Furniture and objects in the picture");
  if (!image) {
    return (
      <Section title={title} hint={tab === "materials"
        ? tr("Select a picture on the board to pull its materials out as texture swatches.")
        : tr("Select a picture on the board to cut its furniture and objects out.")}>
        <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 p-3 text-xs text-slate-500">
          <ImageIcon size={16} className="shrink-0 text-slate-400" />{" "}{tr("Interior photos and renders work best.")}
        </div>
      </Section>
    );
  }
  if (status && !status.enabled) {
    return <Section title={title} hint={tr("AI isn't set up on this server yet. An admin needs to add an Anthropic API key ({key}).", { key: "ANTHROPIC_API_KEY" })} />;
  }
  if (status && !status.allowed) return <Section title={title} hint={tr("Sign in with edit access to use AI on this board.")} />;

  const run = () => void look(key, image, ctx, q);
  if (!f || f.state !== "done") {
    return (<>
      <Section title={title} hint={tab === "materials"
        ? tr("The AI names the materials it sees; each becomes a swatch with a tile of its texture cropped from the picture.")
        : tr("The AI finds the furniture, lamps, plants and objects; each is cut out with a see-through background, ready to place.")}>
        <button className="btn-primary w-full" disabled={!status || f?.state === "looking"} onClick={run}>
          {f?.state === "looking" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}{" "}
          {f?.state === "looking" ? tr("Looking at the picture…") : tr("Find materials and objects")}
        </button>
        {f?.state === "failed" && <p className="text-xs text-rose-700" role="alert">{f.error}</p>}
      </Section>
      <PanelNote label={tr("What is sent")}>{tr("The picture is sent to the AI service to be looked at, at most {px} px, and isn't kept. It counts as one AI request. Objects are cut out in your browser, which downloads a 29 MB model the first time.", { px: LOOK_MAX_SIDE })}</PanelNote>
    </>);
  }

  const picture = f.picture!;
  /** A material's tile uploaded (once) and its swatch items. */
  const swatchOf = async (m: MaterialFind, code: string, side: number) => {
    if (!m.url) {
      const c = shrunk(picture, TILE_SIDE, m.tile.x, m.tile.y, m.tile.side, m.tile.side);
      m.url = await ctx.upload(await blobOf(c, "image/jpeg", 0.9), `${m.name}.jpg`);
    }
    const mat: Material = { code, name: m.name, ...(m.finish ? { finish: m.finish } : {}), color: m.color };
    return materialSwatch(mat, m.url, side, { of: image.id, groupId: newId() });
  };
  const others = ctx.elements.filter((e) => e.meta?.material);
  const placeMaterial = async (m: MaterialFind) => {
    try {
      const items = await swatchOf(m, nextMaterialCode(ctx.elements), others[0]?.width ?? 220);
      ctx.place(items, { keepSize: others.length > 0, onPlaced: () => ctx.toast(tr("{name} added as a material swatch.", { name: m.name })) });
    } catch (e) { ctx.toast(e instanceof Error ? e.message : tr("Couldn't add the swatch")); }
  };
  const addMaterials = async () => {
    const n = f.materials.length;
    if (!n) return;
    try {
      // as wide as the picture together, unless the board already has swatches of a size
      const side = others[0]?.width ?? Math.max(40, image.width / (n + (n - 1) * 0.12));
      const codes: string[] = [];
      const groups: BoardElement[][] = [];
      for (const m of f.materials) {
        const code = nextMaterialCode(ctx.elements, codes);
        codes.push(code);
        groups.push(await swatchOf(m, code, side));
      }
      const els = flowGroups(groups, image.x, bottomOf(image, ctx.elements) + side * 0.2, Math.max(image.width, side) + 1, side * 0.12);
      ctx.api.add(els);
      ctx.select(els.map((e) => e.id));
      ctx.reveal([image, ...els]);
      ctx.toast(trn(n, "Added {n} material swatch under the picture.", "Added {n} material swatches under the picture."));
    } catch (e) { ctx.toast(e instanceof Error ? e.message : tr("Couldn't add the swatch")); }
  };

  /** Board units per pixel of the working copy, so cutouts go on the board at the size they have in the picture. */
  const unit = image.width / picture.width;
  const cutoutOf = async (o: ObjectFind) => {
    const cut = o.cut!;
    o.url ??= await ctx.upload(cut.blob, `${o.name}.${cut.clean ? "png" : "jpg"}`);
    return cutoutItems(o.name, o.url, cut.width * unit, cut.height * unit, { of: image.id, groupId: newId(), fontSize: image.width * 0.022 });
  };
  const placeObject = async (o: ObjectFind) => {
    if (!o.cut) return;
    try {
      ctx.place(await cutoutOf(o), { keepSize: true, onPlaced: () => ctx.toast(tr("{name} added.", { name: o.name })) });
    } catch (e) { ctx.toast(e instanceof Error ? e.message : tr("Upload failed")); }
  };
  const ready = f.objects.filter((o) => o.state === "done");
  const addObjects = async () => {
    if (!ready.length) return;
    try {
      const groups: BoardElement[][] = [];
      for (const o of ready) groups.push(await cutoutOf(o));
      const gap = image.width * 0.05;
      const els = flowGroups(groups, image.x + image.width + gap, image.y, Math.max(image.width, ...groups.map((g) => g[0].width)) + 1, gap);
      ctx.api.add(els);
      ctx.select(els.map((e) => e.id));
      ctx.reveal([image, ...els]);
      ctx.toast(trn(ready.length, "Added {n} cutout next to the picture.", "Added {n} cutouts next to the picture."));
    } catch (e) { ctx.toast(e instanceof Error ? e.message : tr("Upload failed")); }
  };

  const again = (
    <button className="btn-ghost w-full text-xs text-slate-500" onClick={run} title={tr("Asks the AI again; counts as one more AI request")}>
      <RefreshCw size={13} />{" "}{tr("Look again")}
    </button>
  );

  if (tab === "materials") {
    return (
      <Section title={title} hint={f.materials.length
        ? tr("Tap a material to place it as a swatch. Swatches join the material board: they get a code and show in the finishes schedule.")
        : tr("No materials found in this picture.")}>
        {f.materials.length > 0 && (<>
          <div className="grid grid-cols-2 gap-2" role="list" aria-label={title}>
            {f.materials.map((m, i) => (
              <button key={i} role="listitem" className="group min-w-0 text-left" title={tr("Place {name} on the board", { name: m.name })} onClick={() => placeMaterial(m)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.thumb} alt="" className="aspect-square w-full rounded-md border border-slate-200 object-cover ring-offset-1 group-hover:ring-2 group-hover:ring-slate-300" style={{ backgroundColor: m.color }} />
                <span className="mt-1 block truncate text-xs font-medium text-slate-700">{m.name}</span>
                <span className="block truncate text-[11px] leading-tight text-slate-500">{m.finish || " "}</span>
              </button>
            ))}
          </div>
          <button className="btn-primary w-full" onClick={addMaterials}><Layers size={15} />{" "}{tr("Add all under the picture")}</button>
        </>)}
        {again}
      </Section>
    );
  }
  const cuttingNow = f.objects.findIndex((o) => o.state === "cutting");
  return (
    <Section title={title} hint={f.objects.length
      ? tr("Tap an object to place it. Cutouts keep the size they have in the picture and remember where they came from.")
      : tr("No furniture or objects found in this picture.")}>
      {f.objects.length > 0 && (<>
        <div className="grid grid-cols-2 gap-2" role="list" aria-label={title}>
          {f.objects.map((o, i) => (
            <button key={i} role="listitem" className="group min-w-0 text-left disabled:cursor-progress" disabled={o.state !== "done"}
              title={o.state === "done" ? tr("Place {name} on the board", { name: o.name }) : tr("Cutting out…")} onClick={() => placeObject(o)}>
              <span className={`checker relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-md border border-slate-200 ring-offset-1 ${o.state === "done" ? "group-hover:ring-2 group-hover:ring-slate-300" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={o.cutThumb ?? o.thumb} alt="" className={`max-h-full max-w-full object-contain ${o.state === "done" ? "p-1" : "h-full w-full object-cover opacity-40"}`} />
                {o.state === "cutting" && <Loader2 size={18} className="absolute animate-spin text-slate-700" />}
              </span>
              <span className="mt-1 block truncate text-xs font-medium text-slate-700">{o.name}</span>
              <span className="block truncate text-[11px] leading-tight text-slate-500">
                {o.state === "cutting" ? tr("Cutting out…") : o.state === "waiting" ? tr("Waiting") : o.cut?.clean ? " " : tr("Not cut out: the plain crop")}
              </span>
            </button>
          ))}
        </div>
        {cuttingNow >= 0 && <p className="text-[11px] text-slate-500" role="status">{tr("Cutting out {i} of {n} in your browser…", { i: cuttingNow + 1, n: f.objects.length })}</p>}
        <button className="btn-primary w-full" disabled={!ready.length} onClick={addObjects}>
          {ready.length < f.objects.length ? <Plus size={15} /> : <Armchair size={15} />}{" "}{tr("Add all next to the picture")}
        </button>
      </>)}
      {again}
    </Section>
  );
}
