"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, CornerUpLeft, ImageIcon, Pipette, Plus, X } from "lucide-react";
import { extractPalette, hexText, PALETTE_STYLES, rgbOf, rgbText, swatchStrip, type PaletteColor, type PaletteStyle } from "@/lib/board/palette";
import { sourcePicture } from "@/lib/board/extract";
import { newId, type BoardElement, type ImageElement } from "@/lib/board/types";
import { loadImage } from "../imageCache";
import { copyText, rememberColors, useBoardColors } from "../boardColors";
import { EyedropperLayer } from "../Eyedropper";
import { PluginPanel, Section, type PluginContext } from "./shared";
import { PictureFinds } from "./PictureFinds";
import { tr, trn } from "@/lib/i18n";

/** Longest side, in pixels, a picture is shrunk to before its colors are counted. */
const SAMPLE_SIDE = 160;

/** A picture's pixels, shrunk, from its file (its crop only); from the board as drawn when the file can't be read back. */
async function picturePixels(el: ImageElement, ctx: PluginContext): Promise<Uint8ClampedArray | null> {
  const draw = (src: CanvasImageSource, sx: number, sy: number, sw: number, sh: number) => {
    const k = Math.min(1, SAMPLE_SIDE / Math.max(sw, sh));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return g.getImageData(0, 0, c.width, c.height).data;
  };
  const img = await loadImage(el.src);
  if (img?.naturalWidth) {
    const cr = el.crop ?? { x: 0, y: 0, width: 1, height: 1 };
    const W = img.naturalWidth, H = img.naturalHeight;
    try { return draw(img, cr.x * W, cr.y * H, cr.width * W, cr.height * H); } catch { /* from a site that doesn't allow reading it */ }
  }
  const blob = await ctx.exportImage({ x: el.x, y: el.y, width: el.width, height: el.height }, SAMPLE_SIDE / Math.max(el.width, el.height), "image/png");
  if (!blob) return null;
  const bmp = await createImageBitmap(blob);
  try { return draw(bmp, 0, 0, bmp.width, bmp.height); } finally { bmp.close(); }
}

/** The ways a palette can be drawn from a picture, as the panel names them, and what each gives. */
const STYLE_NAME: Record<PaletteStyle, () => string> = { main: () => tr("Main colors"), accents: () => tr("With accents"), vibrant: () => tr("Vibrant") };
const STYLE_HINT: Record<PaletteStyle, () => string> = {
  main: () => tr("The picture's main colors, most used first. Tap a color to copy its HEX."),
  accents: () => tr("The main colors, then the accents they miss, such as green cabinets in a beige kitchen. Tap a color to copy its HEX."),
  vibrant: () => tr("The picture's most colorful colors, the strongest first. Tap a color to copy its HEX."),
};
const STYLE_KEY = "schema:palette-style";

/** How palettes are drawn from pictures, as last picked in this browser; with accents until then. */
function usePaletteStyle() {
  const [style, setStyle] = useState<PaletteStyle>("accents");
  useEffect(() => {
    try { const v = localStorage.getItem(STYLE_KEY); if (v && (PALETTE_STYLES as string[]).includes(v)) setStyle(v as PaletteStyle); } catch { /* private mode */ }
  }, []);
  return [style, (v: PaletteStyle) => { setStyle(v); try { localStorage.setItem(STYLE_KEY, v); } catch { /* private mode */ } }] as const;
}

/** A color chip: a click copies its HEX; its RGB line copies the RGB. An accent is marked with a small dot. */
function Chip({ hex, onCopy, onRemove, small, accent }: { hex: string; onCopy: (text: string) => void; onRemove?: () => void; small?: boolean; accent?: boolean }) {
  const rgb = rgbOf(hex) ?? [0, 0, 0];
  return (
    <div className="group relative min-w-0">
      <button className={`block w-full rounded-md border border-slate-200 ${small ? "h-8" : "h-12"}`} style={{ background: hex }}
        title={tr("Copy {v0}", { v0: hexText(hex) })} aria-label={tr("Copy {v0}", { v0: hexText(hex) })} onClick={() => onCopy(hexText(hex))} />
      {accent && (
        <span className="pointer-events-none absolute left-1 top-1 rounded bg-white/85 px-1 text-[9px] font-medium uppercase leading-[14px] tracking-wide text-slate-600 shadow-sm">
          {tr("Accent")}
        </span>
      )}
      {!small && (<>
        <button className="mt-0.5 block w-full truncate text-left font-mono text-[10.5px] leading-tight text-slate-700 hover:text-brand-700"
          title={tr("Copy {v0}", { v0: hexText(hex) })} onClick={() => onCopy(hexText(hex))}>{hexText(hex)}</button>
        <button className="block w-full truncate text-left font-mono text-[10px] leading-tight text-slate-400 hover:text-brand-700"
          title={tr("Copy {v0}", { v0: rgbText(rgb) })} onClick={() => onCopy(rgbText(rgb))}>{rgb.join(", ")}</button>
      </>)}
      {onRemove && (
        <button className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:text-slate-900 [@media(pointer:fine)]:opacity-0 [@media(pointer:fine)]:group-hover:opacity-100"
          title={tr("Remove")} aria-label={tr("Remove {v0}", { v0: hexText(hex) })} onClick={onRemove}><X size={11} /></button>
      )}
    </div>
  );
}

type Tab = "colors" | "materials" | "objects";

/**
 * Color swatches, in three tabs (opened from a selected picture's bar; it was a plug-in once and keeps a plug-in's panel). Colors: the dominant colors of a picture on the board, an eyedropper that picks
 * colors from anywhere on the board, and swatches (paint chips that show their HEX and RGB) placed from either; picked colors
 * also show in the board's color pickers as "Board colors". Materials and Objects: what an AI sees in the picture, as texture
 * swatches for the material board and as cutouts of its furniture (see PictureFinds).
 */
export function SwatchesPanel({ ctx, onClose }: { ctx: PluginContext; onClose: () => void }) {
  const image = ctx.selected.length === 1 && ctx.selected[0].type === "image" ? (ctx.selected[0] as ImageElement) : null;
  const [tab, setTab] = useState<Tab>("colors");
  // Whether the AI tabs can work here, asked when one is first opened.
  const [ai, setAi] = useState<{ enabled: boolean; allowed: boolean; stock: boolean } | null>(null);
  useEffect(() => {
    if (tab === "colors" || ai) return;
    let live = true;
    const share = new URLSearchParams(window.location.search).get("share");
    fetch(`/api/boards/${ctx.boardId}/extract${share ? `?share=${encodeURIComponent(share)}` : ""}`)
      .then((r) => r.json()).then((d) => { if (live) setAi({ enabled: !!d.enabled, allowed: !!d.allowed, stock: !!d.stock }); })
      .catch(() => { if (live) setAi({ enabled: true, allowed: true, stock: false }); }); // let the request itself say what is wrong
    return () => { live = false; };
  }, [tab, ai, ctx.boardId]);
  // A swatch, sample or cutout that is selected leads back to the picture it was taken from.
  // (captions grouped with a swatch know no picture themselves and go along with it)
  const sources = ctx.selected.map((e) => sourcePicture(e, ctx.elements)).filter((x) => !!x);
  const source = !image && sources.length > 0 && sources.every((x) => x.id === sources[0].id) ? sources[0] : null;
  // The Materials and Objects tabs stay on a picture while something taken from it is selected (as right after adding it),
  // and while nothing is (as while an item from it follows the pointer to be placed).
  const current = image ?? (source as ImageElement | null);
  const [lastId, setLastId] = useState<string | null>(null);
  useEffect(() => { if (current) setLastId(current.id); }, [current]);
  const last = !ctx.selected.length && lastId ? ctx.elements.find((e) => e.id === lastId && e.type === "image") : null;
  const found = current ?? ((last as ImageElement | undefined) ?? null);
  const [count, setCount] = useState(6);
  const [style, setStyle] = usePaletteStyle();
  const [palette, setPalette] = useState<{ of: string; colors: PaletteColor[] } | null>(null);
  const [reading, setReading] = useState(false);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const board = useBoardColors(ctx.elements);
  const swatchesOnBoard = useMemo(() => ctx.elements.filter((e) => e.meta?.swatch).length, [ctx.elements]);

  const copy = async (text: string, what = text) => { ctx.toast(await copyText(text) ? tr("Copied {what}", { what }) : tr("Couldn't copy: the browser refused")); };

  // Read the selected picture's colors when it is selected, and again when the count or the style changes.
  const src = image?.src, crop = JSON.stringify(image?.crop ?? null);
  useEffect(() => {
    if (!image) return;
    let live = true;
    setReading(true);
    picturePixels(image, ctx).then((px) => {
      if (!live) return;
      setPalette(px ? { of: image.id, colors: extractPalette(px, count, style) } : null);
      if (!px) ctx.toast(tr("Couldn't read that picture's colors"));
    }).catch(() => { if (live) { setPalette(null); ctx.toast(tr("Couldn't read that picture's colors")); } })
      .finally(() => { if (live) setReading(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image?.id, src, crop, count, style]);
  const shown = image && palette?.of === image.id ? palette.colors : null;

  // The palette goes right under its picture, as wide as the picture, in the board's own size; a strip, selected.
  const addPalette = () => {
    if (!image || !shown?.length) return;
    const n = shown.length;
    const gapShare = 0.06;
    const w = Math.max(80, image.width / (n + (n - 1) * gapShare));
    const strip = swatchStrip(shown.map((c) => c.hex), w, { of: image.id, groupId: newId() });
    const top = image.y + image.height + w * 0.15;
    const els = strip.map((e) => ({ ...e, x: image.x + e.x, y: top + e.y }) as BoardElement);
    ctx.api.add(els);
    ctx.select(els.map((e) => e.id));
    rememberColors(...shown.map((c) => c.hex));
    ctx.toast(tr("Added {n} swatches under the picture.", { n }));
  };

  // Picked colors follow the pointer as a strip until a click puts them down.
  const addPicked = (colors: string[]) => {
    if (!colors.length) return;
    ctx.place(swatchStrip(colors, 120, { groupId: newId() }), {
      keepSize: true,
      onPlaced: () => ctx.toast(colors.length > 1 ? tr("Added {length} swatches.", { length: colors.length }) : tr("Added a {v0} swatch.", { v0: hexText(colors[0]) })),
    });
    setPicked([]);
  };

  return (
    <PluginPanel icon={Pipette} title={tr("Color swatches")} onClose={onClose}>
      <div className="flex rounded-lg bg-slate-100 p-0.5" role="tablist" aria-label={tr("What to take from the picture")}>
        {([["colors", tr("Colors")], ["materials", tr("Materials")], ["objects", tr("Objects")]] as [Tab, string][]).map(([id, name]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => { setTab(id); if (id !== "colors") setPicking(false); }}
            className={`flex-1 rounded-md px-2 py-1 text-xs font-medium ${tab === id ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{name}</button>
        ))}
      </div>
      {source && (
        <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
          <span className="min-w-0 flex-1">{tr("Taken from a picture on this board.")}</span>
          <button className="btn-outline shrink-0 px-2 py-1 text-xs" onClick={() => { ctx.select([source.id]); ctx.reveal([source]); }}>
            <CornerUpLeft size={13} />{" "}{tr("Show the picture")}
          </button>
        </div>
      )}
      {tab !== "colors" && <PictureFinds ctx={ctx} image={found} tab={tab} status={ai} />}
      {tab === "colors" && (<>
      <Section title={tr("From a picture")} hint={image ? STYLE_HINT[style]() : tr("Select a picture on the board to see its main colors.")}>
        {image ? (
          <>
            <div className="flex rounded-lg bg-slate-100 p-0.5" role="radiogroup" aria-label={tr("Which colors to take")}>
              {PALETTE_STYLES.map((id) => (
                <button key={id} role="radio" aria-checked={style === id} onClick={() => setStyle(id)}
                  className={`flex-1 rounded-md px-1.5 py-1 text-[11px] font-medium ${style === id ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{STYLE_NAME[id]()}</button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-500">
              <span className="shrink-0">{tr("Colors")}</span>
              <input type="range" min={5} max={8} step={1} value={count} className="flex-1" aria-label={tr("How many colors")}
                onChange={(e) => setCount(Number(e.target.value))} />
              <span className="w-4 text-right tabular-nums">{count}</span>
            </label>
            {shown ? (
              <>
                <div className="flex h-3 overflow-hidden rounded-full border border-slate-200" aria-hidden>
                  {shown.map((c) => <span key={c.hex} style={{ background: c.hex, flex: c.share / shown.reduce((s, x) => s + x.share, 0) }} />)}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {shown.map((c) => <Chip key={c.hex} hex={c.hex} accent={c.accent} onCopy={copy} />)}
                </div>
                {style === "accents" && !shown.some((c) => c.accent) && <p className="text-[11px] text-slate-400">{tr("No accents stand out from the main colors in this picture.")}</p>}
                {shown.length < count && <p className="text-[11px] text-slate-400">{style === "vibrant"
                  ? tr("This picture has only {length} vivid colors.", { length: shown.length })
                  : tr("This picture has only {length} clearly different colors.", { length: shown.length })}</p>}
                <button className="btn-primary w-full" disabled={reading} onClick={addPalette}><Plus size={15} />{" "}{tr("Add palette under the picture")}</button>
              </>
            ) : <p className="text-xs text-slate-400">{reading ? tr("Reading the colors…") : tr("No colors found.")}</p>}
          </>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 p-3 text-xs text-slate-500">
            <ImageIcon size={16} className="shrink-0 text-slate-400" />{" "}{tr("Photos, renders, plans and material samples all work.")}
          </div>
        )}
      </Section>

      <Section title={tr("Eyedropper")} divided unfolded hint={tr("Pick colors from anywhere on the board, pictures included, then add them as swatches.")}>
        <button className={`w-full ${picking ? "btn-primary" : "btn-outline"}`} onClick={() => setPicking(!picking)} aria-pressed={picking}>
          <Pipette size={15} /> {picking ? tr("Picking… tap Done when finished") : tr("Pick colors from the board")}
        </button>
        {picked.length > 0 && (
          <>
            <div className="grid grid-cols-3 gap-1.5">
              {picked.map((h) => <Chip key={h} hex={h} onCopy={copy} onRemove={() => setPicked((l) => l.filter((x) => x !== h))} />)}
            </div>
            <button className="btn-primary w-full" onClick={() => { setPicking(false); addPicked(picked); }}>
              <Plus size={15} />{" "}{trn(picked.length, "Add swatch to the board", "Add {n} swatches to the board")}
            </button>
          </>
        )}
      </Section>

      <Section title={tr("Board colors")} divided hint={board.length
        ? (swatchesOnBoard
          ? trn(swatchesOnBoard, "The colors of this board's swatch, then colors you picked lately. The color menus offer them too.", "The colors of this board's {n} swatches, then colors you picked lately. The color menus offer them too.")
          : tr("Colors you picked lately. The color menus offer them too."))
        : tr("Colors you pick or add as swatches show here and in the color menus.")}>
        {board.length > 0 && (
          <>
            <div className="grid grid-cols-8 gap-1.5">
              {board.map((h) => <Chip key={h} hex={h} small onCopy={copy} />)}
            </div>
            <button className="btn-outline w-full" title={tr("Copy every board color's HEX and RGB, one a line")}
              onClick={() => copy(board.map((h) => `${hexText(h)}\t${rgbText(rgbOf(h)!)}`).join("\n"), `${board.length} colors`)}>
              <Copy size={15} />{" "}{tr("Copy all as text")}
            </button>
          </>
        )}
      </Section>

      </>)}

      {picking && (
        <EyedropperLayer onDone={() => setPicking(false)} onPick={(hex) => {
          setPicked((l) => (l.includes(hex) ? l : [...l, hex]));
          rememberColors(hex);
          ctx.toast(tr("Picked {v0}", { v0: hexText(hex) }));
        }} />
      )}
    </PluginPanel>
  );
}
