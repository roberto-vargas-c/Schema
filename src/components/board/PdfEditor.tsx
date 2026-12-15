"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftToLine, ArrowRightToLine, FileX2, ChevronLeft, ChevronRight, Circle, Download, Eraser, Highlighter, LayoutGrid, Maximize2, Minimize2, Minus,
  MousePointer2, MoveUpRight, Pencil, Redo2, RotateCcw, RotateCw, Square, Trash2, Type, Undo2, X, ZoomIn, ZoomOut,
} from "lucide-react";
import { nanoid } from "nanoid";
import { tr } from "@/lib/i18n";
import {
  HIGHLIGHT_OPACITY, TEXT_BASELINE, TEXT_LINE, hasPdfEdits, markAt, markBounds, markSegs, movePage, movedMark, pageOrder, segsPath, sheetUnit, textLines,
  thinPoints, turnOf, turnTransform, turned, turnedSize, type MeasureText, type PdfEdits, type PdfMark, type PdfTextMark, type PdfTurn,
} from "@/lib/board/pdfEdit";

/** What the editor changes. Missing for people who can only view: they see the markup and can't add to it. */
export type PdfEditApi = {
  setMark: (page: number, mark: PdfMark) => void;
  removeMarks: (page: number, ids: string[]) => void;
  /** The pages in reading order; undefined puts every page back as in the file. */
  setOrder: (order: number[] | undefined) => void;
  setTurn: (page: number, turn: PdfTurn) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
};

/** A page of the file: its number there (from 1) and its size in points. */
export type PdfEditorPage = { n: number; w: number; h: number };

type Tool = "select" | "pen" | "highlight" | "text" | "rect" | "ellipse" | "line" | "arrow" | "eraser";

const COLORS = ["#111827", "#e5484d", "#f97316", "#facc15", "#16a34a", "#2563eb", "#9333ea", "#ffffff"];
const HIGHLIGHTS = ["#facc15", "#86efac", "#7dd3fc", "#f9a8d4", "#fdba74"];
/** Fine, medium and bold, on an A4 page (larger sheets scale them up). */
const WEIGHTS = { line: [1.5, 3, 6], highlight: [9, 15, 24], text: [11, 16, 26] };
const FONT = "Helvetica, Arial, sans-serif";

let measureCtx: CanvasRenderingContext2D | null | undefined;
const measure: MeasureText = (text, size) => {
  if (measureCtx === undefined) measureCtx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * size * 0.5;
  measureCtx.font = `100px ${FONT}`;
  return (measureCtx.measureText(text).width * size) / 100;
};

/** Where a point of the unturned page lands once the page is turned. */
function turnPoint(size: { w: number; h: number }, turn: PdfTurn, x: number, y: number): [number, number] {
  if (turn === 90) return [size.h - y, x];
  if (turn === 180) return [size.w - x, size.h - y];
  if (turn === 270) return [y, size.w - x];
  return [x, y];
}

/**
 * A PDF opened full screen: one page at a time with the pages along the bottom. Editors can mark it up (pen, highlighter, text,
 * shapes), and turn, move or delete its pages; everyone on the board sees the changes as they're made, and the download carries
 * them. Only the page being read and its neighbours are loaded, so long documents open at once.
 */
export function PdfEditor({ title, pages, whole = true, start = 1, pageSrc, render, note, onClose, onDownload, onExpand, expandLabel, edits, edit }: {
  title: string;
  pages: PdfEditorPage[];
  /** `pages` is the whole file (not one sheet of it), so its pages can be moved and deleted. */
  whole?: boolean;
  /** The page to open at, by its number in the file. */
  start?: number;
  pageSrc: (page: number) => string | undefined;
  render?: (page: number) => Promise<string>;
  /** A line under the title, such as "first 300 of 412 pages". */
  note?: string;
  onClose: () => void;
  onDownload?: () => void;
  /** Lays the pages out on the board (or gathers them back). */
  onExpand?: () => void;
  expandLabel?: string;
  edits: PdfEdits;
  edit?: PdfEditApi;
}) {
  const byNumber = useMemo(() => new Map(pages.map((p) => [p.n, p])), [pages]);
  const shown = useMemo(
    () => (whole ? pageOrder(pages.length, edits.order).map((n) => byNumber.get(n)!).filter(Boolean) : pages),
    [whole, pages, edits.order, byNumber],
  );
  const count = shown.length;
  const [cur, setCur] = useState(start);
  const lastIndex = useRef(0);
  const found = shown.findIndex((p) => p.n === cur);
  // The page being read was deleted (by someone else, or by undo): stay at the same place in the document.
  const index = found >= 0 ? found : Math.min(lastIndex.current, count - 1);
  lastIndex.current = index;
  const page = shown[index];
  const turn = turnOf(edits, page.n);

  const [rendered, setRendered] = useState<Record<number, string>>({});
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  const asked = useRef(new Set<number>());
  const srcOf = (n: number) => pageSrc(n) ?? rendered[n];
  // The page being read first, then the ones either side, so turning a page is instant.
  useEffect(() => {
    if (!render) return;
    for (const p of [shown[index], shown[index + 1], shown[index - 1]]) {
      if (!p || srcOf(p.n) || asked.current.has(p.n)) continue;
      asked.current.add(p.n);
      render(p.n).then((src) => setRendered((r) => ({ ...r, [p.n]: src })), () => setFailed((f) => ({ ...f, [p.n]: true })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, shown, render]);

  const [wide, setWide] = useState(false);
  const [zoom, setZoom] = useState(1);
  const zoomBy = (k: number) => setZoom((z) => Math.min(8, Math.max(1, Math.round(z * k * 100) / 100)));
  const [tool, setTool] = useState<Tool>("select");
  const [ink, setInk] = useState("#e5484d");
  const [glow, setGlow] = useState(HIGHLIGHTS[0]);
  const [weight, setWeight] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const marks = edits.marks[page.n] ?? NONE;
  const selectedMark = selected ? marks.find((m) => m.id === selected) : undefined;
  useEffect(() => setSelected(null), [page.n]);

  const go = (i: number) => { const p = shown[Math.min(count - 1, Math.max(0, i))]; if (p) setCur(p.n); };
  const pick = (t: Tool) => { setTool(t); if (t !== "select") setSelected(null); };
  const deleteSelected = () => { if (edit && selectedMark) { edit.removeMarks(page.n, [selectedMark.id]); setSelected(null); } };
  const isHighlighter = (m: PdfMark | undefined) => !!m && m.kind === "pen" && !!m.hl;
  const kindOfSize = (m: PdfMark | undefined): keyof typeof WEIGHTS =>
    m ? (isHighlighter(m) ? "highlight" : m.kind === "text" ? "text" : "line") : tool === "highlight" ? "highlight" : tool === "text" ? "text" : "line";
  const unit = sheetUnit(page);
  const sizeFor = (kind: keyof typeof WEIGHTS, w = weight) => Math.round(WEIGHTS[kind][w] * unit * 100) / 100;
  /** A color or weight picked in the bar: for the selected mark when there is one, and for what's drawn next. */
  const setColor = (c: string) => {
    if (selectedMark && edit) edit.setMark(page.n, { ...selectedMark, color: c });
    if (isHighlighter(selectedMark) || (!selectedMark && tool === "highlight")) setGlow(c); else setInk(c);
  };
  const setWeightTo = (w: number) => {
    setWeight(w);
    if (selectedMark && edit) edit.setMark(page.n, { ...selectedMark, size: sizeFor(kindOfSize(selectedMark), w) });
  };
  const highlighting = selectedMark ? isHighlighter(selectedMark) : tool === "highlight";
  const color = selectedMark?.color ?? (highlighting ? glow : ink);

  const order = shown.map((p) => p.n);
  const pageTools = !!edit && whole;
  const moveBy = (d: -1 | 1) => edit?.setOrder(movePage(order, index, index + d));
  const deletePage = () => {
    if (!edit || count < 2) return;
    edit.setOrder(order.filter((n) => n !== page.n));
  };
  const removed = whole && count < pages.length;

  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    const tag = (e.target as HTMLElement)?.tagName;
    // Typing a note: its own box takes the keys.
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    const k = e.key, mod = e.metaKey || e.ctrlKey, low = k.toLowerCase();
    const toolKeys: Record<string, Tool> = { v: "select", p: "pen", h: "highlight", t: "text", r: "rect", o: "ellipse", l: "line", a: "arrow", e: "eraser" };
    if (mod && low === "z" && edit) { if (e.shiftKey) edit.redo(); else edit.undo(); }
    else if (mod && low === "y" && edit) edit.redo();
    // Other shortcuts with Ctrl or ⌘ are the browser's; they don't reach the board underneath either.
    else if (mod) { e.stopImmediatePropagation(); return; }
    else if (k === "Escape") { if (selected) setSelected(null); else if (tool !== "select") setTool("select"); else onClose(); }
    else if ((k === "Delete" || k === "Backspace") && selectedMark) deleteSelected();
    else if (k === "ArrowRight" || k === "PageDown" || (k === " " && !e.shiftKey)) go(index + 1);
    else if (k === "ArrowLeft" || k === "PageUp" || (k === " " && e.shiftKey)) go(index - 1);
    else if (k === "Home") go(0);
    else if (k === "End") go(count - 1);
    else if (low === "f") setWide((w) => !w);
    else if (k === "+" || k === "=") zoomBy(1.25);
    else if (k === "-") zoomBy(0.8);
    else if (k === "0") setZoom(1);
    else if (edit && toolKeys[low]) pick(toolKeys[low]);
    // Other keys don't reach the board underneath (Delete there would remove what's selected).
    else { e.stopImmediatePropagation(); return; }
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  const tools: [Tool, typeof Pencil, string][] = [
    ["select", MousePointer2, tr("Select and move markup (V)")], ["pen", Pencil, tr("Pen (P)")], ["highlight", Highlighter, tr("Highlighter (H)")],
    ["text", Type, tr("Text (T)")], ["rect", Square, tr("Rectangle (R)")], ["ellipse", Circle, tr("Ellipse (O)")], ["line", Minus, tr("Line (L)")],
    ["arrow", MoveUpRight, tr("Arrow (A)")], ["eraser", Eraser, tr("Eraser (E)")],
  ];
  const bar = "rounded-md p-1.5 hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent";
  const changed = hasPdfEdits(edits);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white" role="dialog" aria-label={tr("{title}, page {page} of {count}", { title, page: index + 1, count })}
      onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-1 px-3 py-2">
        <div className="mr-1 min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{title}</div>
          <div className="truncate text-xs text-white/60">{tr("Page {page} of {count}", { page: index + 1, count })}{note ? ` · ${note}` : ""}</div>
        </div>
        {edit && <>
          <button className={bar} title={tr("Undo (Ctrl+Z)")} aria-label={tr("Undo")} disabled={!edit.canUndo} onClick={edit.undo}><Undo2 size={16} /></button>
          <button className={bar} title={tr("Redo (Ctrl+Shift+Z)")} aria-label={tr("Redo")} disabled={!edit.canRedo} onClick={edit.redo}><Redo2 size={16} /></button>
          <span className="mx-1 hidden h-5 w-px bg-white/15 sm:block" />
        </>}
        <button className={`${bar} hidden sm:block`} title={tr("Zoom out (-)")} aria-label={tr("Zoom out")} disabled={zoom <= 1} onClick={() => zoomBy(0.8)}><ZoomOut size={16} /></button>
        <button className="hidden min-w-11 rounded-md px-1 py-1.5 text-xs tabular-nums text-white/70 hover:bg-white/10 sm:block" title={tr("Back to the whole page (0)")} onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
        <button className={`${bar} hidden sm:block`} title={tr("Zoom in (+)")} aria-label={tr("Zoom in")} disabled={zoom >= 8} onClick={() => zoomBy(1.25)}><ZoomIn size={16} /></button>
        <button className={bar} title={wide ? tr("Fit the page (F)") : tr("Fit the width (F)")} onClick={() => setWide((w) => !w)}>
          {wide ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
        {onExpand && (
          <button className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm hover:bg-white/10" title={expandLabel} onClick={onExpand}>
            <LayoutGrid size={16} /><span className="hidden md:inline">{expandLabel}</span>
          </button>
        )}
        {onDownload && (
          <button className={bar} title={changed ? tr("Download the PDF with its markup and page changes") : tr("Download the PDF")} aria-label={tr("Download the PDF")} onClick={onDownload}>
            <Download size={16} />
          </button>
        )}
        <button className={bar} title={tr("Close (Esc)")} aria-label={tr("Close")} onClick={onClose}><X size={18} /></button>
      </div>

      {edit && (
        <div className="flex justify-center px-2 pb-2">
          <div className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl bg-white/[0.07] px-1.5 py-1" role="toolbar" aria-label={tr("Markup tools")}>
            {tools.map(([t, Icon, label]) => (
              <button key={t} title={label} aria-label={label} aria-pressed={tool === t} onClick={() => pick(t)}
                className={`shrink-0 rounded-md p-1.5 ${tool === t ? "bg-brand-500 text-white" : "hover:bg-white/10"}`}><Icon size={17} /></button>
            ))}
            <span className="mx-1 h-5 w-px shrink-0 bg-white/15" />
            {(highlighting ? HIGHLIGHTS : COLORS).map((c) => (
              <button key={c} title={tr("Color")} aria-label={tr("Color {c}", { c })} aria-pressed={color === c} onClick={() => setColor(c)}
                className={`h-6 w-6 shrink-0 rounded-full border-2 ${color === c ? "border-white" : "border-transparent"}`}>
                <span className="block h-full w-full rounded-full border border-white/25" style={{ background: c }} />
              </button>
            ))}
            <span className="mx-1 h-5 w-px shrink-0 bg-white/15" />
            {[tr("Fine"), tr("Medium"), tr("Bold")].map((label, w) => {
              const on = selectedMark ? Math.abs(selectedMark.size - sizeFor(kindOfSize(selectedMark), w)) < 0.01 : weight === w;
              return (
                <button key={w} title={label} aria-label={label} aria-pressed={on} onClick={() => setWeightTo(w)}
                  className={`grid h-7 w-7 shrink-0 place-items-center rounded-md ${on ? "bg-white/20" : "hover:bg-white/10"}`}>
                  <span className="rounded-full bg-white" style={{ width: 4 + w * 4, height: 4 + w * 4 }} />
                </button>
              );
            })}
            {selectedMark && (
              <button className={`${bar} shrink-0`} title={tr("Delete this markup (Delete)")} aria-label={tr("Delete this markup")} onClick={deleteSelected}><Trash2 size={17} /></button>
            )}
            {pageTools && <>
              <span className="mx-1 h-5 w-px shrink-0 bg-white/15" />
              <button className={`${bar} shrink-0`} title={tr("Turn the page left")} aria-label={tr("Turn the page left")} onClick={() => edit.setTurn(page.n, turned(turn, -90))}><RotateCcw size={17} /></button>
              <button className={`${bar} shrink-0`} title={tr("Turn the page right")} aria-label={tr("Turn the page right")} onClick={() => edit.setTurn(page.n, turned(turn, 90))}><RotateCw size={17} /></button>
              <button className={`${bar} shrink-0`} title={tr("Move the page earlier")} aria-label={tr("Move the page earlier")} disabled={index === 0} onClick={() => moveBy(-1)}><ArrowLeftToLine size={17} /></button>
              <button className={`${bar} shrink-0`} title={tr("Move the page later")} aria-label={tr("Move the page later")} disabled={index >= count - 1} onClick={() => moveBy(1)}><ArrowRightToLine size={17} /></button>
              <button className={`${bar} shrink-0`} title={count < 2 ? tr("A PDF keeps at least one page") : tr("Delete this page")} aria-label={tr("Delete this page")} disabled={count < 2} onClick={deletePage}><FileX2 size={17} /></button>
              {removed && (
                <button className="shrink-0 whitespace-nowrap rounded-md px-2 py-1.5 text-xs hover:bg-white/10" title={tr("Bring back the deleted pages, in the file's own order")}
                  onClick={() => edit.setOrder(undefined)}>{tr("Restore pages")}</button>
              )}
            </>}
          </div>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1">
        <Stage key={page.n} page={page} turn={turn} src={srcOf(page.n)} marks={marks} wide={wide} zoom={zoom} onZoom={zoomBy}
          tool={edit ? tool : "select"} edit={edit} selected={selected} onSelect={setSelected}
          color={highlighting ? glow : ink} lineSize={sizeFor("line")} glowSize={sizeFor("highlight")} textSize={sizeFor("text")}
          waiting={failed[page.n] || !render ? (render ? tr("This page couldn't be shown.") : tr("This page isn't ready yet. It appears once an editor opens or expands the PDF.")) : undefined} />
        {count > 1 && <>
          <button className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-slate-800/80 p-2 hover:bg-slate-700 disabled:opacity-30" title={tr("Previous page (←)")}
            disabled={index <= 0} onClick={() => go(index - 1)}><ChevronLeft size={22} /></button>
          <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-slate-800/80 p-2 hover:bg-slate-700 disabled:opacity-30" title={tr("Next page (→)")}
            disabled={index >= count - 1} onClick={() => go(index + 1)}><ChevronRight size={22} /></button>
        </>}
      </div>

      {count > 1 && <Strip shown={shown} current={page.n} edits={edits} srcOf={srcOf} onPick={setCur} />}
    </div>
  );
}

const NONE: PdfMark[] = [];

/** One mark, drawn in page points. */
const MarkArt = memo(function MarkArt({ m }: { m: PdfMark }) {
  if (m.kind === "text") {
    return (
      <text fontSize={m.size} fill={m.color} fontFamily={FONT} style={{ whiteSpace: "pre", userSelect: "none" }}>
        {textLines(m).map((line, i) => <tspan key={i} x={m.x} y={m.y + m.size * (TEXT_BASELINE + TEXT_LINE * i)}>{line}</tspan>)}
      </text>
    );
  }
  const segs = markSegs(m), hl = m.kind === "pen" && m.hl;
  return (
    <g style={hl ? { mixBlendMode: "multiply" } : undefined}>
      <path d={segsPath(segs.stroke)} fill="none" stroke={m.color} strokeWidth={m.size} strokeLinejoin="round" strokeLinecap={hl ? "butt" : "round"} opacity={hl ? HIGHLIGHT_OPACITY : 1} />
      {segs.fill && <path d={segsPath(segs.fill)} fill={m.color} />}
    </g>
  );
});

/** The page being read: its picture with the markup over it, and the drawing itself. */
function Stage({ page, turn, src, marks, wide, zoom, onZoom, tool, edit, selected, onSelect, color, lineSize, glowSize, textSize, waiting }: {
  page: PdfEditorPage; turn: PdfTurn; src?: string; marks: PdfMark[]; wide: boolean; zoom: number; onZoom: (k: number) => void;
  tool: Tool; edit?: PdfEditApi; selected: string | null; onSelect: (id: string | null) => void;
  color: string; lineSize: number; glowSize: number; textSize: number; waiting?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const art = useRef<SVGGElement>(null);
  const [room, setRoom] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const read = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Ctrl + wheel (and a trackpad pinch) zooms the page, not the browser.
  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); onZoom(e.deltaY < 0 ? 1.1 : 1 / 1.1); } };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const view = turnedSize(page, turn);
  const pad = room && room.w < 640 ? 12 : 56;
  const fit = room ? (wide ? Math.min(1400, room.w - pad * 2) / view.w : Math.min((room.w - pad * 2) / view.w, (room.h - 16) / view.h)) : 0;
  const scale = Math.max(0.01, fit * zoom);

  const [draft, setDraft] = useState<PdfMark | null>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [typing, setTyping] = useState<{ id: string | null; x: number; y: number; size: number; color: string; z: number; value: string } | null>(null);
  const live = useRef<{ kind: "draw" | "move" | "erase"; x: number; y: number; moved?: boolean } | null>(null);
  const typingRef = useRef(typing);
  typingRef.current = typing;

  const at = (e: { clientX: number; clientY: number }) => {
    const m = art.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const reach = 7 / scale;
  const erase = (p: { x: number; y: number }) => {
    const hit = markAt(marks, p.x, p.y, reach, measure);
    if (hit) edit?.removeMarks(page.n, [hit.id]);
  };
  const finishTyping = (keep = true) => {
    const t = typingRef.current;
    if (!t) return;
    typingRef.current = null;
    setTyping(null);
    if (!edit) return;
    const text = t.value.replace(/\t/g, "  ").replace(/\s+$/, "");
    if (!keep) return;
    if (!text.trim()) { if (t.id) edit.removeMarks(page.n, [t.id]); return; }
    const id = t.id ?? nanoid(10);
    edit.setMark(page.n, { id, kind: "text", x: t.x, y: t.y, text, size: t.size, color: t.color, z: t.z });
    if (tool === "select") onSelect(id);
  };
  const typeAt = (m: PdfTextMark) => { onSelect(null); setTyping({ id: m.id, x: m.x, y: m.y, size: m.size, color: m.color, z: m.z, value: m.text }); };

  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!edit || e.button !== 0) return;
    const p = at(e);
    if (!p) return;
    if (typingRef.current) { finishTyping(); if (tool === "text") return; }
    const base = { id: nanoid(10), color, z: Date.now() };
    if (tool === "select") {
      const hit = markAt(marks, p.x, p.y, reach, measure);
      onSelect(hit?.id ?? null);
      if (!hit) return;
      live.current = { kind: "move", ...p };
      setDrag({ id: hit.id, dx: 0, dy: 0 });
    } else if (tool === "eraser") {
      live.current = { kind: "erase", ...p };
      erase(p);
    } else if (tool === "text") {
      setTyping({ id: null, x: p.x, y: p.y - textSize * 0.6, size: textSize, color, z: base.z, value: "" });
      return;
    } else if (tool === "pen" || tool === "highlight") {
      live.current = { kind: "draw", ...p };
      setDraft({ ...base, kind: "pen", pts: [p.x, p.y], size: tool === "highlight" ? glowSize : lineSize, ...(tool === "highlight" && { hl: true }) });
    } else {
      live.current = { kind: "draw", ...p };
      setDraft({ ...base, kind: tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y, size: lineSize });
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const l = live.current;
    if (!l) return;
    const p = at(e);
    if (!p) return;
    if (l.kind === "erase") erase(p);
    else if (l.kind === "move") {
      if (!l.moved && Math.hypot(p.x - l.x, p.y - l.y) < 3 / scale) return;
      l.moved = true;
      setDrag((d) => d && { ...d, dx: p.x - l.x, dy: p.y - l.y });
    } else setDraft((d) => {
      if (!d) return d;
      if (d.kind === "pen") {
        // A highlighter held with Shift runs straight, like a ruler under a line of text.
        if (d.hl && e.shiftKey) return { ...d, pts: [d.pts[0], d.pts[1], p.x, d.pts[1]] };
        return { ...d, pts: [...d.pts, p.x, p.y] };
      }
      if (d.kind === "text") return d;
      let { x, y } = p;
      if (e.shiftKey) {
        const dx = x - d.x1, dy = y - d.y1;
        if (d.kind === "line" || d.kind === "arrow") {
          // Straight, or at 45°.
          const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(dx, dy);
          x = d.x1 + Math.cos(a) * len; y = d.y1 + Math.sin(a) * len;
        } else {
          const side = Math.max(Math.abs(dx), Math.abs(dy));
          x = d.x1 + Math.sign(dx || 1) * side; y = d.y1 + Math.sign(dy || 1) * side;
        }
      }
      return { ...d, x2: x, y2: y };
    });
  };
  const up = () => {
    const l = live.current;
    live.current = null;
    if (!l || !edit) return;
    if (l.kind === "move") {
      const m = drag && marks.find((x) => x.id === drag.id);
      if (m && drag && l.moved) edit.setMark(page.n, movedMark(m, drag.dx, drag.dy));
      setDrag(null);
    } else if (l.kind === "draw" && draft) {
      const tiny = 3 / scale;
      if (draft.kind === "pen") edit.setMark(page.n, { ...draft, pts: thinPoints(draft.pts, 1.5 / scale) });
      else if (draft.kind !== "text" && Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) >= tiny) {
        const r = (v: number) => Math.round(v * 100) / 100;
        edit.setMark(page.n, { ...draft, x1: r(draft.x1), y1: r(draft.y1), x2: r(draft.x2), y2: r(draft.y2) });
      }
      setDraft(null);
    }
  };
  const doubleClick = (e: React.MouseEvent) => {
    if (!edit || tool !== "select") return;
    const p = at(e);
    const hit = p && markAt(marks, p.x, p.y, reach, measure);
    if (hit?.kind === "text") typeAt(hit);
  };

  const chosen = selected && !typing ? marks.find((m) => m.id === selected) : undefined;
  const shownMark = (m: PdfMark) => (drag && drag.id === m.id ? movedMark(m, drag.dx, drag.dy) : m);
  const frame = chosen ? markBounds(shownMark(chosen), measure) : null;
  const typed = typing ? turnPoint(page, turn, typing.x, typing.y) : null;
  const typedLines = typing ? typing.value.split("\n") : [];
  const cursor = !edit ? "default" : tool === "select" ? (drag ? "grabbing" : "default") : tool === "text" ? "text" : "crosshair";

  return (
    <div ref={box} className="min-h-0 flex-1 overflow-auto">
      <div className="grid min-h-full min-w-full place-items-center px-3 py-2 sm:px-14" style={{ width: "max-content" }}>
        {room && (
          <div className="relative rounded bg-white shadow-2xl" style={{ width: view.w * scale, height: view.h * scale }}>
            <svg width={view.w * scale} height={view.h * scale} viewBox={`0 0 ${view.w} ${view.h}`} className="block select-none rounded"
              style={{ cursor, touchAction: edit && tool !== "select" ? "none" : "auto" }} aria-label={tr("Page {page}", { page: page.n })}
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={doubleClick}
              // Keeps the note being typed from losing the keyboard to the click that placed it.
              onMouseDown={(e) => { if (tool === "text") e.preventDefault(); }}>
              <g ref={art} transform={turnTransform(page, turn)}>
                <rect width={page.w} height={page.h} fill="#ffffff" />
                {src && <image href={src} width={page.w} height={page.h} preserveAspectRatio="none" />}
                {marks.map((m) => (typing?.id === m.id ? null : <MarkArt key={m.id} m={shownMark(m)} />))}
                {draft && <MarkArt m={draft} />}
                {frame && (
                  <rect x={frame.x - 2 / scale} y={frame.y - 2 / scale} width={frame.w + 4 / scale} height={frame.h + 4 / scale} fill="none" stroke="#0f8573"
                    strokeWidth={1.5} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" pointerEvents="none" />
                )}
              </g>
            </svg>
            {!src && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center rounded bg-slate-900/90 text-sm text-white/70">
                {waiting ? <span className="px-6 text-center">{waiting}</span>
                  : <span className="flex items-center gap-2"><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />{" "}{tr("Page {page}…", { page: page.n })}</span>}
              </div>
            )}
            {typing && typed && (
              <textarea autoFocus value={typing.value} spellCheck={false} aria-label={tr("Text on the page")} placeholder={tr("Type…")}
                ref={(el) => { if (el && document.activeElement !== el) el.focus({ preventScroll: true }); }}
                onChange={(e) => setTyping((t) => t && { ...t, value: e.target.value })}
                onBlur={() => finishTyping()}
                onPointerDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Escape") { e.preventDefault(); finishTyping(false); }
                  else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); finishTyping(); }
                }}
                className="absolute resize-none overflow-hidden rounded-sm border-0 bg-white/60 p-0 outline outline-1 outline-dashed outline-brand-500 placeholder:text-slate-400"
                style={{
                  left: typed[0] * scale, top: typed[1] * scale, color: typing.color, fontFamily: FONT, fontSize: typing.size * scale, lineHeight: TEXT_LINE, whiteSpace: "pre",
                  width: Math.max(...typedLines.map((l) => measure(l || " ", typing.size)), typing.size * 3) * scale + typing.size * scale * 0.6,
                  height: Math.max(1, typedLines.length) * typing.size * TEXT_LINE * scale + 2,
                }} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** The pages along the bottom, each as it now looks: turned, and with its markup. */
function Strip({ shown, current, edits, srcOf, onPick }: {
  shown: PdfEditorPage[]; current: number; edits: PdfEdits; srcOf: (n: number) => string | undefined;
  onPick: (n: number) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    strip.current?.querySelector(`[data-page="${current}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [current, shown]);
  return (
    <div ref={strip} className="flex gap-2 overflow-x-auto px-3 py-2" aria-label={tr("Pages")}>
      {shown.map((p, i) => {
        const turn = turnOf(edits, p.n), view = turnedSize(p, turn), src = srcOf(p.n), marks = edits.marks[p.n];
        return (
          <button key={p.n} data-page={p.n} onClick={() => onPick(p.n)} title={tr("Page {n}", { n: i + 1 })}
            className={`relative h-16 shrink-0 overflow-hidden rounded border-2 bg-white/10 ${p.n === current ? "border-brand-400" : "border-transparent opacity-70 hover:opacity-100"}`}
            style={{ aspectRatio: `${view.w} / ${view.h}` }}>
            {(src || marks?.length) && (
              <svg viewBox={`0 0 ${view.w} ${view.h}`} className="block h-full w-full" preserveAspectRatio="none">
                <g transform={turnTransform(p, turn)}>
                  {src && <rect width={p.w} height={p.h} fill="#ffffff" />}
                  {src && <Thumb src={src} w={p.w} h={p.h} />}
                  {marks?.map((m) => <MarkArt key={m.id} m={m} />)}
                </g>
              </svg>
            )}
            <span className="absolute bottom-0 right-0 rounded-tl bg-slate-900/80 px-1 text-[10px] leading-4">{i + 1}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The board keeps a small copy of each uploaded picture; the page strip uses it rather than the full page. */
function Thumb({ src, w, h }: { src: string; w: number; h: number }) {
  const small = src.replace(/^(\/api\/assets\/[0-9a-f]+)(\?.*)?$/, "$1/thumb");
  const [full, setFull] = useState(false);
  return <image href={full ? src : small} width={w} height={h} preserveAspectRatio="none" onError={() => setFull(true)} />;
}
