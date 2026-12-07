"use client";

import { useEffect, useRef, useState } from "react";
import {
  MousePointer2, Hand, StickyNote, Type, Square, Circle, Diamond, Spline, PenLine, Frame, ImagePlus, MessageSquarePlus,
  SquareKanban, Table2, Network, Link2, Shapes, Smile, FileText, FolderPlus, DraftingCompass, LayoutTemplate, Minus, Plus,
} from "lucide-react";
import { SHAPES } from "@/lib/board/shapes";
import type { Tool } from "./Canvas";
import type { TableSize } from "@/lib/board/types";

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
      <span>{label}</span>
      <div className="flex items-center gap-1">
        <button className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
          title={`Fewer ${label.toLowerCase()}`} disabled={size[k] <= 1} onClick={() => step(k, -1)}><Minus size={14} /></button>
        <span className="w-7 text-center tabular-nums" data-testid={`table-${k}`}>{size[k]}</span>
        <button className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
          title={`More ${label.toLowerCase()}`} disabled={size[k] >= TABLE_MAX[k]} onClick={() => step(k, 1)}><Plus size={14} /></button>
      </div>
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="text-center text-xs font-medium text-slate-500">
        {shown.rows} {shown.rows === 1 ? "row" : "rows"} × {shown.cols} {shown.cols === 1 ? "column" : "columns"}
      </div>
      <div className="mx-auto grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${gridCols}, 1.1rem)` }} onPointerLeave={() => setHover(null)}>
        {Array.from({ length: gridRows * gridCols }, (_, i) => {
          const r = Math.floor(i / gridCols) + 1, c = (i % gridCols) + 1;
          const on = r <= shown.rows && c <= shown.cols;
          return (
            <button key={i} aria-label={`${r} by ${c} table`}
              className={`h-[1.1rem] w-[1.1rem] rounded-[3px] border ${on ? "border-brand-600 bg-brand-600/25" : "border-slate-300 bg-white"}`}
              onPointerEnter={(e) => { if (e.pointerType === "mouse") setHover({ rows: r, cols: c }); }}
              onClick={() => onPick({ rows: r, cols: c })} />
          );
        })}
      </div>
      {stepper("rows", "Rows")}
      {stepper("cols", "Columns")}
      <button className="btn-primary justify-center py-1.5 text-sm" onClick={() => onPick(size)}>Place a {size.rows} × {size.cols} table</button>
    </div>
  );
}

function ShapeIcon({ path }: { path: (w: number, h: number) => string }) {
  return <svg width="22" height="18" viewBox="-1 -1 24 20"><path d={path(22, 18)} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>;
}

export function Toolbar({
  tool, setTool, canEdit, canComment, onImage, onEmbed, placingShape, setPlacingShape, tableSize, setTableSize, onStickers, stickersOpen, onDoc, onFolder, onArch, archOpen, onTemplates,
}: {
  tool: Tool; setTool: (t: Tool) => void; canEdit: boolean; canComment: boolean; onImage: () => void; onEmbed: () => void;
  placingShape: string; setPlacingShape: (s: string) => void; tableSize: TableSize; setTableSize: (s: TableSize) => void; onStickers?: () => void; stickersOpen?: boolean; onDoc?: () => void; onFolder?: () => void;
  onArch?: () => void; archOpen?: boolean; onTemplates?: () => void;
}) {
  const [shapesOpen, setShapesOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const tableBtnRef = useRef<HTMLButtonElement>(null);
  const btn = (active: boolean) =>
    `flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition ${active ? "bg-brand-600 text-white" : "text-slate-700 hover:bg-slate-100"}`;
  const render = (items: Item[]) => items.filter((t) => !t.edit || canEdit).map((t) => (
    <button key={t.id} className={btn(tool === t.id || (t.id === "pen" && tool === "eraser"))} title={`${t.label}${t.key ? ` (${t.key})` : ""}`} onClick={() => { setTool(t.id); setShapesOpen(false); setTableOpen(false); }}>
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
    if (!shapesOpen && !tableOpen) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || shapesBtnRef.current?.contains(t) || tableBtnRef.current?.contains(t)) return;
      setShapesOpen(false);
      setTableOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [shapesOpen, tableOpen]);
  const fade = edges.start && edges.end ? "linear-gradient(to right, transparent, #000 28px, #000 calc(100% - 28px), transparent)"
    : edges.end ? "linear-gradient(to right, #000 calc(100% - 28px), transparent)"
    : edges.start ? "linear-gradient(to right, transparent, #000 28px)" : undefined;

  return (
    <>
    <div ref={barRef} style={fade ? { maskImage: fade, WebkitMaskImage: fade } : undefined} className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] z-10 flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg [scrollbar-width:none] sm:bottom-[4.25rem] sm:right-auto sm:top-[4.25rem] sm:my-auto sm:h-fit sm:max-h-[calc(100%-8.5rem)] sm:flex-col sm:overflow-y-auto sm:overflow-x-hidden">
      {render(TOOLS)}
      {canEdit && (
        <div className="relative">
          <button ref={shapesBtnRef} className={btn(shapeActive || shapesOpen)} title="Shapes (R rectangle, O ellipse)" onClick={() => { setShapesOpen((o) => !o); setTableOpen(false); }}>
            <Shapes size={18} />
          </button>
        </div>
      )}
      {render(TOOLS_2)}
      {canEdit && (
        <button ref={tableBtnRef} className={btn(tool === "table" || tableOpen)} title="Table: pick rows and columns"
          onClick={() => { setTableOpen((o) => !o); setShapesOpen(false); setTool("table"); }}>
          <Table2 size={18} />
        </button>
      )}
      {render(TOOLS_3)}
      {canEdit && (
        <>
          <button className={btn(false)} title="New document" onClick={onDoc}><FileText size={18} /></button>
          {onFolder && <button className={btn(false)} title="New folder: files people can open and download" onClick={onFolder}><FolderPlus size={18} /></button>}
          <button className={btn(!!stickersOpen)} title="Stickers, emojis and GIFs" onClick={onStickers}><Smile size={18} /></button>
          <button className={btn(false)} title="Images, PDFs and videos" onClick={onImage}><ImagePlus size={18} /></button>
          <button className={btn(false)} title="Embed a link, video, Figma file… (or paste a URL)" onClick={onEmbed}><Link2 size={18} /></button>
          {onTemplates && <button className={btn(false)} title="Templates" onClick={onTemplates}><LayoutTemplate size={18} /></button>}
        </>
      )}
      {onArch && (
        <button className={`${btn(!!archOpen)} sm:hidden`} title="Plan tools" onClick={onArch}><DraftingCompass size={18} /></button>
      )}
      {canComment && (
        <button className={btn(tool === "comment")} title="Comment (C)" onClick={() => setTool("comment")}><MessageSquarePlus size={18} /></button>
      )}
    </div>
    {/* Outside the scrolling bar: iPhone Safari clips and mis-hits fixed panels inside a scroll container,
        and at the top level it sits above the zoom bar. */}
    {canEdit && shapesOpen && (
      <div ref={panelRef} className="card fixed bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+3.9rem)] left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] z-30 grid grid-cols-6 gap-1 p-1.5 sm:bottom-auto sm:left-[4.75rem] sm:right-auto sm:top-1/2 sm:w-52 sm:-translate-y-1/2 sm:grid-cols-4">
        {([["rect", Square, "Rectangle"], ["ellipse", Circle, "Ellipse"], ["diamond", Diamond, "Diamond"]] as const).map(([id, Icon, name]) => (
          <button key={id} title={name} className={btn(tool === id)} onClick={() => { setTool(id); setShapesOpen(false); }}><Icon size={18} /></button>
        ))}
        {SHAPES.map((s) => (
          <button key={s.id} title={s.name} className={btn(tool === "shape" && placingShape === s.id)}
            onClick={() => { setPlacingShape(s.id); setTool("shape"); setShapesOpen(false); }}>
            <ShapeIcon path={s.path} />
          </button>
        ))}
      </div>
    )}
    {canEdit && tableOpen && (
      <div ref={panelRef} className="card fixed bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+3.9rem)] left-1/2 z-30 w-[17rem] -translate-x-1/2 p-3 sm:bottom-auto sm:left-[4.75rem] sm:top-1/2 sm:-translate-y-1/2 sm:translate-x-0">
        <TablePicker size={tableSize}
          onChange={(s) => { setTableSize(s); setTool("table"); }}
          onPick={(s) => { setTableSize(s); setTool("table"); setTableOpen(false); }} />
      </div>
    )}
    </>
  );
}
