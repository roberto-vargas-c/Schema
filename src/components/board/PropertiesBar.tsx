"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpToLine, ArrowDownToLine, Copy, Trash2, Lock, Unlock, ArrowLeftRight, Scale, FlipHorizontal2, FlipVertical2, Crop, AlignLeft, AlignCenter, AlignRight,
  AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
  AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter, ChevronDown, Image as ImageIcon, LayoutGrid, LayoutPanelLeft, Grid3x3, Palette,
  Sparkles, Group as GroupIcon, Ungroup, Table2, Filter, Download, Minus, Plus, FilePenLine, Presentation, Layers, ChevronLeft, ChevronRight, ListChecks, PaintBucket, Check, Box, Play, Square, Code2, RefreshCw, ExternalLink, Bold, Italic, Underline, Strikethrough, SwatchBook, Pipette,
  AlignVerticalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, Waypoints, Link2, Maximize2, Film, Clapperboard, Sigma } from "lucide-react";
import { cellStyle, clearCells, pickRange, rangeCells, toggleCellStyle, withCellStyles, type CellStyle, type TablePick } from "@/lib/board/tableCells";
import { TableStyleThumb } from "./TableStyleThumb";
import { useDarkMode } from "@/components/ThemeToggle";
import { formulaFor, type FormulaKind } from "@/lib/board/tableFormulas";
import { changeTracks, applyTableStyle, TABLE_FILLS, TABLE_INKS, TABLE_STYLES, tableDesign, withPaint, type TablePaint, type TablePlace } from "@/lib/board/table";
import { FONTS, fontFamily, STYLED_TEXT_TYPES, takesTextColor, textColorOf, textColorPatch, VALIGN_TYPES, textAlignOf, textValignOf, toggleTextStyle, type TextStyle, LINE_WEIGHTS, STICKY_COLORS, SHAPE_COLORS, type BoardElement, type ConnectorElement, type ConnectorStyle, type PenElement, type CardElement, type ImageElement, type VideoElement, type TableElement } from "@/lib/board/types";
import { ColorWheel } from "./ColorWheel";
import { copyText, useBoardColors } from "./boardColors";
import { hexText, rgbOf, rgbText, swatchPatch } from "@/lib/board/palette";
import { QUALITIES, type Quality } from "./imageQuality";
import { writableFormats } from "./downloads";
import { EXPORT_QUALITIES, EXPORT_SIZES, IMAGE_FORMATS, parseExport, usesQuality, type ImageExport, type ImageFormat } from "@/lib/board/imageExport";
import { CARD_STATUS } from "./ElementNode";
import type { BoardApi } from "./useBoard";
import { clusterByColor, tidyGrid, makeGroupId, withFrameContents } from "./arrange";
import { tr } from "@/lib/i18n";
import { placeSelectionBar, selectionBox } from "./selectionBarPlace";

export function PropertiesBar({
  selected, all, api, onDuplicate, onDelete, onSetScale, onCrop, onMakeGif, onVideoGif, onSwatches, swatchesOpen, onQuality, onAiCluster, onSelect, onDownload, downloadPictures, onOpenModel, pdf, pdfAi, embed, calendar, google, boardLink, callCard, onCopyFrameLink, members = [], tableCell,
}: {
  selected: BoardElement[]; all: BoardElement[]; api: BoardApi; onDuplicate: () => void; onDelete: () => void; onSetScale?: () => void;
  onCrop?: (el: ImageElement | VideoElement) => void;
  /** Opens the GIF maker on the selected pictures: each one becomes a frame. */
  onMakeGif?: (pictures: ImageElement[]) => void;
  /** Opens the selected video in the GIF maker, to turn a part of it into a GIF. */
  onVideoGif?: (video: VideoElement) => void;
  /** Opens (or closes) the Color swatches panel for the selected picture: its colors, materials and objects. */
  onSwatches?: () => void; swatchesOpen?: boolean;
  onQuality?: (q: Quality) => void;
  /** Groups the selection's text by theme with AI; missing when AI isn't set up. */
  onAiCluster?: () => void;
  /** Replaces the selection (used by the type filter). */
  onSelect?: (ids: string[]) => void;
  /** Saves the selected images, videos, PDFs and files, pictures in the format given; missing when there's nothing to save. */
  onDownload?: (as?: ImageExport) => void;
  /** The selection has pictures, so the download button offers file formats. */
  downloadPictures?: boolean;
  /** A 3D model is selected: open it to turn it. */
  onOpenModel?: () => void;
  /** A PDF is selected: lay its pages out on the board or gather them back (`pages` 0 for one added as separate pages; no toggle for a single sheet), and open it in the editor. */
  pdf?: { pages: number; expanded: boolean; onToggle?: () => void; onRead?: () => void };
  /** A PDF is selected and AI is set up: summarize it next to itself, or turn it into slides. */
  pdfAi?: { busy: boolean; onSummarize: () => void; onDeck: () => void };
  /** An HTML embed or a live page is selected: start or stop it here, and open its code (HTML embeds). */
  embed?: { running: boolean; onRun: () => void; onStop: () => void; onFull?: () => void; onCode?: () => void };
  /** A Google file is selected (open it, read a Sheets range as a table), or a table read from Google Sheets (open its spreadsheet, read it again). */
  google?: { onOpen: () => void; onTable?: () => void; onImage?: () => void; onRefresh?: () => void; from?: string };
  /** A board link is selected: open its board, or change which board (or frame) it opens. */
  boardLink?: { onOpen: () => void; onChange?: () => void };
  /** A call card is selected: its name can be changed here. */
  callCard?: { name: string; onName: (name: string) => void };
  /** A frame is selected: copy a link that opens the board on it (pasted on another board, it becomes a board link). */
  onCopyFrameLink?: () => void;
  members?: { id: string; name: string; color: string }[];
  /** The cell last clicked in a table: the one its row, column and cell colors go to. */
  tableCell?: TablePick | null;
  /** A calendar is selected: step through months or weeks, go back to today, switch view, open its agenda. */
  calendar?: { view: "month" | "week"; label: string; showsToday: boolean; step: (dir: number) => void; goToday: () => void; setView: (v: "month" | "week") => void; onOpen: () => void };
}) {
  const [wheelFor, setWheelFor] = useState<"fill" | "stroke" | "text" | null>(null);
  const boardColors = useBoardColors(all);
  const [copied, setCopied] = useState<string | null>(null);
  const dark = useDarkMode();
  const [paintTarget, setPaintTarget] = useState<"header" | "row" | "col" | "cell">("header");
  // Picking cells in a table points the color menu at them.
  const cellsPicked = tableCell?.r2 !== undefined ? tableCell.id : null;
  useEffect(() => { if (cellsPicked) setPaintTarget("cell"); }, [cellsPicked]);
  const [open, setOpenRaw] = useState<string | null>(null);
  const setOpen = (v: string | null) => { setOpenRaw(v); setWheelFor(null); };
  const barRef = useRef<HTMLDivElement>(null);
  // A tap outside the bar closes its open panel.
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!barRef.current?.contains(e.target as Node)) { setOpenRaw(null); setWheelFor(null); } };
    // Esc closes the open panel first and keeps the selection.
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); setOpenRaw(null); setWheelFor(null); } };
    document.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", close, true); window.removeEventListener("keydown", esc, true); };
  }, [open]);
  // The bar sits next to the selection and follows it as the board pans and zooms.
  const placeRef = useRef<() => void>(() => {});
  placeRef.current = () => {
    const bar = barRef.current, root = bar?.offsetParent as HTMLElement | null;
    const canvas = root?.querySelector<HTMLElement>("[data-board-canvas]");
    const box = selectionBox(selected);
    if (!bar || !root || !canvas || !box) return;
    const cam = { x: parseFloat(canvas.style.getPropertyValue("--cam-x")) || 0, y: parseFloat(canvas.style.getPropertyValue("--cam-y")) || 0,
      scale: parseFloat(canvas.style.getPropertyValue("--cam-s")) || 1 };
    const rr = root.getBoundingClientRect(), cr = canvas.getBoundingClientRect();
    const phone = !window.matchMedia("(min-width: 640px)").matches;
    const safeTop = phone ? safeAreaTop() : 0;
    // A lone connector has no rotate handle above it; everything else does.
    const handle = !(selected.length === 1 && selected[0].type === "connector");
    const at = placeSelectionBar({
      sel: { x: cr.left - rr.left + box.x * cam.scale + cam.x, y: cr.top - rr.top + box.y * cam.scale + cam.y, width: box.width * cam.scale, height: box.height * cam.scale },
      bar: { width: bar.offsetWidth, height: bar.offsetHeight },
      view: { width: root.clientWidth, height: root.clientHeight },
      // Clear of the board header at the top, the zoom and plan bars at the bottom and, on a computer, the tool rail on the left.
      top: phone ? Math.max(12, safeTop) + 56 : 64, bottom: phone ? 124 : 68, left: phone ? 12 : 76,
      gapAbove: handle ? 64 : 14, gapBelow: selected.length === 1 ? 34 : 14, fullWidth: phone,
    });
    bar.style.left = `${at.left}px`;
    bar.style.right = phone ? `${at.left}px` : "auto";
    bar.style.top = `${at.top}px`;
    bar.dataset.up = String(at.up);
    // How tall the bar's panels can be on the side they open to.
    bar.style.setProperty("--bar-room", `${Math.max(160, (at.up ? at.top : root.clientHeight - at.top - bar.offsetHeight) - 16)}px`);
    if (!dragging.current) bar.style.visibility = "";
  };
  const dragging = useRef(false);
  useLayoutEffect(() => placeRef.current());
  const shown = selected.length > 0;
  useEffect(() => {
    const bar = barRef.current, root = bar?.offsetParent as HTMLElement | null;
    const canvas = root?.querySelector<HTMLElement>("[data-board-canvas]");
    if (!shown || !bar || !root || !canvas) return;
    let frame = 0;
    const place = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; placeRef.current(); }); };
    // The canvas moves the camera through its style variables, also in the middle of a pinch or a wheel zoom.
    const mo = new MutationObserver(place);
    mo.observe(canvas, { attributes: true, attributeFilter: ["style"] });
    const ro = new ResizeObserver(place);
    ro.observe(bar); ro.observe(root);
    // While a drag on the board moves the items (or the view), the bar steps aside and comes back where they land.
    let start: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { if (e.target instanceof HTMLCanvasElement) start = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => {
      if (!start || dragging.current || Math.hypot(e.clientX - start.x, e.clientY - start.y) < 4) return;
      dragging.current = true; bar.style.visibility = "hidden";
    };
    const up = () => { start = null; if (dragging.current) { dragging.current = false; place(); } };
    canvas.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      cancelAnimationFrame(frame); mo.disconnect(); ro.disconnect();
      canvas.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      dragging.current = false;
    };
  }, [shown]);
  if (!selected.length) return null;
  const types = new Set(selected.map((s) => s.type));
  const only = (t: BoardElement["type"]) => types.size === 1 && types.has(t);
  // A swatch's label and values follow its fill.
  const setAll = (patch: Partial<BoardElement>) => api.updateMany(selected.map((s) => ({
    id: s.id, patch: s.meta?.swatch && patch.fill ? { ...patch, ...swatchPatch(patch.fill), meta: { ...s.meta, ...swatchPatch(patch.fill).meta } } : patch,
  })));
  const zs = all.map((e) => e.z);
  const front = () => { let z = Math.max(...zs); api.updateMany(selected.map((s) => ({ id: s.id, patch: { z: ++z } }))); };
  const back = () => { let z = Math.min(...zs); api.updateMany(selected.map((s) => ({ id: s.id, patch: { z: --z } }))); };
  const locked = selected.every((s) => s.locked);
  // Items whose text takes a font and a style. The first of them is the one the bar shows; changes go to all of them.
  const texts = selected.filter((s) => STYLED_TEXT_TYPES.includes(s.type));
  const hasText = texts.length > 0;
  const text0 = texts[0] ?? selected[0];
  const setText = (patch: Partial<BoardElement>) => api.updateMany(texts.map((s) => ({ id: s.id, patch })));
  // Cells picked in the one table selected: the style and alignment buttons, and the cell colors, go to them.
  const cellTable = selected.length === 1 && selected[0].type === "table" && !selected[0].locked ? selected[0] as TableElement : null;
  const cellBlock = cellTable ? pickRange(tableCell, cellTable) : null;
  const cellCount = cellBlock ? (cellBlock.r1 - cellBlock.r0 + 1) * (cellBlock.c1 - cellBlock.c0 + 1) : 0;
  const cellStyles = cellTable && cellBlock ? rangeCells(cellBlock).map(([r, c]) => cellStyle(cellTable, r, c)) : null;
  const setCells = (patch: CellStyle) => cellTable && cellBlock && api.update(cellTable.id, { cellStyles: withCellStyles(cellTable, cellBlock, patch) ?? null } as unknown as Partial<BoardElement>);
  // A frame's title has one size; everything else takes a size.
  const sizable = texts.some((s) => s.type !== "frame");
  // Text sits left, center or right in every one of them (in the picked cells only, when a table has some), and at the top, middle or bottom of those with room for it.
  const tall = texts.filter((s) => VALIGN_TYPES.includes(s.type));
  const align0 = cellStyles ? cellStyles[0].align : textAlignOf(text0), valign0 = textValignOf(tall[0] ?? text0);
  const ALIGNS = [["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight]] as const;
  const VALIGNS = [["top", tr("Text at the top"), AlignVerticalJustifyStart], ["middle", tr("Text in the middle"), AlignVerticalJustifyCenter],
    ["bottom", tr("Text at the bottom"), AlignVerticalJustifyEnd]] as const;
  const AlignIcon = ALIGNS.find(([a]) => a === align0)?.[1] ?? AlignLeft;
  const alignCls = (on: boolean) => `flex h-9 flex-1 items-center justify-center rounded-md sm:h-8 ${on ? "bg-brand-50 text-brand-700" : "hover:bg-slate-100"}`;
  // Like the style buttons, these keep the text field you're typing in.
  const alignRows = (
    <>
      <div className="flex items-center gap-1" role="group" aria-label={tr("Text alignment")}>
        {ALIGNS.map(([a, Icon]) => (
          <button key={a} type="button" title={tr("Align text {a}", { a: tr(a) })} aria-label={tr("Align text {a}", { a: tr(a) })} aria-pressed={cellStyles ? cellStyles.every((s) => s.align === a) : texts.every((s) => textAlignOf(s) === a)}
            onMouseDown={(e) => e.preventDefault()} onClick={() => (cellStyles ? setCells({ align: a }) : setText({ align: a }))} className={alignCls(align0 === a)}>
            <Icon size={16} />
          </button>
        ))}
      </div>
      {tall.length > 0 && (
        <div className="flex items-center gap-1" role="group" aria-label={tr("Text alignment")}>
          {VALIGNS.map(([v, l, Icon]) => (
            <button key={v} type="button" title={l} aria-label={l} aria-pressed={tall.every((s) => textValignOf(s) === v)}
              onMouseDown={(e) => e.preventDefault()} onClick={() => api.updateMany(tall.map((s) => ({ id: s.id, patch: { valign: v } })))} className={alignCls(valign0 === v)}>
              <Icon size={16} />
            </button>
          ))}
        </div>
      )}
    </>
  );
  const STYLES: { key: keyof TextStyle; label: string; keys: string; Icon: typeof Bold }[] = [
    { key: "bold", label: tr("Bold"), keys: "Ctrl+B", Icon: Bold },
    { key: "italic", label: tr("Italic"), keys: "Ctrl+I", Icon: Italic },
    { key: "underline", label: tr("Underline"), keys: "Ctrl+U", Icon: Underline },
    { key: "strike", label: tr("Strikethrough"), keys: "Ctrl+Shift+X", Icon: Strikethrough },
  ];
  // Pressing a style button keeps the text field you're typing in, so the words stay in edit.
  const styleButtons = (cls: string, size: number) => STYLES.map(({ key, label: l, keys, Icon }) => {
    const on = cellStyles ? cellStyles.every((s) => s[key]) : texts.every((s) => s[key]);
    return (
      <button key={key} type="button" title={`${l} (${keys})`} aria-label={l} aria-pressed={on} onMouseDown={(e) => e.preventDefault()}
        onClick={() => (cellTable && cellBlock ? setCells(toggleCellStyle(cellTable, cellBlock, key)) : setText(toggleTextStyle(texts, key)))}
        className={`${cls} ${on ? "bg-brand-50 text-brand-700" : "hover:bg-slate-100"}`}>
        <Icon size={size} strokeWidth={on ? 2.6 : 2} />
      </button>
    );
  });

  const fillColors = only("sticky") ? STICKY_COLORS : SHAPE_COLORS;
  const showFill = selected.some((s) => ["sticky", "rect", "ellipse", "diamond", "frame", "wall", "shape", "topic"].includes(s.type));
  const showStroke = selected.some((s) => ["rect", "ellipse", "diamond", "text", "pen", "connector", "dimension", "area", "cloud", "symbol", "shape", "topic"].includes(s.type));
  const sw = (c: string, active: boolean, onClick: () => void) => (
    <button key={c} onClick={onClick} className={`h-6 w-6 rounded-full border ${active ? "ring-2 ring-brand-500 ring-offset-1" : "border-slate-300"}`} style={{ background: c }} title={c} />
  );
  const first = selected[0];
  // Color swatches: their HEX and RGB copy from the bar.
  const swatches = selected.filter((e) => e.meta?.swatch);
  const custom = (key: "fill" | "stroke", list: string[]) => {
    const v = first[key];
    const isCustom = v.startsWith("#") && !list.includes(v);
    return (
      <button title={tr("More colors")} onClick={() => setWheelFor((w) => (w === key ? null : key))}
        className={`h-6 w-6 rounded-full border ${isCustom || wheelFor === key ? "ring-2 ring-brand-500 ring-offset-1" : "border-slate-300"}`}
        style={{ background: isCustom ? v : "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }} />
    );
  };
  const STROKES = ["#111827", "#dc2626", "#0f8573", "#2563eb", "#db2777", "#ea580c"];
  // Text color: for every selected item that has words of its own. A text's color is its line color, so a selection of
  // only texts keeps the one row it always had.
  const inked = only("text") ? [] : selected.filter(takesTextColor);
  const TEXT_COLORS = ["#111827", "#ffffff", "#64748b", ...STROKES.slice(1)];
  const ink0 = inked[0] ? textColorOf(inked[0]) : undefined;
  // A text always has a color; "automatic" is marked only when nothing selected was given one.
  const inkAuto = inked.every((e) => e.type !== "text" && !e.textColor);
  const setInk = (c: string | undefined) => api.updateMany(inked.map((e) => ({ id: e.id, patch: textColorPatch(e, c) as Partial<BoardElement> })));
  const images = selected.filter((s): s is ImageElement => s.type === "image");
  const croppableVideo = selected.length === 1 && selected[0].type === "video" ? (selected[0] as VideoElement) : null;
  // Align / distribute: works on the selection's bounding box; connectors follow their ends, and what's inside a frame goes with it.
  const arrange = (patches: { id: string; patch: Partial<BoardElement> }[]) => api.updateMany(withFrameContents(patches, all));
  const movable = selected.filter((e) => e.type !== "connector" && !e.locked);
  const align = (mode: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom") => {
    const x1 = Math.min(...movable.map((e) => e.x)), x2 = Math.max(...movable.map((e) => e.x + e.width));
    const y1 = Math.min(...movable.map((e) => e.y)), y2 = Math.max(...movable.map((e) => e.y + e.height));
    arrange(movable.map((e) => ({
      id: e.id,
      patch: mode === "left" ? { x: x1 } : mode === "right" ? { x: x2 - e.width } : mode === "hcenter" ? { x: (x1 + x2) / 2 - e.width / 2 }
        : mode === "top" ? { y: y1 } : mode === "bottom" ? { y: y2 - e.height } : { y: (y1 + y2) / 2 - e.height / 2 },
    })));
  };
  const distribute = (axis: "x" | "y") => {
    const size = axis === "x" ? "width" : "height";
    const sorted = [...movable].sort((a, b) => a[axis] + a[size] / 2 - (b[axis] + b[size] / 2));
    const first = sorted[0], last = sorted[sorted.length - 1];
    const span = last[axis] + last[size] - first[axis];
    const gap = (span - sorted.reduce((t, e) => t + e[size], 0)) / (sorted.length - 1);
    let pos = first[axis];
    arrange(sorted.map((e) => { const patch = { [axis]: pos }; pos += e[size] + gap; return { id: e.id, patch }; }));
  };

  const isGroup = selected.length > 1 && !!first.groupId && selected.every((e) => e.groupId === first.groupId);
  const hasGroups = selected.some((e) => e.groupId);
  const group = () => setAll({ groupId: makeGroupId() });
  const ungroup = () => setAll({ groupId: undefined });
  const sep = <div className="h-6 w-px bg-slate-200" />;
  const item = "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100 disabled:opacity-40";
  const label = (t: string) => <div className="px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">{t}</div>;
  const textual = movable.filter((e) => e.text);
  // Thickness of connectors and drawn strokes (pen, pencil…): presets, and for drawings steps that keep
  // the strokes' widths relative to each other.
  const lines = selected.filter((e) => e.type === "connector" || e.type === "pen");
  const drawingsOnly = lines.length === selected.length && lines.some((e) => e.type === "pen");
  const widthOf = (e: BoardElement) => (e.type === "pen" ? (e as PenElement).strokeWidth : e.weight ?? 2);
  const setWidths = (w: (e: BoardElement) => number) =>
    api.updateMany(lines.map((e) => ({ id: e.id, patch: (e.type === "pen" ? { strokeWidth: w(e) } : { weight: w(e) }) as Partial<BoardElement> })));
  const step = (k: number) => setWidths((e) => Math.min(40, Math.max(0.5, Math.round(widthOf(e) * k * 4) / 4)));
  const thickness = (steps: boolean) => (<>
    {label(tr("Thickness"))}
    <div className="flex gap-1 px-2">
      {LINE_WEIGHTS.map(({ weight, label: l }) => (
        <button key={weight} title={tr("{l} line", { l: tr(l) })} aria-label={tr("{l} line", { l: tr(l) })} onClick={() => setWidths(() => weight)}
          className={`flex h-9 w-9 items-center justify-center rounded-md ${lines.every((e) => widthOf(e) === weight) ? "bg-brand-50 text-brand-700 ring-1 ring-brand-500" : "hover:bg-slate-100"}`}>
          <svg width="24" height="20" viewBox="0 0 24 20"><path d="M5 10 H19" stroke="currentColor" strokeWidth={Math.min(weight, 8) * 0.8 + 0.6} strokeLinecap="round" /></svg>
        </button>
      ))}
    </div>
    {steps && (
      <div className="flex gap-1 px-1 pt-1">
        <button className={item} title={tr("Make every selected line a little thinner")} onClick={() => step(0.75)}><Minus size={15} />{" "}{tr("Thinner")}</button>
        <button className={item} title={tr("Make every selected line a little thicker")} onClick={() => step(4 / 3)}><Plus size={15} />{" "}{tr("Thicker")}</button>
      </div>
    )}
  </>);

  return (
    <div ref={barRef} className="group absolute left-3 top-16 z-10 flex flex-wrap items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-1.5 py-1.5 shadow-lg sm:flex-nowrap">
      {onSelect && types.size > 1 && (
        <>
          <Drop id="filter" open={open} setOpen={setOpen} title={tr("Filter the selection by type")}
            trigger={<span className="flex items-center gap-1 text-sm"><Filter size={15} /><span className="tabular-nums">{selected.length}</span></span>}>
            <div className="w-56 p-1">
              {label(tr("Keep only"))}
              {[...types].map((t) => ({ t, n: selected.filter((e) => e.type === t).length })).sort((a, b) => b.n - a.n).map(({ t, n }) => (
                <button key={t} className={item} onClick={() => { setOpen(null); onSelect(selected.filter((e) => e.type === t).map((e) => e.id)); }}>
                  <span className="flex-1">{tr(TYPE_NAMES[t] ?? t)}</span><span className="tabular-nums text-slate-400">{n}</span>
                </button>
              ))}
            </div>
          </Drop>
          {sep}
        </>
      )}
      {swatches.length > 0 && swatches.length === selected.length && (
        <>
          {(["hex", "rgb"] as const).map((k) => {
            const values = swatches.map((e) => { const rgb = rgbOf(e.fill) ?? e.meta!.swatch!.rgb; return k === "hex" ? hexText(e.fill) : rgbText(rgb); });
            const text = values.join("\n");
            return (
              <button key={k} className="flex max-w-[11rem] items-center gap-1.5 rounded-md px-2 py-1 font-mono text-xs hover:bg-slate-100"
                title={tr("Copy {v0}", { v0: values.length > 1 ? tr("{n} {k} values", { n: values.length, k: k.toUpperCase() }) : text })}
                onClick={async () => { if (await copyText(text)) { setCopied(k); setTimeout(() => setCopied((c) => (c === k ? null : c)), 1500); } }}>
                {copied === k ? <Check size={13} className="shrink-0 text-brand-600" /> : <Copy size={13} className="shrink-0 text-slate-400" />}
                <span className="truncate">{copied === k ? tr("Copied") : values.length > 1 ? `${values.length} × ${k.toUpperCase()}` : values[0]}</span>
              </button>
            );
          })}
          {sep}
        </>
      )}
      {(showFill || showStroke || inked.length > 0 || !only("connector")) && (
        <Drop id="color" open={open} setOpen={setOpen} title={tr("Color and transparency")}
          trigger={<span className="relative block h-5 w-5 rounded-full border border-slate-300" style={{ background: showFill ? first.fill : "transparent", boxShadow: showStroke ? `inset 0 0 0 3px ${first.stroke}` : undefined }} />}>
          <div className="w-64 space-y-1 p-1">
            {showFill && (<>{label(tr("Fill"))}<div className="flex flex-wrap items-center gap-1.5 px-2">{fillColors.map((c) => sw(c, first.fill === c, () => setAll({ fill: c })))}{custom("fill", fillColors)}</div></>)}
            {showStroke && (<>{label(only("text") ? tr("Text color") : tr("Line color"))}<div className="flex flex-wrap items-center gap-1.5 px-2">{STROKES.map((c) => sw(c, first.stroke === c, () => setAll({ stroke: c })))}{custom("stroke", STROKES)}</div></>)}
            {inked.length > 0 && (<>{label(tr("Text color"))}
              <div className="flex flex-wrap items-center gap-1.5 px-2" data-testid="text-colors">
                <button title={tr("Automatic text color")} aria-label={tr("Automatic text color")} onClick={() => setInk(undefined)}
                  className={`relative h-6 w-6 overflow-hidden rounded-full border bg-white ${inkAuto ? "ring-2 ring-brand-500 ring-offset-1" : "border-slate-300"}`}>
                  <span className="absolute left-1/2 top-[-2px] h-[28px] w-[1.5px] -translate-x-1/2 rotate-45 bg-red-500" />
                </button>
                {TEXT_COLORS.map((c) => sw(c, !inkAuto && ink0 === c, () => setInk(c)))}
                <button title={tr("More colors")} onClick={() => setWheelFor((w) => (w === "text" ? null : "text"))}
                  className={`h-6 w-6 rounded-full border ${(!inkAuto && !!ink0 && !TEXT_COLORS.includes(ink0)) || wheelFor === "text" ? "ring-2 ring-brand-500 ring-offset-1" : "border-slate-300"}`}
                  style={{ background: !inkAuto && ink0 && ink0.startsWith("#") && !TEXT_COLORS.includes(ink0) ? ink0 : "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }} />
              </div></>)}
            {boardColors.length > 0 && (showFill || showStroke) && (<>{label(tr("Board colors"))}
              <div className="flex flex-wrap items-center gap-1.5 px-2">
                {boardColors.map((c) => (
                  <button key={c} title={`${hexText(c)}: ${showFill ? "fill" : "line color"}${showFill && showStroke ? (" " + tr("(Shift: line color)")) : ""}`}
                    onClick={(e) => setAll(showFill && !(e.shiftKey && showStroke) ? { fill: c } : { stroke: c })}
                    className={`h-6 w-6 rounded-md border ${(showFill ? first.fill : first.stroke).toLowerCase() === c ? "ring-2 ring-brand-500 ring-offset-1" : "border-slate-300"}`}
                    style={{ background: c }} />
                ))}
              </div></>)}
            {wheelFor === "text"
              ? inked.length > 0 && <div className="px-2 pt-2"><ColorWheel value={ink0?.startsWith("#") ? ink0 : "#111827"} onChange={setInk} /></div>
              : wheelFor && <div className="px-2 pt-2"><ColorWheel value={first[wheelFor].startsWith("#") ? first[wheelFor] : "#111827"} onChange={(c) => setAll({ [wheelFor]: c })} /></div>}
            {drawingsOnly && thickness(true)}
            {!only("connector") && (<>{label(tr("Transparency"))}
              <label className="flex items-center gap-2 px-2 pb-1 text-xs text-slate-500">
                <input type="range" min={5} max={100} step={5} className="flex-1" value={Math.round((first.opacity ?? 1) * 100)}
                  onChange={(e) => setAll({ opacity: Number(e.target.value) / 100 })} />
                <span className="w-9 text-right tabular-nums">{Math.round((first.opacity ?? 1) * 100)}%</span>
              </label></>)}
          </div>
        </Drop>
      )}
      {hasText && (
        <Drop id="text" open={open} setOpen={setOpen} title={sizable ? tr("Text: font, size, style and alignment") : tr("Text: font, style and alignment")}
          trigger={<span className="flex items-center gap-1 text-sm"><span style={{ fontFamily: fontFamily(text0.font) }} className="font-semibold">{tr("Aa")}</span>{sizable && <span className="tabular-nums text-slate-500">{text0.fontSize ?? 16}</span>}</span>}>
          <div className="w-60 space-y-2 p-2">
            <div className="flex items-center gap-2">
              <select className="input min-w-0 flex-1 py-1 text-sm" value={text0.font ?? "sans"} title={tr("Font")} style={{ fontFamily: fontFamily(text0.font) }} onChange={(e) => setText({ font: e.target.value })}>
                {FONTS.map((f) => <option key={f.id} value={f.id} style={{ fontFamily: f.family }}>{tr(f.name)}</option>)}
              </select>
              {sizable && (
                <select className="input w-20 py-1 text-sm" value={text0.fontSize ?? 16} onChange={(e) => setText({ fontSize: Number(e.target.value) })} title={tr("Font size")}>
                  {/* Resizing a sticky note or text scales its size, so list that size too when it isn't one of the presets. */}
                  {[...new Set([12, 14, 16, 18, 24, 32, 48, 64, text0.fontSize ?? 16])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              )}
            </div>
            {/* On a computer the styles sit on the bar itself; on a phone, where the bar is short of room, they're here. */}
            <div className="flex items-center gap-1 sm:hidden">{styleButtons("flex h-9 flex-1 items-center justify-center rounded-md", 17)}</div>
            {/* So is the alignment, which has its own button on a computer's bar. */}
            <div className="space-y-2 sm:hidden">{alignRows}</div>
          </div>
        </Drop>
      )}
      {hasText && <div className="hidden items-center gap-0.5 sm:flex">{styleButtons("flex h-8 w-8 items-center justify-center rounded-md", 16)}</div>}
      {hasText && (
        <div className="hidden sm:block">
          <Drop id="align" open={open} setOpen={setOpen} title={tr("Text alignment")} keepFocus trigger={<AlignIcon size={16} />}>
            <div className="w-36 space-y-1 p-2">{alignRows}</div>
          </Drop>
        </div>
      )}
      {only("connector") && (
        <Drop id="line" open={open} setOpen={setOpen} title={tr("Line style")}
          trigger={<svg width="22" height="18" viewBox="0 0 22 22"><path d={CONNECTOR_PATHS[(first as ConnectorElement).style ?? "straight"]} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}>
          <div className="w-56 p-1">
            {label(tr("Shape"))}
            <div className="flex gap-1 px-2">
              {([["straight", tr("Straight")], ["curved", tr("Curved")], ["elbow", tr("Angled")]] as [ConnectorStyle, string][]).map(([id, l]) => (
                <button key={id} title={tr("{l} connector", { l })} onClick={() => setAll({ style: id } as Partial<BoardElement>)}
                  className={`rounded-md p-1 ${((first as ConnectorElement).style ?? "straight") === id ? "bg-brand-50 text-brand-700 ring-1 ring-brand-500" : "hover:bg-slate-100"}`}>
                  <svg width="20" height="20" viewBox="0 0 22 22"><path d={CONNECTOR_PATHS[id]} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
              ))}
            </div>
            {label(tr("Pattern"))}
            <div className="flex gap-1 px-2">
              {([["solid", tr("Solid line"), undefined], ["dashed", tr("Dashed line"), "5 4"], ["dotted", tr("Dotted line"), "0.1 4"]] as const).map(([id, l, dash]) => (
                <button key={id} title={l} onClick={() => setAll({ pattern: id } as Partial<BoardElement>)}
                  className={`rounded-md p-1 ${((first as ConnectorElement).pattern ?? "solid") === id ? "bg-brand-50 text-brand-700 ring-1 ring-brand-500" : "hover:bg-slate-100"}`}>
                  <svg width="22" height="18" viewBox="0 0 22 18"><path d="M3 9 H19" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeDasharray={dash} /></svg>
                </button>
              ))}
            </div>
            {thickness(false)}
            <div className="mt-1 border-t border-slate-100 pt-1">
              <button className={item} title={tr("Arrow direction")} onClick={() => {
                const c = first as ConnectorElement;
                const next = c.arrowEnd && !c.arrowStart ? { arrowStart: true, arrowEnd: true } : c.arrowStart && c.arrowEnd ? { arrowStart: false, arrowEnd: false } : { arrowStart: false, arrowEnd: true };
                setAll(next as Partial<BoardElement>);
              }}><ArrowLeftRight size={15} />{" "}{tr("Change arrowheads")}</button>
            </div>
          </div>
        </Drop>
      )}
      {images.length > 0 && images.length === selected.length && (
        <Drop id="image" open={open} setOpen={setOpen} title={tr("Image: mirror, crop and quality")} trigger={<ImageIcon size={16} />}>
          <div className="w-56 p-1">
            <button className={item} title={tr("Mirror horizontally")} onClick={() => api.updateMany(images.map((i) => ({ id: i.id, patch: { flipX: !i.flipX } as Partial<BoardElement> })))}><FlipHorizontal2 size={15} />{" "}{tr("Mirror horizontally")}</button>
            <button className={item} title={tr("Mirror vertically")} onClick={() => api.updateMany(images.map((i) => ({ id: i.id, patch: { flipY: !i.flipY } as Partial<BoardElement> })))}><FlipVertical2 size={15} />{" "}{tr("Mirror vertically")}</button>
            {images.length === 1 && onCrop && <button className={item} title={tr("Crop")} onClick={() => { setOpen(null); onCrop(images[0]); }}><Crop size={15} />{" "}{tr("Crop…")}</button>}
            {onMakeGif && <button className={item} data-testid="make-gif" title={images.length > 1 ? tr("Make an animated GIF with these pictures as its frames") : tr("Make an animated GIF: this picture is the first frame, add the others")}
              onClick={() => { setOpen(null); onMakeGif(images); }}><Film size={15} />{" "}{tr("Make a GIF…")}</button>}
            {onQuality && (<>{label(tr("Quality (makes pictures lighter)"))}
              <select className="input mx-2 w-[calc(100%-1rem)] py-1 text-sm" title={tr("Image quality: makes the selected pictures smaller; new uploads use it too")}
                value="" onChange={(e) => { if (e.target.value) { onQuality(e.target.value as Quality); setOpen(null); } }}>
                <option value="">{tr("Choose…")}</option>
                {QUALITIES.map((q) => <option key={q.id} value={q.id}>{tr(q.label)}</option>)}
              </select></>)}
          </div>
        </Drop>
      )}
      {images.length === 1 && selected.length === 1 && onSwatches && (
        <button className={`flex h-8 w-8 items-center justify-center rounded-md ${swatchesOpen ? "bg-brand-50 text-brand-700" : "hover:bg-slate-100"}`}
          title={tr("Color swatches")} aria-label={tr("Color swatches")} aria-pressed={!!swatchesOpen} data-testid="image-swatches" onClick={() => { setOpen(null); onSwatches(); }}>
          <Pipette size={16} />
        </button>
      )}
      {only("card") && selected.length === 1 && (() => {
        const c = first as CardElement;
        return (
          <Drop id="card" open={open} setOpen={setOpen} title={tr("Task: status, assignee and due date")}
            trigger={<span className="text-sm">{CARD_STATUS[c.status] ? tr(CARD_STATUS[c.status].label) : tr("Task")}</span>}>
            <div className="w-60 space-y-2 p-2">
              <select className="input py-1 text-sm" value={c.status} title={tr("Status")} onChange={(e) => api.update(c.id, { status: e.target.value } as Partial<BoardElement>)}>
                {Object.entries(CARD_STATUS).map(([k, v]) => <option key={k} value={k}>{tr(v.label)}</option>)}
              </select>
              <select className="input py-1 text-sm" value={c.assignee?.id ?? ""} title={tr("Assignee")}
                onChange={(e) => {
                  const m = members.find((x) => x.id === e.target.value);
                  api.update(c.id, { assignee: m ? { id: m.id, name: m.name, color: m.color } : null } as Partial<BoardElement>);
                }}>
                <option value="">{tr("Unassigned")}</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <input type="date" className="input py-1 text-sm" value={c.due ?? ""} title={tr("Due date")} onChange={(e) => api.update(c.id, { due: e.target.value || null } as Partial<BoardElement>)} />
            </div>
          </Drop>
        );
      })()}
      {only("table") && selected.length === 1 && (() => {
        const t = first as TableElement;
        const rows = t.cells.length, cols = t.cells[0]?.length ?? 1;
        const change = (axis: "row" | "col", by: 1 | -1) => { const edit = changeTracks(t, axis, by); if (edit) api.update(t.id, edit as unknown as Partial<BoardElement>); };
        return (
          <Drop id="table" open={open} setOpen={setOpen} title={tr("Rows and columns")} trigger={<Table2 size={16} />}>
            <div className="w-52 p-1">
              <button className={item} onClick={() => change("row", 1)}>{tr("Add a row")}</button>
              <button className={item} disabled={rows <= 1} onClick={() => change("row", -1)}>{tr("Remove the last row")}</button>
              <button className={item} onClick={() => change("col", 1)}>{tr("Add a column")}</button>
              <button className={item} disabled={cols <= 1} onClick={() => change("col", -1)}>{tr("Remove the last column")}</button>
              <button className={item} disabled={!t.colWidths && !t.rowHeights} onClick={() => api.update(t.id, { colWidths: undefined, rowHeights: undefined } as Partial<BoardElement>)}>{tr("Make rows and columns even")}</button>
              {cellBlock && (
                <button className={item} onClick={() => api.update(t.id, { cells: clearCells(t.cells, cellBlock) } as Partial<BoardElement>)}>
                  {cellCount > 1 ? tr("Empty the {v0} picked cells", { v0: cellCount }) : tr("Empty the picked cell")}
                </button>
              )}
              <label className={item}><input type="checkbox" checked={t.header} onChange={(e) => api.update(t.id, { header: e.target.checked } as Partial<BoardElement>)} />{" "}{tr("Header row")}</label>
            </div>
          </Drop>
        );
      })()}
      {cellTable && cellBlock && (() => {
        // An equation for the picked cells: each one gets it over the numbers above it (or, without any, before it in its row).
        const t = cellTable;
        const kinds: [FormulaKind, string][] = [["sum", tr("Sum")], ["average", tr("Average")], ["min", tr("Smallest")], ["max", tr("Largest")], ["count", tr("Count")]];
        const targets = rangeCells(cellBlock).filter(([r, c]) => formulaFor(t.cells, r, c, "sum"));
        const write = (kind: FormulaKind) => {
          const cells = t.cells.map((row) => [...row]);
          for (const [r, c] of targets) cells[r][c] = formulaFor(t.cells, r, c, kind) ?? cells[r][c];
          api.update(t.id, { cells } as Partial<BoardElement>);
          setOpen(null);
        };
        return (
          <Drop id="table-formula" open={open} setOpen={setOpen} title={tr("Equation")} trigger={<Sigma size={16} />}>
            <div className="w-56 p-1">
              {label(targets.length ? tr("Of the numbers above or before") : tr("No numbers above or before this cell"))}
              {kinds.map(([kind, name]) => (
                <button key={kind} className={item} disabled={!targets.length} onClick={() => write(kind)}>{name}</button>
              ))}
              <div className="border-t border-slate-100 px-2 pb-1 pt-2 text-xs leading-snug text-slate-500">
                {tr("Or type = in a cell to write your own, like =B2*C2 or =SUM(B2:B5).")}
              </div>
            </div>
          </Drop>
        );
      })()}
      {only("table") && selected.length === 1 && (() => {
        const t = first as TableElement;
        const current = tableDesign(t.style).id;
        // Picking a look changes how the table is drawn (and its line color), never what its cells say.
        const pick = (id: string) => api.update(t.id, applyTableStyle(t, id) as unknown as Partial<BoardElement>);
        const ring = (id: string) => (current === id ? "ring-2 ring-brand-500 ring-offset-1" : "ring-1 ring-slate-200 hover:ring-slate-400");
        return (
          <Drop id="table-style" open={open} setOpen={setOpen} title={tr("Table style")} trigger={<SwatchBook size={16} />}>
            <div className="w-[19rem] p-1.5">
              {label(tr("Table style"))}
              <div className="grid grid-cols-3 gap-x-2 gap-y-1.5 px-1 pb-1">
                {TABLE_STYLES.filter((st) => st.group === "design").map((st) => (
                  <button key={st.id} title={tr(st.label)} aria-pressed={current === st.id} onClick={() => pick(st.id)} className="group/st text-center">
                    <div className={`overflow-hidden rounded-md ${ring(st.id)}`}><TableStyleThumb id={st.id} dark={dark} /></div>
                    <div className={`truncate pt-1 text-[11px] ${current === st.id ? "font-medium text-slate-900" : "text-slate-500"}`}>{tr(st.label)}</div>
                  </button>
                ))}
              </div>
              {label(tr("Colored header"))}
              <div className="grid grid-cols-7 gap-1.5 px-1 pb-1.5">
                {TABLE_STYLES.filter((st) => st.group === "color").map((st) => (
                  <button key={st.id} title={tr(st.label)} aria-pressed={current === st.id} onClick={() => pick(st.id)}
                    className={`overflow-hidden rounded-md ${ring(st.id)}`}>
                    <div className="h-3" style={{ background: st.header.fill }} />
                    <div className="h-2 bg-white" /><div className="h-2" style={{ background: st.band }} />
                  </button>
                ))}
              </div>
            </div>
          </Drop>
        );
      })()}
      {only("table") && selected.length === 1 && (() => {
        const t = first as TableElement;
        const cell = tableCell && tableCell.id === t.id && t.cells[tableCell.r]?.[tableCell.c] !== undefined ? tableCell : null;
        const target = paintTarget === "header" ? (t.header ? "header" : null) : cell ? paintTarget : null;
        // With a block of cells picked, a color goes to all of them (or to every row or column the block crosses).
        const block = cellBlock ?? (cell ? { r0: cell.r, c0: cell.c, r1: cell.r, c1: cell.c } : null);
        const span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
        const where: TablePlace[] | null = target === "header" ? [{ header: true as const }] : !block ? null
          : target === "row" ? span(block.r0, block.r1).map((row) => ({ row })) : target === "col" ? span(block.c0, block.c1).map((col) => ({ col }))
          : target === "cell" ? rangeCells(block).map((c) => ({ cell: c })) : null;
        const paintAt = (w: TablePlace): TablePaint | undefined => "header" in w ? t.colors?.header : "row" in w ? t.colors?.rows?.[w.row]
          : "col" in w ? t.colors?.cols?.[w.col] : t.colors?.cells?.[w.cell.join(",")];
        // The swatch marked is the color they all share.
        const shared = (k: keyof TablePaint) => { const v = where?.map((w) => paintAt(w)?.[k]) ?? []; return v.every((x) => x === v[0]) ? v[0] : undefined; };
        const current: TablePaint | undefined = where ? { fill: shared("fill"), ink: shared("ink") } : undefined;
        const paint = (p: TablePaint) => where && api.update(t.id, { colors: where.reduce<typeof t.colors>((k, w) => withPaint(k, w, p), t.colors) ?? null } as unknown as Partial<BoardElement>);
        const many = cellCount > 1 && block;
        const none = (active: boolean, onClick: () => void, title: string) => (
          <button key="none" title={title} onClick={onClick}
            className={`relative h-6 w-6 overflow-hidden rounded-full border bg-white ${active ? "ring-2 ring-brand-500 ring-offset-1" : "border-slate-300"}`}>
            <span className="absolute left-1/2 top-[-2px] h-[28px] w-[1.5px] -translate-x-1/2 rotate-45 bg-red-500" />
          </button>
        );
        const tabs = [["header", tr("Header")],
          ["row", many && many.r1 > many.r0 ? tr("{v0} rows", { v0: many.r1 - many.r0 + 1 }) : block ? tr("Row {v0}", { v0: block.r0 + 1 }) : tr("Row")],
          ["col", many && many.c1 > many.c0 ? tr("{v0} cols", { v0: many.c1 - many.c0 + 1 }) : block ? tr("Column {v0}", { v0: block.c0 + 1 }) : tr("Column")],
          ["cell", many ? tr("{v0} cells", { v0: cellCount }) : tr("Cell")]] as const;
        return (
          <Drop id="table-colors" open={open} setOpen={setOpen} title={tr("Table colors")} trigger={<PaintBucket size={16} />}>
            <div className="w-72 p-1">
              {label(tr("Color"))}
              <div className="mx-1 mb-1 grid grid-cols-4 gap-0.5 rounded-md bg-slate-100 p-0.5 text-xs">
                {tabs.map(([k, l]) => (
                  <button key={k} disabled={k === "header" ? !t.header : !cell} onClick={() => setPaintTarget(k)}
                    className={`truncate rounded px-1 py-1 disabled:opacity-40 ${paintTarget === k ? "bg-white shadow-sm" : "hover:bg-white/60"}`}>{l}</button>
                ))}
              </div>
              {!where ? (
                <p className="px-2 py-1 text-xs text-slate-500">{paintTarget === "header" ? tr("Turn on the header row to color it.") : tr("Click a cell in the table to pick its row, column or cell.")}</p>
              ) : (<>
                <div className="px-2 pt-1 text-xs text-slate-500">{tr("Fill")}</div>
                <div className="flex flex-wrap gap-1.5 px-2 py-1">
                  {none(!current?.fill, () => paint({ fill: undefined }), tr("No fill"))}
                  {TABLE_FILLS.map((c) => sw(c, current?.fill === c, () => paint({ fill: c })))}
                </div>
                <div className="px-2 pt-1 text-xs text-slate-500">{tr("Text")}</div>
                <div className="flex flex-wrap gap-1.5 px-2 py-1">
                  {none(!current?.ink, () => paint({ ink: undefined }), tr("Automatic text color"))}
                  {TABLE_INKS.map((c) => sw(c, current?.ink === c, () => paint({ ink: c })))}
                </div>
              </>)}
              <button className={item} disabled={!t.colors && !t.style} onClick={() => api.update(t.id, { colors: null, style: undefined } as unknown as Partial<BoardElement>)}>{tr("Clear all colors")}</button>
            </div>
          </Drop>
        );
      })()}
      {onSetScale && (
        <button className="flex items-center gap-1 rounded-md px-2 py-1 text-sm hover:bg-slate-100" title={tr("Set this plan's real-world scale")} onClick={onSetScale}>
          <Scale size={16} />{" "}{tr("Scale")}
        </button>
      )}
      {sep}
      <Drop id="arrange" open={open} setOpen={setOpen} title={tr("Arrange: align, distribute and layer order")} trigger={<LayoutPanelLeft size={16} />}>
        <div className="w-56 p-1">
          {movable.length >= 2 && (<>
            {label(tr("Align"))}
            <div className="grid grid-cols-6 gap-0.5 px-1">
              {([["left", AlignStartVertical, tr("Align left")], ["hcenter", AlignCenterVertical, tr("Align centers horizontally")], ["right", AlignEndVertical, tr("Align right")],
                ["top", AlignStartHorizontal, tr("Align top")], ["vcenter", AlignCenterHorizontal, tr("Align middles vertically")], ["bottom", AlignEndHorizontal, tr("Align bottom")]] as const).map(([m, Icon, l]) => (
                <button key={m} title={l} onClick={() => align(m)} className="flex justify-center rounded-md p-1.5 hover:bg-slate-100"><Icon size={16} /></button>
              ))}
            </div>
            {movable.length >= 3 && (<>
              <button className={item} title={tr("Distribute horizontally")} onClick={() => distribute("x")}><AlignHorizontalDistributeCenter size={15} />{" "}{tr("Space evenly across")}</button>
              <button className={item} title={tr("Distribute vertically")} onClick={() => distribute("y")}><AlignVerticalDistributeCenter size={15} />{" "}{tr("Space evenly down")}</button>
            </>)}
            <div className="my-1 border-t border-slate-100" />
          </>)}
          <button className={item} title={tr("Bring to front")} onClick={front}><ArrowUpToLine size={15} />{" "}{tr("Bring to front")}</button>
          <button className={item} title={tr("Send to back")} onClick={back}><ArrowDownToLine size={15} />{" "}{tr("Send to back")}</button>
        </div>
      </Drop>
      {movable.length >= 2 && (
        <Drop id="cluster" open={open} setOpen={setOpen} title={tr("Cluster: tidy up the selection")} trigger={<LayoutGrid size={16} />}>
          <div className="w-60 p-1">
            <button className={item} onClick={() => { arrange(tidyGrid(movable)); setOpen(null); }}><Grid3x3 size={15} />{" "}{tr("Tidy into a grid")}</button>
            <button className={item} onClick={() => { arrange(clusterByColor(movable)); setOpen(null); }}><Palette size={15} />{" "}{tr("Cluster by color")}</button>
            {onAiCluster && (
              <button className={item} disabled={textual.length < 2} title={textual.length < 2 ? tr("Select at least two items with text") : undefined}
                onClick={() => { setOpen(null); onAiCluster(); }}><Sparkles size={15} className="text-violet-600" />{" "}{tr("Cluster by theme (AI)")}</button>
            )}
          </div>
        </Drop>
      )}
      {calendar && (<>
        <button className="rounded-md p-1.5 hover:bg-slate-100" title={calendar.view === "week" ? tr("Previous week") : tr("Previous month")} aria-label={tr("Previous")} onClick={() => calendar.step(-1)}><ChevronLeft size={16} /></button>
        <span className="min-w-[7.5rem] whitespace-nowrap px-1 text-center text-sm font-medium text-slate-800" aria-live="polite">{calendar.label}</span>
        <button className="rounded-md p-1.5 hover:bg-slate-100" title={calendar.view === "week" ? tr("Next week") : tr("Next month")} aria-label={tr("Next")} onClick={() => calendar.step(1)}><ChevronRight size={16} /></button>
        <button className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:border-transparent disabled:text-slate-400 disabled:hover:bg-transparent"
          disabled={calendar.showsToday} title={calendar.showsToday ? tr("Showing today") : tr("Back to today")} onClick={calendar.goToday}>{tr("Today")}</button>
        <div className="flex rounded-lg bg-slate-100 p-0.5">
          {(["month", "week"] as const).map((v) => (
            <button key={v} className={`rounded-md px-2 py-1 text-xs font-medium ${calendar.view === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`} onClick={() => calendar.setView(v)}>
              {v === "month" ? tr("Month") : tr("Week")}
            </button>
          ))}
        </div>
        <button className="rounded-md p-1.5 hover:bg-slate-100" title={tr("Agenda: what's on each day (double-click)")} aria-label={tr("Agenda")} onClick={calendar.onOpen}><ListChecks size={16} /></button>
        {sep}
      </>)}
      {embed && (<>
        <button className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm hover:bg-slate-100" onClick={embed.running ? embed.onStop : embed.onRun}
          title={embed.running ? tr("Stop this embed") : tr("Run this embed")}>
          {embed.running ? <Square size={14} /> : <Play size={14} />}
          <span>{embed.running ? tr("Stop") : tr("Run")}</span>
        </button>
        {embed.running && embed.onFull && (
          <button className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm hover:bg-slate-100" onClick={embed.onFull} title={tr("Open it full screen, to explore it")}>
            <Maximize2 size={14} />
            <span>{tr("Full screen")}</span>
          </button>
        )}
        {embed.onCode && (
          <button className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm hover:bg-slate-100" onClick={embed.onCode} title={tr("Edit the embed's code")}>
            <Code2 size={16} /> <span>{tr("Edit code")}</span>
          </button>
        )}
        {sep}
      </>)}
      {pdf && (<>
        {pdf.onToggle && (
          <button className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm hover:bg-slate-100" onClick={pdf.onToggle}
            title={pdf.expanded ? tr("Gather the pages back into one item") : pdf.pages ? tr("Lay out all {pages} pages on the board", { pages: pdf.pages }) : tr("Keep this PDF as one item that expands")}>
            {pdf.expanded ? <Layers size={16} /> : <LayoutGrid size={16} />}
            <span>{pdf.expanded ? tr("Collapse") : pdf.pages ? tr("Expand {pages} pages", { pages: pdf.pages }) : tr("Collapse")}</span>
          </button>
        )}
        {pdf.onRead && <button className="rounded-md p-1.5 hover:bg-slate-100" title={tr("Open in the PDF editor (double-click)")} aria-label={tr("Open in the PDF editor")} onClick={pdf.onRead}><FilePenLine size={16} /></button>}
        {sep}
      </>)}
      {pdfAi && (<>
        <button className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-50" disabled={pdfAi.busy} onClick={pdfAi.onSummarize}
          title={tr("Claude reads the PDF and writes a summary next to it")}>
          <Sparkles size={15} className="text-violet-600" /> <span>{pdfAi.busy ? tr("Reading the PDF…") : tr("Summarize")}</span>
        </button>
        <button className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-50" disabled={pdfAi.busy} onClick={pdfAi.onDeck}
          title={tr("Claude reads the PDF and turns it into slides you can edit and present")}>
          <Presentation size={15} className="text-violet-600" /> <span>{tr("Make slides")}</span>
        </button>
        {sep}
      </>)}
      {(selected.length >= 2 || hasGroups) && (
        isGroup || (hasGroups && selected.length === 1)
          ? <button className="rounded-md p-1.5 hover:bg-slate-100" title={tr("Ungroup (Ctrl+Shift+G)")} onClick={ungroup}><Ungroup size={16} /></button>
          : <button className="rounded-md p-1.5 hover:bg-slate-100" title={tr("Group (Ctrl+G)")} onClick={group}><GroupIcon size={16} /></button>
      )}
      {sep}
      <button className="rounded-md p-1.5 hover:bg-slate-100" title={locked ? tr("Unlock") : tr("Lock")} onClick={() => setAll({ locked: !locked })}>
        {locked ? <Unlock size={16} /> : <Lock size={16} />}
      </button>
      {onOpenModel && (
        <button className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm hover:bg-slate-100" title={tr("Turn, zoom and switch layers (double-click)")} onClick={onOpenModel}>
          <Box size={16} /><span>{tr("Open in 3D")}</span>
        </button>
      )}
      {croppableVideo && (onCrop || onVideoGif) && (
        <Drop id="video" open={open} setOpen={setOpen} title={tr("Video: crop, trim and convert to GIF")} trigger={<Clapperboard size={16} />}>
          <div className="w-56 p-1">
            {onCrop && <button className={item} title={tr("Crop and trim video")} onClick={() => { setOpen(null); onCrop(croppableVideo); }}><Crop size={15} />{" "}{tr("Crop and trim…")}</button>}
            {onVideoGif && <button className={item} data-testid="video-to-gif" title={tr("Turn a part of this video into an animated GIF")} onClick={() => { setOpen(null); onVideoGif(croppableVideo); }}><Film size={15} />{" "}{tr("Video to GIF…")}</button>}
          </div>
        </Drop>
      )}
      {google && <>
        {google.onTable && <button className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium hover:bg-slate-100" title={tr("Put a range of this spreadsheet on the board as a table")} onClick={google.onTable}><Table2 size={15} />{" "}{tr("Range as a table")}</button>}
        {google.onImage && <button className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium hover:bg-slate-100" title={tr("Copy this picture onto the board as a normal image, in place of the live Google file")} data-testid="google-as-image" onClick={google.onImage}><ImageIcon size={15} />{" "}{tr("Use as image")}</button>}
        {google.onRefresh && <button className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium hover:bg-slate-100" title={google.from ? tr("Read {range} from Google Sheets again", { range: google.from }) : tr("Refresh from Google Sheets")} onClick={google.onRefresh}><RefreshCw size={15} />{" "}{tr("Refresh")}</button>}
        <button className="rounded-md p-1.5 hover:bg-slate-100" title={tr("Open in Google")} aria-label={tr("Open in Google")} onClick={google.onOpen}><ExternalLink size={16} /></button>
      </>}
      {callCard && (
        <input data-call-card-name className="w-40 rounded-md border border-slate-200 bg-transparent px-2 py-1 text-sm outline-none focus:border-emerald-500" maxLength={60}
          value={callCard.name} placeholder={tr("Name this call")} aria-label={tr("Name this call")}
          onChange={(e) => callCard.onName(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur(); }} />
      )}
      {boardLink && <>
        {boardLink.onChange && <button className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium hover:bg-slate-100" title={tr("Change which board or frame this link opens")} onClick={boardLink.onChange}><Waypoints size={15} />{" "}{tr("Change link")}</button>}
        <button className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium hover:bg-slate-100" title={tr("Open the linked board in a tab")} onClick={boardLink.onOpen}><ExternalLink size={15} />{" "}{tr("Open board")}</button>
      </>}
      {onCopyFrameLink && <button className="rounded-md p-1.5 hover:bg-slate-100" title={tr("Copy a link to this frame, to link it from another board")} aria-label={tr("Copy a link to this frame, to link it from another board")} onClick={onCopyFrameLink}><Link2 size={16} /></button>}
      {onDownload && (downloadPictures
        ? <Drop id="download" open={open} setOpen={setOpen} title={tr("Download: choose a file format")} trigger={<Download size={16} />}>
            <DownloadMenu item={item} label={label} onDownload={(as) => { setOpen(null); onDownload(as); }} />
          </Drop>
        : <button className="rounded-md p-1.5 hover:bg-slate-100" title={tr("Download")} aria-label={tr("Download")} onClick={() => onDownload()}><Download size={16} /></button>)}
      <button className="rounded-md p-1.5 hover:bg-slate-100" title={tr("Duplicate (Ctrl+D)")} onClick={onDuplicate}><Copy size={16} /></button>
      <button className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50" title={tr("Delete")} onClick={onDelete}><Trash2 size={16} /></button>
    </div>
  );
}

let safeTopPx: number | null = null;
/** The notch's height on a phone (env(safe-area-inset-top)), read once. */
function safeAreaTop() {
  if (safeTopPx === null) {
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px)";
    document.body.appendChild(probe);
    safeTopPx = parseFloat(getComputedStyle(probe).paddingTop) || 0;
    probe.remove();
  }
  return safeTopPx;
}

const TYPE_NAMES: Partial<Record<BoardElement["type"], string>> = {
  sticky: "Sticky notes", rect: "Rectangles", ellipse: "Ellipses", diamond: "Diamonds", shape: "Shapes", text: "Text", connector: "Connectors",
  pen: "Drawings", image: "Images", frame: "Frames", dimension: "Measurements", area: "Areas", wall: "Walls", cloud: "Revision clouds",
  symbol: "Plan symbols", card: "Task cards", table: "Tables", topic: "Mind map topics", embed: "Links and embeds", video: "Videos",
  sticker: "Stickers", doc: "Documents", folder: "Folders",
};

const CONNECTOR_PATHS: Record<ConnectorStyle, string> = { straight: "M4 18 L18 4", curved: "M4 18 C12 18 10 4 18 4", elbow: "M4 18 L11 18 L11 4 L18 4" };

/** A button in the selection bar that opens a small panel underneath it. */
const EXPORT_KEY = "schema:imageExport";

/** The download menu for pictures: a file format to click, with the size and quality the converted files get. Remembers the last choice. */
function DownloadMenu({ item, label, onDownload }: { item: string; label: (t: string) => React.ReactNode; onDownload: (as: ImageExport) => void }) {
  const [choice, setChoiceRaw] = useState<ImageExport>(() => parseExport(typeof localStorage === "undefined" ? null : localStorage.getItem(EXPORT_KEY)));
  const [formats] = useState(writableFormats);
  const setChoice = (patch: Partial<ImageExport>) => {
    const next = { ...choice, ...patch };
    setChoiceRaw(next);
    try { localStorage.setItem(EXPORT_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };
  const pick = (format: ImageFormat) => { setChoice({ format }); onDownload({ ...choice, format }); };
  return (
    <div className="w-72 p-1">
      {label(tr("Download as"))}
      {IMAGE_FORMATS.filter((f) => formats.has(f.id)).map((f) => (
        <button key={f.id} className={item} title={tr(f.hint)} onClick={() => pick(f.id)}>
          <span className="w-4 shrink-0">{choice.format === f.id && <Check size={14} />}</span>
          <span className="flex min-w-0 flex-col">
            <span>{tr(f.label)}</span>
            <span className="truncate text-[11px] text-slate-400">{tr(f.hint)}</span>
          </span>
        </button>
      ))}
      <div className="mt-1 border-t border-slate-100 pt-1">
        {label(tr("Size"))}
        <select className="input mx-2 w-[calc(100%-1rem)] py-1 text-sm" title={tr("Longest side of converted pictures; smaller pictures keep their size")}
          value={choice.maxSide} onChange={(e) => setChoice({ maxSide: Number(e.target.value) })}>
          {EXPORT_SIZES.map((s) => <option key={s.value} value={s.value}>{tr(s.label)}</option>)}
        </select>
        {label(tr("Quality"))}
        <select className="input mx-2 w-[calc(100%-1rem)] py-1 text-sm" title={tr("For JPG, WebP, AVIF and PDF")}
          value={choice.quality} onChange={(e) => setChoice({ quality: Number(e.target.value) })}>
          {EXPORT_QUALITIES.map((q) => <option key={q.value} value={q.value}>{tr(q.label)}</option>)}
        </select>
        <p className="px-2 pb-1 pt-1.5 text-[11px] leading-snug text-slate-400">
          {usesQuality(choice.format) || choice.format === "png" ? tr("Converted pictures keep their crop and mirroring.") : tr("Size and quality apply to the converted formats.")}
        </p>
      </div>
    </div>
  );
}

function Drop({ id, open, setOpen, title, trigger, keepFocus, children }: {
  id: string; open: string | null; setOpen: (v: string | null) => void; title: string; trigger: React.ReactNode; children: React.ReactNode;
  /** Opening it leaves the text field you're typing in as it is. */
  keepFocus?: boolean;
}) {
  const isOpen = open === id;
  // On a computer the panel opens from its button; one that would run off the right edge of the screen moves back in.
  const panelRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el || !isOpen || !window.matchMedia("(min-width: 640px)").matches) return;
    el.style.left = "";
    const over = el.getBoundingClientRect().right - (window.innerWidth - 8);
    if (over > 0) el.style.left = `${-over}px`;
  }, [isOpen]);
  return (
    <div className="sm:relative">
      <button title={title} aria-expanded={isOpen} onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined} onClick={() => setOpen(isOpen ? null : id)}
        className={`flex h-8 items-center gap-0.5 rounded-md px-1.5 ${isOpen ? "bg-slate-100" : "hover:bg-slate-100"}`}>
        {trigger}<ChevronDown size={12} className="text-slate-400" />
      </button>
      {isOpen && (
        <div ref={panelRef} className="card m-pop absolute left-1/2 top-full z-30 mt-1 max-h-[min(70vh,var(--bar-room,70vh))] -translate-x-1/2 overflow-y-auto p-0
          group-data-[up=true]:top-auto group-data-[up=true]:bottom-full group-data-[up=true]:mb-1 group-data-[up=true]:mt-0
          sm:left-0 sm:top-10 sm:mt-0 sm:translate-x-0 sm:group-data-[up=true]:top-auto sm:group-data-[up=true]:bottom-10 sm:group-data-[up=true]:mb-0">
          {children}
        </div>
      )}
    </div>
  );
}
