"use client";

import { useEffect, useRef, useState } from "react";
import {
  MousePointer2, Hand, StickyNote, Type, Square, Spline, PenLine, Frame, ImagePlus, MessageSquarePlus, Camera,
  SquareKanban, Table2, Network, Link2, Waypoints, Shapes, Smile, FileText, FolderPlus, CalendarDays, DraftingCompass, LayoutTemplate, Minus, Plus, Puzzle,
  Search, X, ChevronDown, Box,
} from "lucide-react";
import { SHAPE_SECTIONS, SHAPE_STYLES, searchShapes, type PickerShape, type ShapeStyle } from "@/lib/board/shapes";
import { darkFill, darkOutline } from "@/lib/board/darkMode";
import { useDarkMode } from "@/components/ThemeToggle";
import type { Tool } from "./Canvas";
import type { TableSize } from "@/lib/board/types";
import { PluginMenu } from "./PluginMenu";
import { DriveMark } from "./GoogleDialog";
import { type PluginId } from "./plugins/registry";
import { localizedCategories, localizedPlugins } from "./plugins/localized";
import { tr, trn } from "@/lib/i18n";

type Item = { id: Tool; label: string; key: string; icon: typeof Square; edit?: boolean };

const TOOLS: Item[] = [
  { id: "select", label: "Select", key: "V", icon: MousePointer2 },
  { id: "hand", label: "Pan", key: "H", icon: Hand },
  { id: "sticky", label: "Sticky note", key: "N", icon: StickyNote, edit: true },
  { id: "card", label: "Task card", key: "D", icon: SquareKanban, edit: true },
  { id: "text", label: "Text", key: "T", icon: Type, edit: true },
];
const TOOLS_2: Item[] = [
  { id: "connector", label: "Connector", key: "L", icon: Spline, edit: true },
  { id: "pen", label: "Pen", key: "P", icon: PenLine, edit: true },
  { id: "frame", label: "Frame", key: "F", icon: Frame, edit: true },
];
const TOOLS_3: Item[] = [
  { id: "mindmap", label: "Mind map (Tab adds a branch, Enter a sibling)", key: "G", icon: Network, edit: true },
];

const TABLE_MAX = { rows: 40, cols: 20 };
/** The grid picker shows one spare row and column past the pick, so it grows as you go, up to this. */
const GRID_MAX = { rows: 12, cols: 10 };

/** Pick a table's rows and columns: point at the grid (it grows toward the edge) or step them one at a time. */
function TablePicker({ size, onChange, onPick }: { size: TableSize; onChange: (s: TableSize) => void; onPick: (s: TableSize) => void }) {
  const [hover, setHover] = useState<TableSize | null>(null);
  const shown = hover ?? size;
  const gridRows = Math.min(GRID_MAX.rows, Math.max(5, shown.rows + 1));
  const gridCols = Math.min(GRID_MAX.cols, Math.max(5, shown.cols + 1));
  const step = (k: keyof TableSize, d: number) =>
    onChange({ ...size, [k]: Math.min(TABLE_MAX[k], Math.max(1, size[k] + d)) });
  const stepper = (k: keyof TableSize, label: string) => (
    <div className="flex items-center justify-between gap-2 text-sm text-slate-700">
      <span>{tr(label)}</span>
      <div className="flex items-center gap-1">
        <button className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
          title={k === "rows" ? tr("Fewer rows") : tr("Fewer columns")} disabled={size[k] <= 1} onClick={() => step(k, -1)}><Minus size={14} /></button>
        <span className="w-7 text-center tabular-nums" data-testid={`table-${k}`}>{size[k]}</span>
        <button className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
          title={k === "rows" ? tr("More rows") : tr("More columns")} disabled={size[k] >= TABLE_MAX[k]} onClick={() => step(k, 1)}><Plus size={14} /></button>
      </div>
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="text-center text-xs font-medium text-slate-500">
        {trn(shown.rows, "{n} row", "{n} rows")} × {trn(shown.cols, "{n} column", "{n} columns")}
      </div>
      <div className="mx-auto grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${gridCols}, 1.1rem)` }} onPointerLeave={() => setHover(null)}>
        {Array.from({ length: gridRows * gridCols }, (_, i) => {
          const r = Math.floor(i / gridCols) + 1, c = (i % gridCols) + 1;
          const on = r <= shown.rows && c <= shown.cols;
          return (
            <button key={i} aria-label={tr("{r} by {c} table", { r, c })}
              className={`h-[1.1rem] w-[1.1rem] rounded-[3px] border ${on ? "border-brand-600 bg-brand-600/25" : "border-slate-300 bg-white"}`}
              onPointerEnter={(e) => { if (e.pointerType === "mouse") setHover({ rows: r, cols: c }); }}
              onClick={() => onPick({ rows: r, cols: c })} />
          );
        })}
      </div>
      {stepper("rows", tr("Rows"))}
      {stepper("cols", tr("Columns"))}
      <button className="btn-primary justify-center py-1.5 text-sm" onClick={() => onPick(size)}>{tr("Place a {rows} × {cols} table", { rows: size.rows, cols: size.cols })}</button>
    </div>
  );
}

/** A shape as the picker draws it: its usual proportions, in the colors it will be put down in. */
function ShapeIcon({ s, style, dark }: { s: PickerShape; style: ShapeStyle; dark: boolean }) {
  const [sw, sh] = s.tool === "shape" ? s.def.size ?? [160, 120] : s.size;
  const BW = 26, BH = 21;
  const k = Math.min(BW / sw, BH / sh);
  const w = sw * k, h = sh * k;
  const path = s.tool === "shape" ? s.def.path : s.path;
  const open = s.tool === "shape" && s.def.open;
  const solid = s.tool === "shape" ? s.def.solid : undefined;
  const lines = s.tool === "shape" ? s.def.lines : undefined;
  const fill = dark ? darkFill(style.fill) : style.fill, stroke = dark ? darkOutline(style.stroke) : style.stroke;
  return (
    <svg width="30" height="25" viewBox={`${-(30 - w) / 2} ${-(25 - h) / 2} 30 25`} aria-hidden>
      <path d={path(w, h)} fill={open ? "none" : fill} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      {lines && <path d={lines(w, h)} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />}
      {solid && <path d={solid(w, h)} fill={stroke} />}
    </svg>
  );
}

/** The shapes panel: search, the colors new shapes come in, and the basic and flowchart sets. */
function ShapePanel({ tool, placingShape, style, setStyle, onPick }: {
  tool: Tool; placingShape: string; style: ShapeStyle; setStyle: (s: ShapeStyle) => void; onPick: (s: PickerShape) => void;
}) {
  const dark = useDarkMode();
  const [q, setQ] = useState("");
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  // Ready to type on a computer; on a phone the keyboard would cover the shapes, so wait for a tap.
  useEffect(() => { if (window.matchMedia?.("(pointer: fine)").matches) inputRef.current?.focus(); }, []);
  const found = q.trim() ? searchShapes(q, tr) : null;
  const active = (s: PickerShape) => s.tool === "shape" ? tool === "shape" && placingShape === s.id : tool === s.tool;
  const grid = (list: PickerShape[]) => (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(2.6rem,1fr))] gap-0.5">
      {list.map((s, i) => (
        <button key={`${s.name}-${i}`} title={tr(s.name)} aria-label={tr(s.name)}
          className={`flex h-10 items-center justify-center rounded-lg transition ${active(s) ? "bg-brand-50 ring-2 ring-brand-600" : "hover:bg-slate-100"}`}
          onClick={() => onPick(s)}>
          <ShapeIcon s={s} style={style} dark={dark} />
        </button>
      ))}
    </div>
  );
  return (
    <div className="flex min-h-0 flex-col gap-2">
      <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 focus-within:border-brand-500">
        <Search size={14} className="shrink-0 text-slate-400" />
        <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search shapes")} aria-label={tr("Search shapes")}
          className="min-w-0 flex-1 bg-transparent text-base outline-none sm:text-sm"
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter" && found?.length) onPick(found[0]);
            if (e.key === "Escape") { if (q) setQ(""); else (e.target as HTMLInputElement).blur(); }
          }} />
        {q && <button title={tr("Clear")} className="text-slate-400 hover:text-slate-600" onClick={() => setQ("")}><X size={14} /></button>}
      </label>
      <div className="flex items-center justify-between gap-1 px-0.5" role="radiogroup" aria-label={tr("Shape colors")}>
        {SHAPE_STYLES.map((c) => {
          const on = c.fill === style.fill && c.stroke === style.stroke;
          return (
            <button key={c.name} role="radio" aria-checked={on} title={tr("{name} shapes", { name: tr(c.name) })} onClick={() => setStyle({ fill: c.fill, stroke: c.stroke })}
              className={`h-[1.4rem] w-[1.4rem] shrink-0 rounded-full border-2 transition ${on ? "ring-2 ring-brand-600 ring-offset-1 ring-offset-white" : "hover:scale-110"}`}
              style={{ background: dark ? darkFill(c.fill) : c.fill, borderColor: dark ? darkOutline(c.stroke) : c.stroke }} />
          );
        })}
      </div>
      <div className="-mx-1 min-h-0 overflow-y-auto overscroll-contain px-1 pb-1" data-testid="shape-list">
        {found
          ? found.length ? grid(found) : <p className="py-3 text-center text-xs text-slate-400">{tr("No shapes match “{v0}”.", { v0: q.trim() })}</p>
          : SHAPE_SECTIONS.map((sec) => (
            <section key={sec.id} className="mb-1">
              <button className="flex w-full items-center justify-between rounded-md px-1 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 hover:text-slate-700"
                aria-expanded={!closed[sec.id]} onClick={() => setClosed((c) => ({ ...c, [sec.id]: !c[sec.id] }))}>
                {tr(sec.name)}
                <ChevronDown size={14} className={`transition ${closed[sec.id] ? "-rotate-90" : ""}`} />
              </button>
              {!closed[sec.id] && grid(sec.shapes)}
            </section>
          ))}
      </div>
    </div>
  );
}

export function Toolbar({
  tool, setTool, canEdit, canComment, onImage, onModel, onEmbed, onBoardLink, onGoogle, placingShape, setPlacingShape, shapeStyle, setShapeStyle, tableSize, setTableSize, onStickers, stickersOpen, onDoc, onFolder, onCalendar, onArch, archOpen, onTemplates,
  plugin, onPlugin, plugins, browseHref, pinned, onPin, onClosePlugin,
}: {
  tool: Tool; setTool: (t: Tool) => void; canEdit: boolean; canComment: boolean; onImage: () => void; onModel?: () => void; onEmbed: () => void; onGoogle?: () => void;
  /** Links another board of the workspace (members only). */
  onBoardLink?: () => void;
  placingShape: string; setPlacingShape: (s: string) => void; shapeStyle: ShapeStyle; setShapeStyle: (s: ShapeStyle) => void; tableSize: TableSize; setTableSize: (s: TableSize) => void; onStickers?: () => void; stickersOpen?: boolean; onDoc?: () => void; onFolder?: () => void; onCalendar?: () => void;
  onArch?: () => void; archOpen?: boolean; onTemplates?: () => void;
  /** The open plug-in and opening one from the Plug-ins menu; left out, the toolbar has no Plug-ins button. */
  plugin?: PluginId | null; onPlugin?: (id: PluginId) => void;
  /** The plug-ins the workspace has added (all when left out), and its plug-in marketplace. */
  plugins?: PluginId[]; browseHref?: string | null;
  /** The plug-ins the person pinned (null when they can't pin), pinning or unpinning one, and closing the open one. */
  pinned?: PluginId[] | null; onPin?: (id: PluginId, pin: boolean) => void; onClosePlugin?: () => void;
}) {
  const [shapesOpen, setShapesOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [pluginsOpen, setPluginsOpen] = useState(false);
  const pluginsBtnRef = useRef<HTMLButtonElement>(null);
  const tableBtnRef = useRef<HTMLButtonElement>(null);
  const btn = (active: boolean) =>
    `flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition active:scale-90 ${active ? "bg-brand-600 text-white" : "text-slate-700 hover:bg-slate-100"}`;
  const render = (items: Item[]) => items.filter((t) => !t.edit || canEdit).map((t) => (
    <button key={t.id} className={btn(tool === t.id || (t.id === "pen" && tool === "eraser"))} title={`${tr(t.label)}${t.key ? ` (${t.key})` : ""}`} onClick={() => { setTool(t.id); setShapesOpen(false); setTableOpen(false); setPluginsOpen(false); }}>
      <t.icon size={18} />
    </button>
  ));
  const shapeActive = tool === "rect" || tool === "ellipse" || tool === "diamond" || tool === "shape";

  // On phones the bar is one scrolling row. Fade the edge that has more tools behind it, and now and then
  // nudge the row sideways so it's clear it scrolls (until the person scrolls it themselves).
  const barRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const horizontal = () => getComputedStyle(el).flexDirection === "row";
    const measure = () => {
      const more = horizontal() && el.scrollWidth - el.clientWidth > 4;
      const next = { start: more && el.scrollLeft > 4, end: more && el.scrollLeft < el.scrollWidth - el.clientWidth - 4 };
      setEdges((o) => (o.start === next.start && o.end === next.end ? o : next));
    };
    let nudging = false, scrolledByHand = false, nudges = 0;
    const onScroll = () => { if (!nudging) scrolledByHand = true; measure(); };
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const nudge = () => {
      if (reduced || scrolledByHand || nudges >= 4 || document.hidden) return;
      if (!horizontal() || el.scrollLeft > 4 || el.scrollWidth - el.clientWidth < 24) return;
      nudges++;
      nudging = true;
      el.scrollTo({ left: Math.min(64, el.scrollWidth - el.clientWidth), behavior: "smooth" });
      timers.push(setTimeout(() => el.scrollTo({ left: 0, behavior: "smooth" }), 550));
      timers.push(setTimeout(() => { nudging = false; measure(); }, 1300));
    };
    timers.push(setTimeout(nudge, 1500));
    const every = setInterval(nudge, 45_000);
    measure();
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => { el.removeEventListener("scroll", onScroll); ro.disconnect(); clearInterval(every); timers.forEach(clearTimeout); };
  }, []);
  // A tap anywhere else folds the shapes panel away.
  const panelRef = useRef<HTMLDivElement>(null);
  const shapesBtnRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!shapesOpen && !tableOpen && !pluginsOpen) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || shapesBtnRef.current?.contains(t) || tableBtnRef.current?.contains(t) || pluginsBtnRef.current?.contains(t)) return;
      setShapesOpen(false);
      setTableOpen(false);
      setPluginsOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [shapesOpen, tableOpen, pluginsOpen]);
  const fade = edges.start && edges.end ? "linear-gradient(to right, transparent, #000 28px, #000 calc(100% - 28px), transparent)"
    : edges.end ? "linear-gradient(to right, #000 calc(100% - 28px), transparent)"
    : edges.start ? "linear-gradient(to right, transparent, #000 28px)" : undefined;

  return (
    <>
    <div ref={barRef} data-tour="toolbar" style={fade ? { maskImage: fade, WebkitMaskImage: fade } : undefined} className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] z-10 flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg [scrollbar-width:none] sm:bottom-[4.25rem] sm:right-auto sm:top-[4.25rem] sm:my-auto sm:h-fit sm:max-h-[calc(100%-8.5rem)] sm:flex-col sm:overflow-y-auto sm:overflow-x-hidden">
      {render(TOOLS)}
      {canEdit && (
        <div className="relative">
          <button ref={shapesBtnRef} className={btn(shapeActive || shapesOpen)} title={tr("Shapes (R rectangle, O ellipse)")} onClick={() => { setShapesOpen((o) => !o); setTableOpen(false); setPluginsOpen(false); }}>
            <Shapes size={18} />
          </button>
        </div>
      )}
      {render(TOOLS_2)}
      {canEdit && (
        <button ref={tableBtnRef} className={btn(tool === "table" || tableOpen)} title={tr("Table: pick rows and columns")}
          onClick={() => { setTableOpen((o) => !o); setShapesOpen(false); setPluginsOpen(false); setTool("table"); }}>
          <Table2 size={18} />
        </button>
      )}
      {render(TOOLS_3)}
      {canEdit && (
        <>
          <button className={btn(false)} title={tr("New document")} onClick={onDoc}><FileText size={18} /></button>
          {onFolder && <button className={btn(false)} title={tr("New folder: files people can open and download")} onClick={onFolder}><FolderPlus size={18} /></button>}
          {onCalendar && <button className={btn(false)} title={tr("New calendar: drop notes and task cards on its days")} onClick={onCalendar}><CalendarDays size={18} /></button>}
          <button className={btn(!!stickersOpen)} title={tr("Stickers, emojis and GIFs")} onClick={onStickers}><Smile size={18} /></button>
          <button className={btn(false)} title={tr("Images, PDFs, videos and 3D models")} onClick={onImage}><ImagePlus size={18} /></button>
          {onModel && <button className={btn(false)} title={tr("3D model: Rhino, glTF, OBJ, FBX, IFC, STL…")} data-tool="model" onClick={onModel}><Box size={18} /></button>}
          <button className={btn(tool === "snip")} data-testid="tool-snip" title={tr("Screenshot: drag an area, or click an item, a frame or empty space for the whole view")}
            onClick={() => setTool(tool === "snip" ? "select" : "snip")}><Camera size={18} /></button>
          <button className={btn(false)} title={tr("Embed a link, a video, a Claude artifact or interactive HTML (or paste a URL)")} onClick={onEmbed}><Link2 size={18} /></button>
          {onBoardLink && <button className={btn(false)} title={tr("Link another board: a card that opens it")} aria-label={tr("Link another board: a card that opens it")} data-testid="tool-board-link" onClick={onBoardLink}><Waypoints size={18} /></button>}
          {onGoogle && <button className={btn(false)} title={tr("Google Docs, Sheets, Slides and Drive files")} aria-label={tr("Google Docs, Sheets, Slides and Drive files")} data-testid="tool-google" onClick={onGoogle}><DriveMark /></button>}
          {onTemplates && <button className={btn(false)} title={tr("Templates")} data-tour="templates" onClick={onTemplates}><LayoutTemplate size={18} /></button>}
          {onPlugin && (
            <button ref={pluginsBtnRef} className={btn(pluginsOpen || !!plugin)} title={tr("Plug-ins: tracing paper, site analysis, movies…")} aria-expanded={pluginsOpen} data-tour="plugins"
              onClick={() => { setPluginsOpen((o) => !o); setShapesOpen(false); setTableOpen(false); }}>
              <Puzzle size={18} />
            </button>
          )}
          {/* Pinned plug-ins sit right after the menu, one tap to open or close. */}
          {onPlugin && (pinned ?? []).map((id) => localizedPlugins().find((x) => x.id === id)!).map((pl) => (
            <button key={pl.id} className={btn(plugin === pl.id)} title={tr("{name} (pinned)", { name: pl.name })} aria-pressed={plugin === pl.id} data-pinned-plugin={pl.id}
              onClick={() => {
                setShapesOpen(false); setTableOpen(false); setPluginsOpen(false);
                if (plugin === pl.id && onClosePlugin) onClosePlugin(); else onPlugin(pl.id);
              }}>
              <pl.icon size={18} />
            </button>
          ))}
        </>
      )}
      {onArch && (
        <button className={`${btn(!!archOpen)} sm:hidden`} title={tr("Plan tools")} onClick={onArch}><DraftingCompass size={18} /></button>
      )}
      {canComment && (
        <button className={btn(tool === "comment")} title={tr("Comment (C)")} onClick={() => setTool("comment")}><MessageSquarePlus size={18} /></button>
      )}
    </div>
    {/* Outside the scrolling bar: iPhone Safari clips and mis-hits fixed panels inside a scroll container,
        and at the top level it sits above the zoom bar. */}
    {canEdit && shapesOpen && (
      <div ref={panelRef} className="card m-pop m-pop-tool fixed bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+3.9rem)] left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] z-30 flex max-h-[min(30rem,calc(100dvh-10rem))] flex-col p-2 sm:bottom-auto sm:left-[4.75rem] sm:right-auto sm:top-1/2 sm:max-h-[min(36rem,calc(100dvh-9rem))] sm:w-[18.5rem] sm:-translate-y-1/2">
        <ShapePanel tool={tool} placingShape={placingShape} style={shapeStyle} setStyle={setShapeStyle}
          onPick={(s) => {
            if (s.tool === "shape") { setPlacingShape(s.id); setTool("shape"); } else setTool(s.tool);
            setShapesOpen(false);
          }} />
      </div>
    )}
    {canEdit && pluginsOpen && onPlugin && (
      <div ref={panelRef} className="card m-pop m-pop-tool fixed bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+3.9rem)] left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] z-30 max-h-[min(30rem,calc(100dvh-10rem))] overflow-y-auto p-2 sm:bottom-auto sm:left-[4.75rem] sm:right-auto sm:top-1/2 sm:max-h-[min(36rem,calc(100dvh-9rem))] sm:w-80 sm:-translate-y-1/2">
        <PluginMenu plugin={plugin ?? null} onPlugin={onPlugin} plugins={plugins} browseHref={browseHref} onClose={() => setPluginsOpen(false)}
          pinned={pinned} onPin={onPin} />
      </div>
    )}
    {canEdit && tableOpen && (
      <div ref={panelRef} className="card m-pop m-pop-tool fixed bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+3.9rem)] left-1/2 z-30 w-[17rem] -translate-x-1/2 p-3 sm:bottom-auto sm:left-[4.75rem] sm:top-1/2 sm:-translate-y-1/2 sm:translate-x-0">
        <TablePicker size={tableSize}
          onChange={(s) => { setTableSize(s); setTool("table"); }}
          onPick={(s) => { setTableSize(s); setTool("table"); setTableOpen(false); }} />
      </div>
    )}
    </>
  );
}
