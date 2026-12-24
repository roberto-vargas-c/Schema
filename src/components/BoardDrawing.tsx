"use client";

import { memo, useMemo, useState } from "react";
import { forDark, SURFACE } from "@/lib/board/darkMode";
import { SHAPE_BY_ID } from "@/lib/board/shapes";
import { cloudPath, SYMBOL_BY_ID } from "@/lib/board/arch";
import { stickerUrl } from "@/lib/board/stickers";
import { bands, cells, dayNumberBand, dayNumberSize, periodLabel, today } from "@/lib/board/calendar";
import { tipColor, type PenTip } from "@/lib/board/penTips";
import {
  fontFamily, textStyleCss, type BoardElement, type CalendarElement, type CardElement, type ConnectorElement, type DocElement, type EmbedElement, type FolderElement, type GenElement,
  type ImageElement, type MeasureElement, type PenElement, type ShapeElement, type StickerElement, type SymbolElement, type TableElement, type WallElement,
} from "@/lib/board/types";
import { cellLines, drawnPaint, tableGrid, tableLook } from "@/lib/board/table";
import { cellStyle } from "@/lib/board/tableCells";
import { shownCells } from "@/lib/board/tableFormulas";
import { tr } from "@/lib/i18n";

/**
 * A small drawing of board elements as SVG, for the template gallery and the cards in the boards list. It draws each kind of
 * item simply (no editing, no hit areas), the way the board shows it, in dark mode too.
 */

type Palette = typeof SURFACE.light;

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
  el: BoardElement; color: string; align?: "left" | "center" | "right"; pad?: number; valign?: "top" | "middle" | "bottom";
}) {
  if (!el.text) return null;
  const size = el.fontSize ?? 16;
  // Never more lines than fit in the item.
  const lh = size * 1.25;
  const lines = wrap(el.text, el.width - pad * 2, size).slice(0, Math.max(1, Math.floor((el.height - pad) / lh)));
  const v = el.valign ?? valign;
  const top = v === "top" ? el.y + pad + size : v === "bottom" ? el.y + el.height - pad - (lines.length - 1) * lh - size * 0.3
    : el.y + el.height / 2 - ((lines.length - 1) * lh) / 2 + size * 0.35;
  const a = el.align ?? align;
  const x = a === "left" ? el.x + pad : a === "right" ? el.x + el.width - pad : el.x + el.width / 2;
  return (
    <text x={x} y={top} fontSize={size} fill={el.textColor ?? color} textAnchor={a === "left" ? "start" : a === "right" ? "end" : "middle"}
      fontFamily={fontFamily(el.font)} {...textStyleCss(el)}>
      {lines.map((l, i) => <tspan key={i} x={x} dy={i ? lh : 0}>{l}</tspan>)}
    </text>
  );
}

/** At most `max` lines of text that fit `width`; a word too long for a line is cut, and the last line ends in … when text is left over. */
function fitLines(text: string, width: number, size: number, max: number): string[] {
  const chars = Math.max(2, Math.floor(width / (size * 0.58)));
  const all = wrap(text.trim(), width, size).filter(Boolean);
  const lines = all.slice(0, Math.max(1, max)).map((l) => (l.length > chars ? `${l.slice(0, chars - 1)}…` : l));
  const last = lines.length - 1;
  if (all.length > lines.length && !lines[last].endsWith("…")) lines[last] = `${lines[last].slice(0, chars - 1).trimEnd()}…`;
  return lines;
}

/**
 * A link card, laid out the way the board draws it (LinkCard in ElementNode.tsx): the page's picture or a tile on the left,
 * then the title on up to two lines and the site under it. Nothing is drawn past the card's edge.
 */
function LinkCard({ el, P }: { el: EmbedElement; P: Palette }) {
  const sans = "ui-sans-serif, system-ui, sans-serif";
  const label = el.title || el.site || "";
  if (el.chip) {
    // A pill: one line, as tall as the box allows.
    const size = el.height * 0.46;
    return (
      <g>
        <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={el.height / 2} fill={P.paper} stroke={P.rule} strokeWidth={Math.max(0.5, el.height / 30)} />
        <text x={el.x + el.width / 2} y={el.y + el.height / 2 + size * 0.35} fontSize={size} fontWeight={600} fill="#0f8573" textAnchor="middle" fontFamily={sans}>
          {fitLines(`↗ ${label}`, el.width - el.height * 0.5, size, 1)[0]}
        </text>
      </g>
    );
  }
  const pad = Math.min(12, el.height * 0.1);
  const side = Math.max(0, el.height - pad * 2);
  // A picture gets a wider frame, but leaves the text at least half the card.
  const thumbW = el.image ? Math.max(side, Math.min(Math.round(side * 16 / 9), Math.round(el.width * 0.5) - pad)) : side;
  const textX = pad + thumbW + pad, textW = el.width - textX - pad;
  const size = 15, lh = 19;
  // The site's line goes when the card is too short for it under the title.
  const site = el.title && el.site && el.height >= 76 ? el.site : "";
  const titleLines = textW > 20 ? fitLines(label, textW, size, Math.min(2, Math.floor((el.height - (site ? 44 : 20)) / lh))) : [];
  return (
    <g>
      <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={10} fill={P.paper} stroke={P.rule} strokeWidth={2} />
      {/* Clipped to the card: the estimate of what fits is rough, and a title must never run out of it. */}
      <svg x={el.x} y={el.y} width={el.width} height={el.height}>
        <rect x={pad} y={pad} width={thumbW} height={side} rx={8} fill={el.image ? P.header : "#e0f2fe"} />
        {el.image
          ? <Picture src={el.image} x={pad} y={pad} width={thumbW} height={side} cover />
          : <path d="M-8,3 a6,6 0 0 1 0,-9 l5,-5 a6,6 0 0 1 9,9 l-2,2 M8,-3 a6,6 0 0 1 0,9 l-5,5 a6,6 0 0 1 -9,-9 l2,-2"
              transform={`translate(${pad + side / 2} ${pad + side / 2}) scale(${side / 60})`} fill="none" stroke="#0369a1" strokeWidth={3} strokeLinecap="round" />}
        {titleLines.length > 0 && (
          <text fontSize={size} fontWeight={600} fill={el.textColor ?? P.ink} fontFamily={sans}>
            {titleLines.map((l, i) => <tspan key={i} x={textX} y={16 + size * 0.85 + i * lh}>{l}</tspan>)}
          </text>
        )}
        {site && textW > 20 && <text x={textX} y={el.height - 16} fontSize={11} fill={P.faint} fontFamily={sans}>{fitLines(site, textW, 11, 1)[0]}</text>}
      </svg>
    </g>
  );
}

const isDarkFill = (hex: string) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 < 150;
};
const ink = (fill: string) => (isDarkFill(fill) ? "#ffffff" : "#1f2937");
const dashOf = (p: BoardElement["pattern"], w = 2) => (p === "dashed" ? `${w * 6} ${w * 4}` : p === "dotted" ? `${w} ${w * 3}` : undefined);
const polyline = (pts: number[], ox: number, oy: number) => {
  let d = "";
  for (let i = 0; i + 1 < pts.length; i += 2) d += `${i ? "L" : "M"}${pts[i] + ox},${pts[i + 1] + oy}`;
  return d;
};

/** A board picture: its small preview, or the picture itself when it has none. Only the board's own files and textures. */
function Picture({ src, x, y, width, height, crop, flipX, flipY, cover }: {
  src: string; x: number; y: number; width: number; height: number; crop?: ImageElement["crop"]; flipX?: boolean; flipY?: boolean;
  /** Fill the box with the middle of the picture instead of stretching all of it. */
  cover?: boolean;
}) {
  const asset = /^\/api\/assets\/[0-9a-f]{32}$/.test(src);
  const [full, setFull] = useState(!asset);
  if (!asset && !/^\/textures\//.test(src)) return <rect x={x} y={y} width={width} height={height} fill="#e2e8f0" />;
  const href = full ? src : `${src}/thumb`;
  if (cover) return <image href={href} x={x} y={y} width={width} height={height} preserveAspectRatio="xMidYMid slice" onError={() => setFull(true)} />;
  const c = crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const flip = flipX || flipY ? `translate(${flipX ? 1 : 0} ${flipY ? 1 : 0}) scale(${flipX ? -1 : 1} ${flipY ? -1 : 1})` : undefined;
  return (
    <svg x={x} y={y} width={width} height={height} viewBox={`${c.x} ${c.y} ${c.width} ${c.height}`} preserveAspectRatio="none">
      <image href={href} width={1} height={1} preserveAspectRatio="none" transform={flip} onError={() => setFull(true)} />
    </svg>
  );
}

function Shape({ el, byId, P }: { el: BoardElement; byId: Map<string, BoardElement>; P: Palette }) {
  const w = el.weight ?? 2;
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
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={8} fill={el.fill} stroke={el.stroke} strokeWidth={w} strokeDasharray={dashOf(el.pattern, w)} />
          <Label el={el} color={ink(el.fill)} />
        </g>
      );
    case "shape": {
      const def = SHAPE_BY_ID.get((el as ShapeElement).shape);
      return (
        <g>
          {def
            ? <g transform={`translate(${el.x} ${el.y})`}>
                <path d={def.path(el.width, el.height)} fill={def.open ? "none" : el.fill} stroke={el.stroke} strokeWidth={w} strokeDasharray={dashOf(el.pattern, w)} />
                {def.lines && <path d={def.lines(el.width, el.height)} fill="none" stroke={el.stroke} strokeWidth={w} strokeDasharray={dashOf(el.pattern, w)} />}
                {def.solid && <path d={def.solid(el.width, el.height)} fill={el.stroke === "transparent" ? el.fill : el.stroke} />}
              </g>
            : <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={8} fill={el.fill} stroke={el.stroke} strokeWidth={w} />}
          <Label el={el} color={ink(el.fill)} />
        </g>
      );
    }
    case "ellipse":
      return (
        <g>
          <ellipse cx={el.x + el.width / 2} cy={el.y + el.height / 2} rx={el.width / 2} ry={el.height / 2} fill={el.fill} stroke={el.stroke} strokeWidth={w} strokeDasharray={dashOf(el.pattern, w)} />
          <Label el={el} color={ink(el.fill)} />
        </g>
      );
    case "diamond": {
      const cx = el.x + el.width / 2, cy = el.y + el.height / 2;
      return (
        <g>
          <polygon points={`${cx},${el.y} ${el.x + el.width},${cy} ${cx},${el.y + el.height} ${el.x},${cy}`} fill={el.fill} stroke={el.stroke} strokeWidth={w} strokeDasharray={dashOf(el.pattern, w)} />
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
    case "pen": {
      const p = el as PenElement;
      return (
        <path d={polyline(p.points, el.x, el.y)} fill="none" stroke={tipColor((p.tip ?? "pen") as PenTip, el.stroke)} strokeWidth={p.strokeWidth}
          strokeLinecap={p.tip === "marker" ? "butt" : "round"} strokeLinejoin="round" />
      );
    }
    case "dimension": {
      const m = el as MeasureElement;
      return <path d={polyline(m.points, el.x, el.y)} fill="none" stroke={el.stroke} strokeWidth={2} />;
    }
    case "area": {
      const m = el as MeasureElement;
      return <path d={`${polyline(m.points, el.x, el.y)}Z`} fill={el.fill} fillOpacity={0.35} stroke={el.stroke} strokeWidth={2} />;
    }
    case "wall": {
      const wl = el as WallElement;
      if (!wl.points) return <rect x={el.x} y={el.y} width={el.width} height={el.height} fill={el.fill} stroke={el.stroke} strokeWidth={1} />;
      const t = wl.thickness ?? 10;
      const d = `${polyline(wl.points, el.x, el.y)}${wl.closed ? "Z" : ""}`;
      return (
        <g fill="none" strokeLinejoin="miter" strokeLinecap={wl.closed ? "butt" : "square"}>
          <path d={d} stroke={el.stroke} strokeWidth={t + 2} />
          <path d={d} stroke={el.fill} strokeWidth={t} />
        </g>
      );
    }
    case "cloud":
      return <path d={cloudPath(el.width, el.height)} transform={`translate(${el.x} ${el.y})`} fill="none" stroke={el.stroke} strokeWidth={2.5} strokeLinejoin="round" />;
    case "symbol": {
      const def = SYMBOL_BY_ID.get((el as SymbolElement).symbol);
      if (!def) return null;
      const sx = el.width / def.vb[0], sy = el.height / def.vb[1];
      return (
        <path d={def.d} transform={`translate(${el.x} ${el.y}) scale(${sx} ${sy})`} stroke={el.stroke} strokeWidth={1.5 / Math.min(sx, sy)}
          fill={def.fill ?? (el.fill === "#ffffff" ? "none" : el.fill)} strokeLinejoin="round" strokeLinecap="round" />
      );
    }
    case "card": {
      const c = el as CardElement;
      const accent = { todo: "#64748b", doing: "#2563eb", done: "#16a34a", blocked: "#dc2626" }[c.status] ?? "#64748b";
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={8} fill={P.paper} stroke={P.line} strokeWidth={2} />
          <rect x={el.x} y={el.y} width={7} height={el.height} fill={accent} />
          <Label el={{ ...el, height: el.height - 36 }} color={P.ink} align="left" pad={18} valign="top" />
          <rect x={el.x + 18} y={el.y + el.height - 30} width={64} height={18} rx={9} fill={accent} opacity={0.18} />
        </g>
      );
    }
    case "table": {
      const t = el as TableElement;
      const { xs, ys } = tableGrid(t);
      const rh = ys[1] ?? el.height;
      const fs = Math.min(el.fontSize ?? 14, rh * 0.6);
      const look = tableLook(t, P === SURFACE.dark);
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.width} height={el.height} fill={P.paper} stroke={look.frame ? P.faint : "none"} strokeWidth={2} />
          {t.header && !look.bareHeader && <rect x={el.x} y={el.y} width={el.width} height={rh} fill={P.header} />}
          {t.cells.map((row, r) => row.map((_, c) => {
            const f = drawnPaint(t, r, c, P === SURFACE.dark).fill;
            return f ? <rect key={`f${r}-${c}`} x={el.x + xs[c]} y={el.y + ys[r]} width={xs[c + 1] - xs[c]} height={ys[r + 1] - ys[r]} fill={f} /> : null;
          }))}
          {look.grid !== "none" && ys.slice(1, -1).map((y, i) => <line key={`r${i}`} x1={el.x} x2={el.x + el.width} y1={el.y + y} y2={el.y + y} stroke={P.rule} strokeWidth={1.5} />)}
          {look.grid === "all" && xs.slice(1, -1).map((x, i) => <line key={`c${i}`} y1={el.y} y2={el.y + el.height} x1={el.x + x} x2={el.x + x} stroke={P.rule} strokeWidth={1.5} />)}
          {shownCells(t.cells).map((row, r) => row.map((cell, c) => {
            if (!cell) return null;
            const cw = xs[c + 1] - xs[c], h = ys[r + 1] - ys[r], st = cellStyle(t, r, c), a = st.align;
            // One line each for the cell's own lines, as many as the row has room for; a long line is cut.
            const all = cellLines(cell), lh = fs * 1.25, shown = all.slice(0, Math.max(1, Math.floor((h - 4) / lh)));
            const cut = (line: string, more: boolean) => line.length > cw / 8 || more ? `${line.slice(0, Math.max(1, Math.floor(cw / 8) - 1))}…` : line;
            const y0 = el.y + ys[r] + Math.min(h * 0.66, h / 2 + fs * 0.35) - ((shown.length - 1) * lh) / 2;
            return (
              <text key={`${r}-${c}`} fontSize={fs} fontWeight={st.bold ? 600 : 400} fontStyle={st.italic ? "italic" : undefined} textAnchor={a === "left" ? "start" : a === "right" ? "end" : "middle"}
                fill={drawnPaint(t, r, c, P === SURFACE.dark).ink ?? el.textColor ?? P.ink} fontFamily="ui-sans-serif, system-ui, sans-serif">
                {shown.map((line, i) => <tspan key={i} x={el.x + (a === "left" ? xs[c] + 8 : a === "right" ? xs[c + 1] - 8 : (xs[c] + xs[c + 1]) / 2)} y={y0 + i * lh}>{cut(line, i === shown.length - 1 && all.length > shown.length)}</tspan>)}
              </text>
            );
          }))}
        </g>
      );
    }
    case "doc": {
      const title = (el as DocElement).title;
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={6} fill={P.paper} stroke={P.rule} strokeWidth={2} />
          {title && <text x={el.x + 20} y={el.y + 40} fontSize={18} fontWeight={600} fill={el.textColor ?? P.ink} fontFamily="ui-sans-serif, system-ui, sans-serif">{title.length > el.width / 11 ? `${title.slice(0, Math.floor(el.width / 11))}…` : title}</text>}
          {[1, 2, 3, 4, 5].map((i) => <rect key={i} x={el.x + 20} y={el.y + 40 + i * 34} width={(el.width - 40) * (i % 3 === 2 ? 0.7 : 1)} height={10} rx={4} fill={P.line} />)}
        </g>
      );
    }
    case "calendar": {
      const c = el as CalendarElement;
      const { head, names } = bands(c);
      const days = cells(c);
      const now = today();
      const band = days[0] ? dayNumberBand(days[0]) : 30, num = days[0] ? dayNumberSize(days[0]) : 16;
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={10} fill={P.paper} stroke={P.rule} strokeWidth={2} />
          <text x={el.x + head * 0.4} y={el.y + head * 0.66} fontSize={head * 0.42} fontWeight={700} fill={el.textColor ?? P.ink} fontFamily="ui-sans-serif, system-ui, sans-serif">{periodLabel(c)}</text>
          <line x1={el.x} x2={el.x + el.width} y1={el.y + head + names} y2={el.y + head + names} stroke={P.line} strokeWidth={2} />
          {days.map((d) => (
            <g key={d.day}>
              <rect x={el.x + d.x} y={el.y + d.y} width={d.width} height={d.height} fill={d.inMonth ? "none" : P.header} stroke={P.line} strokeWidth={1.5} />
              {d.day === now && <circle cx={el.x + d.x + band * 0.66} cy={el.y + d.y + band * 0.6} r={band * 0.43} fill="#0f8573" />}
              <text x={el.x + d.x + band * 0.66} y={el.y + d.y + band * 0.6 + num * 0.35} textAnchor="middle" fontSize={num} fontWeight={600} fill={d.day === now ? "#ffffff" : d.inMonth ? el.textColor ?? P.ink : P.faint}
                fontFamily="ui-sans-serif, system-ui, sans-serif">{Number(d.day.slice(8))}</text>
            </g>
          ))}
        </g>
      );
    }
    case "gen": {
      const g = el as GenElement;
      const pic = g.pictures?.[0];
      const foot = el.height * 0.12;
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={el.width * 0.04} fill={P.paper} stroke={P.rule} strokeWidth={2} />
          {pic && <Picture src={pic.src} x={el.x + 3} y={el.y + 3} width={el.width - 6} height={el.height - foot - 3} />}
        </g>
      );
    }
    case "folder": {
      const f = el as FolderElement;
      const tab = Math.min(40, el.height * 0.2);
      return (
        <g>
          <path d={`M${el.x},${el.y + tab} V${el.y + 8} Q${el.x},${el.y} ${el.x + 8},${el.y} H${el.x + el.width * 0.38} L${el.x + el.width * 0.46},${el.y + tab} Z`} fill={el.fill} />
          <rect x={el.x} y={el.y + tab - 1} width={el.width} height={el.height - tab + 1} rx={8} fill={el.fill} />
          {f.title && <text x={el.x + 16} y={el.y + el.height - 18} fontSize={18} fontWeight={600} fill={el.textColor ?? ink(el.fill)} fontFamily="ui-sans-serif, system-ui, sans-serif">{f.title}</text>}
        </g>
      );
    }
    case "embed": {
      const m = el as EmbedElement;
      // A board link: its name isn't kept on the board (see boardLinks.ts), so a card with the link mark.
      if (m.board) {
        const s = Math.min(40, el.width * 0.25, el.height * 0.25);
        return (
          <g>
            <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={12} fill={P.paper} stroke="#0f8573" strokeWidth={2} />
            <rect x={el.x + 12} y={el.y + el.height - 12 - s} width={s} height={s} rx={s * 0.25} fill="#0f8573" />
          </g>
        );
      }
      return <LinkCard el={m} P={P} />;
    }
    case "model": {
      const poster = (el as { poster?: string }).poster;
      const own = !!poster && /^\/api\/assets\/[0-9a-f]{32}$/.test(poster);
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={8} fill={P.paper} stroke={P.rule} strokeWidth={2} />
          {own && <image href={`${poster}/thumb`} x={el.x} y={el.y} width={el.width} height={el.height} preserveAspectRatio="xMidYMid meet" />}
        </g>
      );
    }
    case "video":
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={6} fill="#0f172a" />
          <polygon points={`${el.x + el.width / 2 - el.height * 0.08},${el.y + el.height * 0.4} ${el.x + el.width / 2 + el.height * 0.1},${el.y + el.height / 2} ${el.x + el.width / 2 - el.height * 0.08},${el.y + el.height * 0.6}`} fill="#ffffff" opacity={0.85} />
        </g>
      );
    case "image": {
      const i = el as ImageElement;
      return <Picture src={i.src} x={el.x} y={el.y} width={el.width} height={el.height} crop={i.crop} flipX={i.flipX} flipY={i.flipY} />;
    }
    case "sticker": {
      const s = el as StickerElement;
      if (s.emoji) return <text x={el.x + el.width / 2} y={el.y + el.height * 0.8} fontSize={el.height * 0.8} textAnchor="middle">{s.emoji}</text>;
      const url = s.sticker ? stickerUrl(s.sticker) : null;
      return url ? <image href={url} x={el.x} y={el.y} width={el.width} height={el.height} /> : null;
    }
    case "connector": {
      const c = el as ConnectorElement;
      const end = (p: ConnectorElement["from"]) => {
        const t = p.id ? byId.get(p.id) : undefined;
        return t ? { x: t.x + t.width / 2, y: t.y + t.height / 2 } : p;
      };
      const a = end(c.from), b = end(c.to);
      const cw = c.weight ?? 2;
      const d = c.style === "curved"
        ? `M${a.x},${a.y} C${(a.x + b.x) / 2},${a.y} ${(a.x + b.x) / 2},${b.y} ${b.x},${b.y}`
        : c.style === "elbow"
          ? `M${a.x},${a.y} H${(a.x + b.x) / 2} V${b.y} H${b.x}`
          : `M${a.x},${a.y} L${b.x},${b.y}`;
      return <path d={d} fill="none" stroke={el.stroke} strokeWidth={cw} strokeDasharray={dashOf(c.pattern, cw)} strokeLinecap="round" />;
    }
    default:
      return null;
  }
}

/** The area a drawing of these elements shows: everything but connectors, with a margin. */
export function drawingBox(els: BoardElement[], pad = 40) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of els) {
    if (e.type === "connector") continue;
    x0 = Math.min(x0, e.x); y0 = Math.min(y0, e.y); x1 = Math.max(x1, e.x + e.width); y1 = Math.max(y1, e.y + e.height);
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: 400, h: 300 };
  const w = x1 - x0, h = y1 - y0, m = Math.max(pad, Math.max(w, h) * 0.04);
  return { x: x0 - m, y: y0 - m, w: w + m * 2, h: h + m * 2 };
}

/** A drawing of board elements (in stacking order), fitted into its box. */
export const BoardDrawing = memo(function BoardDrawing({ elements, dark, className, preserveAspectRatio = "xMidYMid meet", area }: {
  elements: BoardElement[]; dark: boolean; className?: string; preserveAspectRatio?: string;
  /** Show exactly this part of the board (a slide's frame) instead of everything with a margin. */
  area?: { x: number; y: number; width: number; height: number };
}) {
  const { els, box, byId } = useMemo(() => {
    const box = area ? { x: area.x, y: area.y, w: area.width, h: area.height } : drawingBox(elements);
    // Frames at the back, then connectors under the shapes they join.
    const ordered = [...elements.filter((e) => e.type === "frame"), ...elements.filter((e) => e.type === "connector"), ...elements.filter((e) => e.type !== "frame" && e.type !== "connector")]
      .map((e) => (dark ? forDark(e) : e));
    return { els: ordered, box, byId: new Map(elements.map((e) => [e.id, e])) };
  }, [elements, dark, area?.x, area?.y, area?.width, area?.height]); // eslint-disable-line react-hooks/exhaustive-deps
  const P = dark ? SURFACE.dark : SURFACE.light;
  return (
    <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className={className} preserveAspectRatio={preserveAspectRatio} aria-hidden>
      {els.map((e) => {
        const shape = <Shape el={e} byId={byId} P={P} />;
        const op = e.opacity !== undefined && e.opacity < 1 ? e.opacity : undefined;
        return e.rotation || op !== undefined
          ? <g key={e.id} opacity={op} transform={e.rotation ? `rotate(${e.rotation} ${e.x} ${e.y})` : undefined}>{shape}</g>
          : <g key={e.id}>{shape}</g>;
      })}
    </svg>
  );
});
