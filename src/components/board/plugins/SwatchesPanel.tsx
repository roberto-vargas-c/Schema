"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, ImageIcon, Pipette, Plus, X } from "lucide-react";
import { extractPalette, hexText, rgbOf, rgbText, swatchStrip, type PaletteColor } from "@/lib/board/palette";
import { newId, type BoardElement, type ImageElement } from "@/lib/board/types";
import { loadImage } from "../imageCache";
import { copyText, rememberColors, useBoardColors } from "../boardColors";
import { EyedropperLayer } from "../Eyedropper";
import { PluginPanel, Section, type PluginContext } from "./shared";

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

/** A color chip: a click copies its HEX; its RGB line copies the RGB. */
function Chip({ hex, onCopy, onRemove, small }: { hex: string; onCopy: (text: string) => void; onRemove?: () => void; small?: boolean }) {
  const rgb = rgbOf(hex) ?? [0, 0, 0];
  return (
    <div className="group relative min-w-0">
      <button className={`block w-full rounded-md border border-slate-200 ${small ? "h-8" : "h-12"}`} style={{ background: hex }}
        title={`Copy ${hexText(hex)}`} aria-label={`Copy ${hexText(hex)}`} onClick={() => onCopy(hexText(hex))} />
      {!small && (<>
        <button className="mt-0.5 block w-full truncate text-left font-mono text-[10.5px] leading-tight text-slate-700 hover:text-brand-700"
          title={`Copy ${hexText(hex)}`} onClick={() => onCopy(hexText(hex))}>{hexText(hex)}</button>
        <button className="block w-full truncate text-left font-mono text-[10px] leading-tight text-slate-400 hover:text-brand-700"
          title={`Copy ${rgbText(rgb)}`} onClick={() => onCopy(rgbText(rgb))}>{rgb.join(", ")}</button>
      </>)}
      {onRemove && (
        <button className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:text-slate-900 [@media(pointer:fine)]:opacity-0 [@media(pointer:fine)]:group-hover:opacity-100"
          title="Remove" aria-label={`Remove ${hexText(hex)}`} onClick={onRemove}><X size={11} /></button>
      )}
    </div>
  );
}

/**
 * Color swatches plug-in: the dominant colors of a picture on the board, an eyedropper that picks colors from anywhere on the
 * board, and swatches (paint chips that show their HEX and RGB) placed from either. Picked colors also show in the board's
 * color pickers as "Board colors".
 */
export function SwatchesPanel({ ctx, onClose }: { ctx: PluginContext; onClose: () => void }) {
  const image = ctx.selected.length === 1 && ctx.selected[0].type === "image" ? (ctx.selected[0] as ImageElement) : null;
  const [count, setCount] = useState(6);
  const [palette, setPalette] = useState<{ of: string; colors: PaletteColor[] } | null>(null);
  const [reading, setReading] = useState(false);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const board = useBoardColors(ctx.elements);
  const swatchesOnBoard = useMemo(() => ctx.elements.filter((e) => e.meta?.swatch).length, [ctx.elements]);

  const copy = async (text: string, what = text) => { ctx.toast(await copyText(text) ? `Copied ${what}` : "Couldn't copy: the browser refused"); };

  // Read the selected picture's colors when it is selected, and again when the count changes.
  const src = image?.src, crop = JSON.stringify(image?.crop ?? null);
  useEffect(() => {
    if (!image) return;
    let live = true;
    setReading(true);
    picturePixels(image, ctx).then((px) => {
      if (!live) return;
      setPalette(px ? { of: image.id, colors: extractPalette(px, count) } : null);
      if (!px) ctx.toast("Couldn't read that picture's colors");
    }).catch(() => { if (live) { setPalette(null); ctx.toast("Couldn't read that picture's colors"); } })
      .finally(() => { if (live) setReading(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image?.id, src, crop, count]);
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
    ctx.toast(`Added ${n} swatches under the picture.`);
  };

  // Picked colors follow the pointer as a strip until a click puts them down.
  const addPicked = (colors: string[]) => {
    if (!colors.length) return;
    ctx.place(swatchStrip(colors, 120, { groupId: newId() }), {
      keepSize: true,
      onPlaced: () => ctx.toast(colors.length > 1 ? `Added ${colors.length} swatches.` : `Added a ${hexText(colors[0])} swatch.`),
    });
    setPicked([]);
  };

  return (
    <PluginPanel icon={Pipette} title="Color swatches" onClose={onClose}>
      <Section title="From a picture" hint={image ? "The picture's main colors, most used first. Tap a color to copy its HEX." : "Select a picture on the board to see its main colors."}>
        {image ? (
          <>
            <label className="flex items-center gap-2 text-xs text-slate-500">
              <span className="shrink-0">Colors</span>
              <input type="range" min={5} max={8} step={1} value={count} className="flex-1" aria-label="How many colors"
                onChange={(e) => setCount(Number(e.target.value))} />
              <span className="w-4 text-right tabular-nums">{count}</span>
            </label>
            {shown ? (
              <>
                <div className="flex h-3 overflow-hidden rounded-full border border-slate-200" aria-hidden>
                  {shown.map((c) => <span key={c.hex} style={{ background: c.hex, flex: c.share }} />)}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {shown.map((c) => <Chip key={c.hex} hex={c.hex} onCopy={copy} />)}
                </div>
                {shown.length < count && <p className="text-[11px] text-slate-400">This picture has only {shown.length} clearly different colors.</p>}
                <button className="btn-primary w-full" disabled={reading} onClick={addPalette}><Plus size={15} /> Add palette under the picture</button>
              </>
            ) : <p className="text-xs text-slate-400">{reading ? "Reading the colors…" : "No colors found."}</p>}
          </>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 p-3 text-xs text-slate-500">
            <ImageIcon size={16} className="shrink-0 text-slate-400" /> Photos, renders, plans and material samples all work.
          </div>
        )}
      </Section>

      <Section title="Eyedropper" divided unfolded hint="Pick colors from anywhere on the board, pictures included, then add them as swatches.">
        <button className={`w-full ${picking ? "btn-primary" : "btn-outline"}`} onClick={() => setPicking(!picking)} aria-pressed={picking}>
          <Pipette size={15} /> {picking ? "Picking… tap Done when finished" : "Pick colors from the board"}
        </button>
        {picked.length > 0 && (
          <>
            <div className="grid grid-cols-3 gap-1.5">
              {picked.map((h) => <Chip key={h} hex={h} onCopy={copy} onRemove={() => setPicked((l) => l.filter((x) => x !== h))} />)}
            </div>
            <button className="btn-primary w-full" onClick={() => { setPicking(false); addPicked(picked); }}>
              <Plus size={15} /> Add {picked.length === 1 ? "swatch" : `${picked.length} swatches`} to the board
            </button>
          </>
        )}
      </Section>

      <Section title="Board colors" divided hint={board.length
        ? `${swatchesOnBoard ? `The colors of this board's ${swatchesOnBoard} swatch${swatchesOnBoard === 1 ? "" : "es"}, then` : "Colors"} you picked lately. The color menus offer them too.`
        : "Colors you pick or add as swatches show here and in the color menus."}>
        {board.length > 0 && (
          <>
            <div className="grid grid-cols-8 gap-1.5">
              {board.map((h) => <Chip key={h} hex={h} small onCopy={copy} />)}
            </div>
            <button className="btn-outline w-full" title="Copy every board color's HEX and RGB, one a line"
              onClick={() => copy(board.map((h) => `${hexText(h)}\t${rgbText(rgbOf(h)!)}`).join("\n"), `${board.length} colors`)}>
              <Copy size={15} /> Copy all as text
            </button>
          </>
        )}
      </Section>

      {picking && (
        <EyedropperLayer onDone={() => setPicking(false)} onPick={(hex) => {
          setPicked((l) => (l.includes(hex) ? l : [...l, hex]));
          rememberColors(hex);
          ctx.toast(`Picked ${hexText(hex)}`);
        }} />
      )}
    </PluginPanel>
  );
}
