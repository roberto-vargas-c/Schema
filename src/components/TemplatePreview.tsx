"use client";

import { memo, useMemo } from "react";
import { templateElements, type TemplateId } from "@/lib/board/templates";
import { useDarkMode } from "@/components/ThemeToggle";
import { forDark, SURFACE } from "@/lib/board/darkMode";
import type { BoardElement, CardElement, ConnectorElement, ImageElement, StickerElement, TableElement } from "@/lib/board/types";

const cache = new Map<string, BoardElement[]>();
/** A template's elements, built once per page for previews. */
function previewElements(id: TemplateId) {
  let els = cache.get(id);
  if (!els) { els = templateElements(id).sort((a, b) => a.z - b.z); cache.set(id, els); }
  return els;
}

/** Splits text into lines that roughly fit `width` at `size` (an estimate: previews only). */
function wrap(text: string, width: number, size: number): string[] {
  const max = Math.max(4, Math.floor(width / (size * 0.55)));
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      if (line && (line + " " + word).length > max) { out.push(line); line = word; } else line = line ? `${line} ${word}` : word;
    }
    out.push(line);
  }
  return out;
}

function Label({ el, color, align = "center", pad = 12, valign = "middle" }: {
  el: BoardElement; color: string; align?: "left" | "center" | "right"; pad?: number; valign?: "top" | "middle";
}) {
  if (!el.text) return null;
  const size = el.fontSize ?? 16;
  const lines = wrap(el.text, el.width - pad * 2, size);
  const lh = size * 1.25;
  const top = valign === "top" ? el.y + pad + size : el.y + el.height / 2 - ((lines.length - 1) * lh) / 2 + size * 0.35;
  const a = el.align ?? align;
  const x = a === "left" ? el.x + pad : a === "right" ? el.x + el.width - pad : el.x + el.width / 2;
  return (
    <text x={x} y={top} fontSize={size} fill={color} textAnchor={a === "left" ? "start" : a === "right" ? "end" : "middle"}
      fontFamily="ui-sans-serif, system-ui, sans-serif">
      {lines.map((l, i) => <tspan key={i} x={x} dy={i ? lh : 0}>{l}</tspan>)}
    </text>
  );
}

const isDarkFill = (hex: string) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 < 150;
};
const ink = (fill: string) => (isDarkFill(fill) ? "#ffffff" : "#1f2937");

function Shape({ el, byId, P }: { el: BoardElement; byId: Map<string, BoardElement>; P: typeof SURFACE.light }) {
  switch (el.type) {
    case "frame":
      return <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={8} fill={el.fill} stroke={P.rule} strokeWidth={2} />;
    case "sticky":
      return (
        <g>
          <rect x={el.x + 3} y={el.y + 6} width={el.width} height={el.height} fill="#0f172a" opacity={0.08} rx={3} />
          <rect x={el.x} y={el.y} width={el.width} height={el.height} fill={el.fill} rx={3} />
          <Label el={el} color="#1f2937" />
        </g>
      );
    case "rect":
    case "shape":
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={8} fill={el.fill} stroke={el.stroke} strokeWidth={2} />
          <Label el={el} color={ink(el.fill)} />
        </g>
      );
    case "ellipse":
      return (
        <g>
          <ellipse cx={el.x + el.width / 2} cy={el.y + el.height / 2} rx={el.width / 2} ry={el.height / 2} fill={el.fill} stroke={el.stroke} strokeWidth={2} />
          <Label el={el} color={ink(el.fill)} />
        </g>
      );
    case "diamond": {
      const cx = el.x + el.width / 2, cy = el.y + el.height / 2;
      return (
        <g>
          <polygon points={`${cx},${el.y} ${el.x + el.width},${cy} ${cx},${el.y + el.height} ${el.x},${cy}`} fill={el.fill} stroke={el.stroke} strokeWidth={2} />
          <Label el={el} color={ink(el.fill)} />
        </g>
      );
    }
    case "topic":
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={el.height / 2} fill={el.fill} stroke={el.stroke} strokeWidth={2} />
          <Label el={el} color={ink(el.fill)} />
        </g>
      );
    case "text":
      return <Label el={el} color={el.stroke && el.stroke !== "transparent" ? el.stroke : "#111827"} align="left" pad={0} valign="top" />;
    case "card": {
      const c = el as CardElement;
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={8} fill={P.paper} stroke={P.line} strokeWidth={2} />
          <rect x={el.x} y={el.y} width={8} height={el.height} fill={el.stroke} />
          <text x={el.x + 24} y={el.y + 36} fontSize={el.fontSize ?? 16} fill={P.ink} fontFamily="ui-sans-serif, system-ui, sans-serif">{el.text}</text>
          <rect x={el.x + 24} y={el.y + el.height - 36} width={70} height={20} rx={10} fill={c.status === "done" ? "#bbf7d0" : c.status === "doing" ? "#bfdbfe" : P.line} />
        </g>
      );
    }
    case "table": {
      const t = el as TableElement;
      const rows = t.cells.length, cols = t.cells[0]?.length ?? 1;
      const rh = el.height / rows, cw = el.width / cols;
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.width} height={el.height} fill={P.paper} stroke={P.faint} strokeWidth={2} />
          {t.header && <rect x={el.x} y={el.y} width={el.width} height={rh} fill={P.header} />}
          {Array.from({ length: rows - 1 }, (_, i) => <line key={`r${i}`} x1={el.x} x2={el.x + el.width} y1={el.y + (i + 1) * rh} y2={el.y + (i + 1) * rh} stroke={P.rule} strokeWidth={1.5} />)}
          {Array.from({ length: cols - 1 }, (_, i) => <line key={`c${i}`} y1={el.y} y2={el.y + el.height} x1={el.x + (i + 1) * cw} x2={el.x + (i + 1) * cw} stroke={P.rule} strokeWidth={1.5} />)}
          {t.cells.map((row, r) => row.map((cell, c) => cell && (
            <text key={`${r}-${c}`} x={el.x + c * cw + 8} y={el.y + r * rh + rh * 0.66} fontSize={(el.fontSize ?? 14)} fontWeight={r === 0 && t.header ? 600 : 400}
              fill={P.ink} fontFamily="ui-sans-serif, system-ui, sans-serif">{cell.length > cw / 8 ? `${cell.slice(0, Math.max(1, Math.floor(cw / 8) - 1))}…` : cell}</text>
          )))}
        </g>
      );
    }
    case "doc":
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={6} fill={P.paper} stroke={P.rule} strokeWidth={2} />
          {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={el.x + 20} y={el.y + 40 + i * 34} width={(el.width - 40) * (i === 0 ? 0.6 : i % 3 === 2 ? 0.7 : 1)} height={i === 0 ? 18 : 10} rx={4} fill={i === 0 ? P.muted : P.line} />)}
        </g>
      );
    case "image":
      return <image href={(el as ImageElement).src} x={el.x} y={el.y} width={el.width} height={el.height} preserveAspectRatio="xMidYMid slice" />;
    case "sticker": {
      const s = el as StickerElement;
      return s.emoji ? <text x={el.x + el.width / 2} y={el.y + el.height * 0.8} fontSize={el.height * 0.8} textAnchor="middle">{s.emoji}</text> : null;
    }
    case "connector": {
      const c = el as ConnectorElement;
      const end = (p: ConnectorElement["from"]) => {
        const t = p.id ? byId.get(p.id) : undefined;
        return t ? { x: t.x + t.width / 2, y: t.y + t.height / 2 } : p;
      };
      const a = end(c.from), b = end(c.to);
      const dash = c.pattern === "dashed" ? "14 10" : c.pattern === "dotted" ? "3 8" : undefined;
      const d = c.style === "curved"
        ? `M${a.x},${a.y} C${(a.x + b.x) / 2},${a.y} ${(a.x + b.x) / 2},${b.y} ${b.x},${b.y}`
        : `M${a.x},${a.y} L${b.x},${b.y}`;
      return <path d={d} fill="none" stroke={el.stroke} strokeWidth={c.weight ?? 2} strokeDasharray={dash} strokeLinecap="round" />;
    }
    default:
      return null;
  }
}

/** A drawing of a built-in template's board, for the gallery. */
export const TemplatePreview = memo(function TemplatePreview({ id, className }: { id: TemplateId; className?: string }) {
  // Drawn the way the board will show it, so in dark mode the preview is dark too.
  const dark = useDarkMode();
  const { els, box, byId } = useMemo(() => {
    const els = previewElements(id);
    const solid = els.filter((e) => e.type !== "connector");
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const e of solid) { x0 = Math.min(x0, e.x); y0 = Math.min(y0, e.y); x1 = Math.max(x1, e.x + e.width); y1 = Math.max(y1, e.y + e.height); }
    const pad = 40;
    const box = solid.length ? { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 } : { x: 0, y: 0, w: 400, h: 300 };
    // connectors are drawn under the shapes they join
    const ordered = [...els.filter((e) => e.type === "frame"), ...els.filter((e) => e.type === "connector"), ...els.filter((e) => e.type !== "frame" && e.type !== "connector")]
      .map((e) => (dark ? forDark(e) : e));
    return { els: ordered, box, byId: new Map(els.map((e) => [e.id, e])) };
  }, [id, dark]);
  return (
    <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className={className} preserveAspectRatio="xMidYMid meet" aria-hidden>
      {els.map((e) => <Shape key={e.id} el={e} byId={byId} P={dark ? SURFACE.dark : SURFACE.light} />)}
    </svg>
  );
});
