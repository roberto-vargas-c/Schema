"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Armchair, ChevronRight, Globe, ImageIcon, Layers, Library, Loader2, Plus, RefreshCw, Sparkles, type LucideIcon } from "lucide-react";
import {
  LOOK_MAX_SIDE, averageHex, bestTile, centerSquare, cropAround, cutoutColumns, cutoutItems, flowGroups, mapLimited, materialSwatch, nextMaterialCode, sourcePicture, wholeFrame,
  type Found, type FoundMaterial, type FoundObject, type StockPicture,
} from "@/lib/board/extract";
import { MATERIAL_LIBRARY, type LibraryMaterial } from "@/lib/board/materialLibrary";
import { newId, textureThumbUrl, textureUrl, type BoardElement, type ImageElement, type Material } from "@/lib/board/types";
import { loadImage } from "../imageCache";
import { cutLanes, cutOut, type Cutout } from "../cutout";
import { PanelNote, Section, type PluginContext } from "./shared";
import { currentLocale, tr, trn } from "@/lib/i18n";

// Materials and objects found in a picture (the Materials and Objects tabs of the Color swatches plug-in). One AI request
// names both and boxes them roughly. Each can then be shown and placed from one of three sources, switched per item or for the
// whole tab: the closest material of the bundled library (its clean texture), a photo from the stock library (Freepik's,
// through Magnific), or the board's picture itself (a tile cropped from it, an object cut out of it here in the browser).
// Nothing is uploaded until an item is placed on the board, and then it goes up like any other picture.

/** Longest side, in pixels, of the copy of the picture that tiles and cutouts are taken from. */
const WORK_SIDE = 2400;
/** Longest side of the small copy a material's tile is searched in. */
const SEARCH_SIDE = 320;
/** Side of a material's tile as it goes on the board. */
const TILE_SIDE = 512;

/** How many items "Add all" prepares (downloads, cuts out, uploads) at the same time. */
const ADD_AT_ONCE = 4;

/** Where an item's picture comes from: the bundled material library, the stock library, or the board's picture itself. */
type Source = "library" | "web" | "picture";
/** An item's stock pictures: asked for when it is first switched to them; `at` is the one shown. */
type Web = { state: "idle" | "loading" | "done" | "failed"; pictures: StockPicture[]; at: number; error?: string };
type MaterialFind = FoundMaterial & {
  /** The tile, in pixels of the working copy. */
  tile: { x: number; y: number; side: number };
  color: string; thumb: string;
  /** The closest material of the bundled library, in the page's language. */
  lib?: LibraryMaterial;
  source: Source; web: Web; busy?: boolean;
  /** What has been uploaded already, by source (and stock picture), so placing twice uploads once. */
  made: Record<string, { url: string; color: string }>;
};
type ObjectFind = FoundObject & {
  /** The plain crop, shown until the cutout is ready. */
  thumb: string;
  state: "waiting" | "cutting" | "done";
  cut?: Cutout; cutThumb?: string;
  source: "web" | "picture"; web: Web; busy?: boolean;
  made: Record<string, { url: string; width: number; height: number }>;
};
type Finds = {
  state: "looking" | "done" | "failed";
  error?: string;
  picture?: HTMLCanvasElement;
  materials: MaterialFind[];
  objects: ObjectFind[];
  /** True while objects are being cut out. */
  cutting?: boolean;
  /** While "Add all" is at work on a tab: how many of its items are ready to go on the board. */
  adding?: { tab: "materials" | "objects"; done: number; total: number };
};

// What was found, kept for the page by picture, so closing the panel or looking at another picture doesn't spend a second
// request on the same one.
const store = new Map<string, Finds>();
const listeners = new Set<() => void>();
let version = 0;
const changed = () => { version++; for (const l of listeners) l(); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const newWeb = (): Web => ({ state: "idle", pictures: [], at: 0 });
/** The material library with names and finishes in the page's language (made once: the language is fixed for the page). */
let localLibrary: LibraryMaterial[] | null = null;
const libraryOf = () => (localLibrary ??= MATERIAL_LIBRARY.map((x) => ({ ...x, name: tr(x.name), finish: x.finish && tr(x.finish) })));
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
async function look(key: string, el: ImageElement, ctx: PluginContext, share: string, stock: boolean) {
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
      const lib = libraryOf().find((x) => x.texture === m.library);
      // the library's own texture is the cleanest picture of a material, so it is shown first when one is close
      return { ...m, tile, color: averageHex(data), thumb: thumb.toDataURL("image/jpeg", 0.85), lib, source: lib ? "library" : "picture", web: newWeb(), made: {} };
    });
    const objects = (data.objects ?? []).map((o): ObjectFind => {
      const r = cropAround(o.box, W, H, 0);
      return { ...o, state: "waiting", thumb: shrunk(picture, 200, r.x, r.y, r.width, r.height).toDataURL("image/jpeg", 0.8), source: stock ? "web" : "picture", web: newWeb(), made: {} };
    });
    store.set(key, { state: "done", picture, materials, objects });
    changed();
  } catch (e) {
    console.error("[extract]", e);
    fail(tr("Something went wrong"));
  }
}

/** Cuts out, a few at a time (see cutLanes), the objects that show their own picture; each shows as soon as it is ready. */
async function cutAll(key: string) {
  const f = store.get(key);
  if (!f?.picture || f.cutting) return;
  const picture = f.picture;
  f.cutting = true;
  const lane = async () => {
    for (;;) {
      if (store.get(key) !== f) return; // looked at again meanwhile
      const o = f.objects.find((x) => x.source === "picture" && x.state === "waiting");
      if (!o) return;
      o.state = "cutting";
      changed();
      o.cut = await cutOut(picture, o);
      o.cutThumb = URL.createObjectURL(o.cut.blob);
      o.state = "done";
      changed();
    }
  };
  try { await Promise.all(Array.from({ length: cutLanes() }, lane)); } finally { f.cutting = false; }
}

/** Asks the stock library for an item's pictures, once. */
async function loadWeb(item: { web: Web; search: string }, boardId: string, share: string) {
  if (item.web.state !== "idle") return;
  item.web.state = "loading";
  changed();
  try {
    const res = await fetch(`/api/boards/${boardId}/extract/stock${share}${share ? "&" : "?"}q=${encodeURIComponent(item.search)}`);
    const data = (await res.json().catch(() => ({}))) as { pictures?: StockPicture[]; error?: string; tried?: unknown };
    if (!res.ok) throw new Error((data.error && tr(data.error)) ?? tr("Something went wrong"));
    if (!data.pictures?.length) console.warn("[stock] nothing found for", item.search, JSON.stringify(data.tried ?? null));
    item.web = { state: "done", pictures: data.pictures ?? [], at: 0 };
  } catch (e) {
    item.web = { state: "failed", pictures: [], at: 0, error: e instanceof Error ? e.message : tr("Something went wrong") };
  }
  changed();
}

/** A stock picture downloaded through the server (which goes through Magnific), on a canvas. */
async function stockCanvas(pic: StockPicture, boardId: string, share: string): Promise<HTMLCanvasElement> {
  const res = await fetch(`/api/boards/${boardId}/extract/stock${share}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: pic.id }) });
  const data = (await res.json().catch(() => ({}))) as { image?: string; error?: string };
  if (!res.ok || !data.image) throw new Error((data.error && tr(data.error)) ?? tr("Something went wrong"));
  const img = new window.Image();
  img.src = data.image;
  await img.decode();
  const c = canvasOf(img.naturalWidth, img.naturalHeight);
  c.getContext("2d", { willReadFrequently: true })!.drawImage(img, 0, 0);
  return c;
}

/** The lowest point of a picture and of everything on the board that was taken from it (its palette, samples, their captions). */
function bottomOf(image: ImageElement, elements: BoardElement[]) {
  const linked = elements.filter((e) => sourcePicture(e, elements)?.id === image.id);
  const groups = new Set(linked.map((e) => e.groupId).filter(Boolean));
  const all = elements.filter((e) => e.id === image.id || linked.includes(e) || (e.groupId && groups.has(e.groupId)));
  return Math.max(...all.filter((e) => e.x < image.x + image.width && e.x + e.width > image.x).map((e) => e.y + e.height));
}

const SOURCES: { id: Source; icon: LucideIcon; name: () => string; hint: () => string }[] = [
  { id: "library", icon: Library, name: () => tr("Library"), hint: () => tr("The closest material in the library") },
  { id: "web", icon: Globe, name: () => tr("Stock"), hint: () => tr("A stock photo of it") },
  { id: "picture", icon: ImageIcon, name: () => tr("Picture"), hint: () => tr("Taken from the picture itself") },
];

/** The little row under an item that says where its picture comes from, and steps through the stock pictures. */
function SourcePicker({ value, options, web, onChange, onNext }: {
  value: Source; options: Source[]; web: Web; onChange: (s: Source) => void; onNext: () => void;
}) {
  return (
    <span className="mt-1 flex items-center gap-0.5" role="group" aria-label={tr("Where its picture comes from")}>
      {SOURCES.filter((s) => options.includes(s.id)).map((s) => (
        <button key={s.id} aria-pressed={value === s.id} title={s.hint()} aria-label={s.hint()} onClick={() => onChange(s.id)}
          className={`flex h-6 w-6 items-center justify-center rounded ${value === s.id ? "bg-slate-200 text-slate-800" : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"}`}>
          <s.icon size={13} />
        </button>
      ))}
      {value === "web" && web.pictures.length > 1 && (
        <button className="ml-auto flex h-6 items-center gap-0.5 rounded px-1 text-[11px] tabular-nums text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          title={tr("Show another stock picture")} aria-label={tr("Show another stock picture")} onClick={onNext}>
          {web.at + 1}/{web.pictures.length}<ChevronRight size={13} />
        </button>
      )}
    </span>
  );
}

/** What a card shows in place of a stock picture that isn't there (yet). */
function WebState({ web }: { web: Web }) {
  if (web.state === "done" && web.pictures.length) return null;
  return (
    <span className="absolute inset-0 flex items-center justify-center p-2 text-center text-[11px] leading-tight text-slate-500">
      {web.state === "failed" ? web.error : web.state === "done" ? tr("No stock picture found") : <Loader2 size={18} className="animate-spin text-slate-400" />}
    </span>
  );
}

/**
 * The Materials and Objects tabs. `image` is the one selected picture, if any. Both tabs share one "look at the picture"
 * request; what it found stays for the page.
 */
export function PictureFinds({ ctx, image, tab, status }: {
  ctx: PluginContext; image: ImageElement | null; tab: "materials" | "objects";
  /** Whether the server has AI, this person may use it, and stock pictures are on offer; null while that is being asked. */
  status: { enabled: boolean; allowed: boolean; stock: boolean } | null;
}) {
  const v = useSyncExternalStore(subscribe, () => version, () => 0);
  const share = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("share");
  const q = share ? `?share=${encodeURIComponent(share)}` : "";
  const key = image ? keyOf(ctx.boardId, image) : "";
  const f = key ? store.get(key) : undefined;
  // What the open tab shows is fetched when it is first shown: stock pictures for the items set to them, and cutouts for the
  // objects set to the picture (so someone who never asks for those never downloads the cut-out model).
  useEffect(() => {
    if (f?.state !== "done") return;
    for (const x of tab === "materials" ? f.materials : f.objects) if (x.source === "web") void loadWeb(x, ctx.boardId, q);
    if (tab === "objects") void cutAll(key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, key, f?.state, v]);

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

  const stock = !!status?.stock;
  const run = () => void look(key, image, ctx, q, stock);
  if (!f || f.state !== "done") {
    return (<>
      <Section title={title} hint={tab === "materials"
        ? tr("The AI names the materials it sees. Each becomes a swatch showing its match in the material library, a stock photo, or a tile cropped from the picture.")
        : tr("The AI finds the furniture, lamps, plants and objects. Each is placed as a cutout: from a stock photo of a similar piece, or cut out of the picture itself.")}>
        <button className="btn-primary w-full" disabled={!status || f?.state === "looking"} onClick={run}>
          {f?.state === "looking" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}{" "}
          {f?.state === "looking" ? tr("Looking at the picture…") : tr("Find materials and objects")}
        </button>
        {f?.state === "failed" && <p className="text-xs text-rose-700" role="alert">{f.error}</p>}
      </Section>
      <PanelNote label={tr("What is sent")}>{tr("The picture is sent to the AI service to be looked at, at most {px} px, and isn't kept. It counts as one AI request. Stock photos come from Freepik through Magnific; placing one counts as a download on the Magnific account. Cutting an object out happens in your browser, which downloads a 29 MB model the first time.", { px: LOOK_MAX_SIDE })}</PanelNote>
    </>);
  }

  const picture = f.picture!;
  const others = ctx.elements.filter((e) => e.meta?.material);
  const oops = (e: unknown, fallback: string) => ctx.toast(e instanceof Error ? e.message : fallback);
  const working = async <T extends { busy?: boolean }>(x: T, job: () => Promise<void>) => {
    x.busy = true; changed();
    try { await job(); } finally { x.busy = false; changed(); }
  };
  const next = (x: { web: Web }) => { x.web.at = (x.web.at + 1) % x.web.pictures.length; changed(); };
  const setSource = (x: { source: Source }, s: Source) => { x.source = s; changed(); };

  // ── Materials ──
  const sourcesOf = (m: MaterialFind): Source[] => [...(m.lib ? ["library" as const] : []), ...(stock ? ["web" as const] : []), "picture"];
  /** A material's swatch items from the source it is set to; what isn't bundled is uploaded (once). */
  const swatchOf = async (m: MaterialFind, code: string, side: number) => {
    const opts = { of: image.id, groupId: newId() };
    if (m.source === "library" && m.lib) {
      const { category: _, ...lib } = m.lib;
      return materialSwatch({ ...lib, code }, textureUrl(m.lib.texture!), side, opts);
    }
    const pic = m.source === "web" ? m.web.pictures[m.web.at] : undefined;
    if (m.source === "web" && !pic) throw new Error(tr("No stock picture found"));
    const id = pic ? `web:${pic.id}` : "picture";
    if (!m.made[id]) {
      const from = pic ? await stockCanvas(pic, ctx.boardId, q) : picture;
      const t = pic ? centerSquare(from.width, from.height) : m.tile;
      const c = shrunk(from, TILE_SIDE, t.x, t.y, t.side, t.side);
      const color = pic ? averageHex(c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data) : m.color;
      m.made[id] = { url: await ctx.upload(await blobOf(c, "image/jpeg", 0.9), `${m.name}.jpg`), color };
    }
    const mat: Material = { code, name: m.name, ...(m.finish ? { finish: m.finish } : {}), color: m.made[id].color };
    // one found on the web comes with a link to look the material itself up
    return materialSwatch(mat, m.made[id].url, side, { ...opts, stock: pic, ...(pic ? { find: { label: tr("Find online"), query: [m.name, m.finish].filter(Boolean).join(" ") } } : {}) });
  };
  const placeMaterial = (m: MaterialFind) => working(m, async () => {
    try {
      const items = await swatchOf(m, nextMaterialCode(ctx.elements), others[0]?.width ?? 220);
      const name = items[0].meta!.material!.name;
      ctx.place(items, { keepSize: others.length > 0, onPlaced: () => ctx.toast(tr("{name} added as a material swatch.", { name })) });
    } catch (e) { oops(e, tr("Couldn't add the swatch")); }
  });
  const addMaterials = async () => {
    const n = f.materials.length;
    if (!n || f.adding) return;
    f.adding = { tab: "materials", done: 0, total: n }; changed();
    try {
      // as wide as the picture together, unless the board already has swatches of a size
      const side = others[0]?.width ?? Math.max(40, image.width / (n + (n - 1) * 0.12));
      const codes: string[] = [];
      for (let i = 0; i < n; i++) codes.push(nextMaterialCode(ctx.elements, codes));
      // several at a time: each is a download and an upload, and one after the other they add up
      const groups = await mapLimited(f.materials, ADD_AT_ONCE, async (m, i) => {
        let items: BoardElement[] = [];
        await working(m, async () => { items = await swatchOf(m, codes[i], side); });
        if (f.adding) f.adding.done++;
        changed();
        return items;
      });
      const els = flowGroups(groups, image.x, bottomOf(image, ctx.elements) + side * 0.2, Math.max(image.width, side) + 1, side * 0.12);
      ctx.api.add(els);
      ctx.select(els.map((e) => e.id));
      ctx.reveal([image, ...els]);
      ctx.toast(trn(n, "Added {n} material swatch under the picture.", "Added {n} material swatches under the picture."));
    } catch (e) { oops(e, tr("Couldn't add the swatch")); }
    finally { f.adding = undefined; changed(); }
  };

  // ── Objects ──
  /** Board units per pixel of the working copy, so cutouts go on the board at the size they have in the picture. */
  const unit = image.width / picture.width;
  const placeable = (o: ObjectFind) => (o.source === "web" ? o.web.pictures.length > 0 : o.state === "done");
  /** An object's cutout items from the source it is set to: cut out of a stock photo, or out of the picture. */
  const cutoutOf = async (o: ObjectFind, cell?: number) => {
    const pic = o.source === "web" ? o.web.pictures[o.web.at] : undefined;
    const id = pic ? `web:${pic.id}` : "picture";
    if (!o.made[id]) {
      const cut = pic ? await cutOut(await stockCanvas(pic, ctx.boardId, q), wholeFrame(o.name)) : o.cut!;
      // a stock cutout takes the place of the object: as long, on its longest side, as the object is in the picture
      const size = Math.max(o.box.width * picture.width, o.box.height * picture.height) * unit;
      const k = pic ? size / Math.max(cut.width, cut.height) : unit;
      o.made[id] = { url: await ctx.upload(cut.blob, `${o.name}.${cut.clean ? "png" : "jpg"}`), width: cut.width * k, height: cut.height * k };
    }
    const made = o.made[id];
    return cutoutItems(o.name, made.url, made.width, made.height, {
      of: image.id, groupId: newId(), stock: pic, ...(cell ? { cell } : { fontSize: image.width * 0.022 }),
      // one found on the web comes with a link to look the piece itself up
      ...(pic ? { find: { label: tr("Find online"), query: o.name } } : {}),
    });
  };
  const placeObject = (o: ObjectFind) => working(o, async () => {
    if (!placeable(o)) return;
    try {
      ctx.place(await cutoutOf(o), { keepSize: true, onPlaced: () => ctx.toast(tr("{name} added.", { name: o.name })) });
    } catch (e) { oops(e, tr("Upload failed")); }
  });
  const ready = f.objects.filter(placeable);
  const addObjects = async () => {
    if (!ready.length || f.adding) return;
    f.adding = { tab: "objects", done: 0, total: ready.length }; changed();
    try {
      // a grid of equal squares, as wide as the picture together, under it and under what was already taken from it
      const cols = cutoutColumns(ready.length), gap = 0.14;
      const cell = image.width / (cols + (cols - 1) * gap);
      // several at a time: each is an upload (and for a stock photo a download and a cutout), and one after the other they add up
      const groups = await mapLimited(ready, ADD_AT_ONCE, async (o) => {
        let items: BoardElement[] = [];
        await working(o, async () => { items = await cutoutOf(o, cell); });
        if (f.adding) f.adding.done++;
        changed();
        return items;
      });
      const els = flowGroups(groups, image.x, bottomOf(image, ctx.elements) + cell * 0.25, image.width + 1, cell * gap);
      ctx.api.add(els);
      ctx.select(els.map((e) => e.id));
      ctx.reveal([image, ...els]);
      ctx.toast(trn(ready.length, "Added {n} cutout under the picture.", "Added {n} cutouts under the picture."));
    } catch (e) { oops(e, tr("Upload failed")); }
    finally { f.adding = undefined; changed(); }
  };

  const again = (
    <button className="btn-ghost w-full text-xs text-slate-500" onClick={run} title={tr("Asks the AI again; counts as one more AI request")}>
      <RefreshCw size={13} />{" "}{tr("Look again")}
    </button>
  );
  /** One switch for the whole tab: every item that has that source goes to it. */
  const allTo = (list: { source: Source }[], can: (x: never) => Source[]) => {
    const offered = SOURCES.filter((s) => list.some((x) => can(x as never).includes(s.id)));
    if (offered.length < 2) return null;
    const shared = list.every((x) => x.source === list[0].source) ? list[0].source : null;
    return (
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <span className="shrink-0">{tr("Show")}</span>
        <div className="flex flex-1 rounded-lg bg-slate-100 p-0.5" role="group" aria-label={tr("Where the pictures come from")}>
          {offered.map((s) => (
            <button key={s.id} aria-pressed={shared === s.id} title={s.hint()}
              onClick={() => { for (const x of list) if (can(x as never).includes(s.id)) x.source = s.id; changed(); }}
              className={`flex flex-1 items-center justify-center gap-1 rounded-md px-1 py-1 text-[11.5px] font-medium ${shared === s.id ? "bg-white text-slate-800 shadow-sm" : "hover:text-slate-700"}`}>
              <s.icon size={12} />{s.name()}
            </button>
          ))}
        </div>
      </div>
    );
  };
  const busyMark = <span className="absolute inset-0 flex items-center justify-center bg-white/60"><Loader2 size={18} className="animate-spin text-slate-700" /></span>;
  const adding = f.adding?.tab === tab ? f.adding : undefined;
  const addingLabel = adding && <><Loader2 size={15} className="animate-spin" />{" "}{tr("Adding {i} of {n}…", { i: Math.min(adding.done + 1, adding.total), n: adding.total })}</>;
  const credit = (p?: StockPicture) => (p ? `Freepik${p.author ? ` · ${p.author}` : ""}` : "");

  if (tab === "materials") {
    return (
      <Section title={title} hint={f.materials.length
        ? tr("Tap a material to place it as a swatch. Swatches join the material board: they get a code and show in the finishes schedule.")
        : tr("No materials found in this picture.")}>
        {f.materials.length > 0 && (<>
          {allTo(f.materials, sourcesOf)}
          <div className="grid grid-cols-2 gap-2" role="list" aria-label={title}>
            {f.materials.map((m, i) => {
              const lib = m.source === "library" ? m.lib : undefined;
              const pic = m.source === "web" ? m.web.pictures[m.web.at] : undefined;
              const name = lib?.name ?? m.name, finish = lib ? lib.finish : m.finish;
              const src = lib ? textureThumbUrl(lib.texture!) : m.source === "web" ? pic?.preview : m.thumb;
              return (
                <div key={i} role="listitem" className="min-w-0">
                  <button className="group relative block aspect-square w-full overflow-hidden rounded-md border border-slate-200 ring-offset-1 hover:ring-2 hover:ring-slate-300 disabled:cursor-progress"
                    style={{ backgroundColor: lib?.color ?? m.color }} disabled={m.busy || (m.source === "web" && !pic)}
                    title={[tr("Place {name} on the board", { name }), credit(pic)].filter(Boolean).join(" · ")} onClick={() => placeMaterial(m)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {src && <img src={src} alt="" className="h-full w-full object-cover" />}
                    {m.source === "web" && <WebState web={m.web} />}
                    {m.busy && busyMark}
                  </button>
                  <span className="mt-1 block truncate text-xs font-medium text-slate-700" title={name}>{name}</span>
                  <span className="block truncate text-[11px] leading-tight text-slate-500" title={finish}>{finish || " "}</span>
                  <SourcePicker value={m.source} options={sourcesOf(m)} web={m.web} onChange={(s) => setSource(m, s)} onNext={() => next(m)} />
                </div>
              );
            })}
          </div>
          <button className="btn-primary w-full" disabled={!!f.adding} onClick={addMaterials}>{addingLabel ?? <><Layers size={15} />{" "}{tr("Add all under the picture")}</>}</button>
        </>)}
        {again}
      </Section>
    );
  }
  // several are cut at once: the count shown is the next one to come out
  const cuttingNow = f.objects.some((o) => o.source === "picture" && o.state === "cutting") ? f.objects.filter((o) => o.source === "picture" && o.state === "done").length : -1;
  const fromPicture = f.objects.filter((o) => o.source === "picture").length;
  const objectSources = (): Source[] => [...(stock ? ["web" as const] : []), "picture"];
  return (
    <Section title={title} hint={f.objects.length
      ? tr("Tap an object to place it as a cutout, at the size it has in the picture. It remembers where it came from.")
      : tr("No furniture or objects found in this picture.")}>
      {f.objects.length > 0 && (<>
        {allTo(f.objects, objectSources)}
        <div className="grid grid-cols-2 gap-2" role="list" aria-label={title}>
          {f.objects.map((o, i) => {
            const pic = o.source === "web" ? o.web.pictures[o.web.at] : undefined;
            const ok = placeable(o);
            return (
              <div key={i} role="listitem" className="min-w-0">
                <button className={`group relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-md border border-slate-200 ring-offset-1 disabled:cursor-progress ${o.source === "web" ? "bg-white" : "checker"} ${ok ? "hover:ring-2 hover:ring-slate-300" : ""}`}
                  disabled={!ok || o.busy}
                  title={ok ? [tr("Place {name} on the board", { name: o.name }), credit(pic)].filter(Boolean).join(" · ") : o.source === "picture" ? tr("Cutting out…") : undefined} onClick={() => placeObject(o)}>
                  {o.source === "web"
                    // eslint-disable-next-line @next/next/no-img-element
                    ? pic && <img src={pic.preview} alt="" className="max-h-full max-w-full object-contain" />
                    // eslint-disable-next-line @next/next/no-img-element
                    : <img src={o.cutThumb ?? o.thumb} alt="" className={`max-h-full max-w-full object-contain ${o.state === "done" ? "p-1" : "h-full w-full object-cover opacity-40"}`} />}
                  {o.source === "web" && <WebState web={o.web} />}
                  {o.source === "picture" && o.state === "cutting" && <Loader2 size={18} className="absolute animate-spin text-slate-700" />}
                  {o.busy && busyMark}
                </button>
                <span className="mt-1 block truncate text-xs font-medium text-slate-700" title={o.name}>{o.name}</span>
                <span className="block truncate text-[11px] leading-tight text-slate-500">
                  {o.source === "web" ? (o.busy ? tr("Cutting out…") : credit(pic) || " ")
                    : o.state === "cutting" ? tr("Cutting out…") : o.state === "waiting" ? tr("Waiting") : o.cut?.clean ? tr("From the picture") : tr("Not cut out: the plain crop")}
                </span>
                <SourcePicker value={o.source} options={objectSources()} web={o.web} onChange={(s) => setSource(o, s)} onNext={() => next(o)} />
              </div>
            );
          })}
        </div>
        {cuttingNow >= 0 && <p className="text-[11px] text-slate-500" role="status">{tr("Cutting out {i} of {n} in your browser…", { i: cuttingNow + 1, n: fromPicture })}</p>}
        <button className="btn-primary w-full" disabled={!ready.length || !!f.adding} onClick={addObjects}>
          {addingLabel ?? <>{ready.length < f.objects.length ? <Plus size={15} /> : <Armchair size={15} />}{" "}{tr("Add all under the picture")}</>}
        </button>
      </>)}
      {again}
    </Section>
  );
}
