import { cellBold, drawnPaint, tableLook } from "@/lib/board/table";
import { darkOutline, DARK_BOARD, SURFACE } from "@/lib/board/darkMode";
import { tableDesign, TABLE_LINE } from "@/lib/board/tableStyles";

const COLS = [0, 30, 54, 76], ROWS = [0, 11, 21, 31, 41];

/** A small picture of a table in one of the ready-made looks, drawn by the same rules as the table on the board. */
export function TableStyleThumb({ id, dark }: { id: string; dark: boolean }) {
  const d = tableDesign(id), t = { header: true, style: id };
  const look = tableLook(t, dark), P = dark ? SURFACE.dark : SURFACE.light;
  const line = dark && !d.fixed ? darkOutline(d.line ?? TABLE_LINE) : d.line ?? TABLE_LINE;
  const w = COLS[3], h = ROWS[4];
  return (
    <svg viewBox="-6 -6 88 53" className="block w-full rounded" style={{ background: dark ? DARK_BOARD : "#f8fafc" }} aria-hidden>
      <defs><clipPath id={`tst-${id}`}><rect width={w} height={h} rx={look.radius / 2.5} /></clipPath></defs>
      {look.shadow && <rect x={0.5} y={2} width={w - 1} height={h} rx={look.radius / 2.5} fill="#0f172a" opacity={dark ? 0.5 : 0.12} />}
      <rect width={w} height={h} rx={look.radius / 2.5} fill={P.paper} />
      <g clipPath={`url(#tst-${id})`}>
        {!look.bareHeader && <rect width={w} height={ROWS[1]} fill={P.header} />}
        {ROWS.slice(0, -1).map((y, r) => COLS.slice(0, -1).map((x, c) => {
          const f = drawnPaint(t, r, c, dark).fill;
          return f ? <rect key={`${r}-${c}`} x={x} y={y} width={COLS[c + 1] - x} height={ROWS[r + 1] - y} fill={f} /> : null;
        }))}
      </g>
      {look.grid !== "none" && ROWS.slice(1, -1).map((y) => <line key={`r${y}`} x1={0} x2={w} y1={y} y2={y} stroke={line} strokeWidth={0.6} />)}
      {look.grid === "all" && COLS.slice(1, -1).map((x) => <line key={`c${x}`} y1={0} y2={h} x1={x} x2={x} stroke={line} strokeWidth={0.6} />)}
      {look.frame && <rect width={w} height={h} rx={look.radius / 2.5} fill="none" stroke={line} strokeWidth={look.frameWidth > 2 ? 1.4 : 0.8} />}
      {look.rule && <line x1={0} x2={w} y1={ROWS[1]} y2={ROWS[1]} stroke={look.rule} strokeWidth={1.2} />}
      {look.edges && [0, h].map((y) => <line key={y} x1={0} x2={w} y1={y} y2={y} stroke={look.edges} strokeWidth={1.2} />)}
      {/* Words, as short bars in each cell's text color. */}
      {ROWS.slice(0, -1).map((y, r) => COLS.slice(0, -1).map((x, c) => {
        const bold = cellBold(t, r, c), cw = COLS[c + 1] - x;
        const len = (cw - 8) * [0.8, 0.55, 0.7, 0.6][(r + c * 2) % 4];
        return <rect key={`w${r}-${c}`} x={x + 4} y={y + (ROWS[r + 1] - y) / 2 - (bold ? 1.1 : 0.8)} width={look.caps && r === 0 ? len * 0.8 : len} height={bold ? 2.2 : 1.6} rx={0.8}
          fill={drawnPaint(t, r, c, dark).ink ?? P.ink} opacity={bold ? 0.95 : 0.55} />;
      }))}
    </svg>
  );
}
