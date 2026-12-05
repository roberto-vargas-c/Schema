// Architecture helpers: real-world scale, unit formatting, plan symbols and revision clouds.
import type { BoardElement, ImageElement } from "./types";

export type Unit = "m" | "cm" | "mm" | "ft";
export const UNITS: { id: Unit; label: string }[] = [
  { id: "m", label: "Meters" },
  { id: "cm", label: "Centimeters" },
  { id: "mm", label: "Millimeters" },
  { id: "ft", label: "Feet & inches" },
];
export const TO_METERS: Record<Unit | "in", number> = { m: 1, cm: 0.01, mm: 0.001, ft: 0.3048, in: 0.0254 };

/** Board-wide fallback scale for areas not covered by a scaled plan. */
export type BoardScale = { metersPerPx: number } | null;

/** One PDF point (1/72 inch) in meters. */
export const PT_IN_METERS = 0.0254 / 72;

/** When nothing is scaled yet, symbols are sized as if 1 m = 50 world px. */
export const DEFAULT_PX_PER_METER = 50;

export function metersPerPxOfPlan(el: ImageElement): number | null {
  if (!el.scale) return null;
  return (el.scale.metersPerPx * el.scale.refWidth) / Math.max(1, el.width);
}

/** Meters per world pixel at a point: the topmost scaled plan under it, else the board scale. */
export function metersPerPxAt(elements: BoardElement[], p: { x: number; y: number }, board: BoardScale): number | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const e = elements[i];
    if (e.type !== "image" || !(e as ImageElement).scale) continue;
    if (p.x >= e.x && p.x <= e.x + e.width && p.y >= e.y && p.y <= e.y + e.height) return metersPerPxOfPlan(e as ImageElement);
  }
  return board?.metersPerPx ?? null;
}

export function formatLength(m: number, unit: Unit) {
  switch (unit) {
    case "cm": return `${(m * 100).toFixed(1)} cm`;
    case "mm": return `${Math.round(m * 1000)} mm`;
    case "ft": {
      const totalIn = m / TO_METERS.in;
      let ft = Math.floor(totalIn / 12);
      let inch = Math.round(totalIn - ft * 12);
      if (inch === 12) { ft += 1; inch = 0; }
      return `${ft}′ ${inch}″`;
    }
    default: return `${m.toFixed(2)} m`;
  }
}

export function formatArea(m2: number, unit: Unit) {
  if (unit === "ft") return `${(m2 / (0.3048 * 0.3048)).toFixed(1)} ft²`;
  return `${m2.toFixed(2)} m²`;
}

export function polygonArea(pts: number[]) {
  let a = 0;
  for (let i = 0; i < pts.length; i += 2) {
    const j = (i + 2) % pts.length;
    a += pts[i] * pts[j + 1] - pts[j] * pts[i + 1];
  }
  return Math.abs(a) / 2;
}

export function polylineLength(pts: number[], closed = false) {
  let l = 0;
  const n = pts.length / 2;
  for (let i = 0; i < n - (closed ? 0 : 1); i++) {
    const j = (i + 1) % n;
    l += Math.hypot(pts[j * 2] - pts[i * 2], pts[j * 2 + 1] - pts[i * 2 + 1]);
  }
  return l;
}

export function polygonCentroid(pts: number[]) {
  let x = 0, y = 0;
  const n = pts.length / 2;
  for (let i = 0; i < pts.length; i += 2) { x += pts[i]; y += pts[i + 1]; }
  return { x: x / n, y: y / n };
}

/** Snap a vector to 15° steps (hold Shift while drawing). */
export function snapAngle(x0: number, y0: number, x1: number, y1: number) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const step = Math.PI / 12;
  const a = Math.round(Math.atan2(y1 - y0, x1 - x0) / step) * step;
  return { x: x0 + Math.cos(a) * len, y: y0 + Math.sin(a) * len };
}

/** SVG path for a revision cloud around a w×h rect (scallops bulge outward). */
export function cloudPath(w: number, h: number, r = 14) {
  const seg = (len: number) => Math.max(1, Math.round(len / (r * 1.6)));
  const parts = [`M0 0`];
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const n = seg(Math.hypot(x1 - x0, y1 - y0));
    for (let i = 1; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
      const rr = Math.hypot(x1 - x0, y1 - y0) / n / 1.6;
      parts.push(`A${rr.toFixed(2)} ${rr.toFixed(2)} 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`);
    }
  };
  edge(0, 0, w, 0);
  edge(w, 0, w, h);
  edge(w, h, 0, h);
  edge(0, h, 0, 0);
  return parts.join(" ") + " Z";
}

// ── Plan symbol library ────────────────────────────────────────────────────
// Each symbol is drawn in its own viewBox (vb) and has a real-world default size in meters.

export type SymbolDef = {
  id: string;
  name: string;
  group: "Openings" | "Structure" | "Bath" | "Kitchen" | "Utility" | "Furniture" | "Site" | "Annotation";
  vb: [number, number];
  size: [number, number]; // meters
  d: string;
  fill?: string;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${r * 2} 0 a${r} ${r} 0 1 0 ${-r * 2} 0`;
const ellipse = (cx: number, cy: number, rx: number, ry: number) => `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${rx * 2} 0 a${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y} H${x + w} V${y + h} H${x} Z`;
/** A dashed line drawn as separate strokes (a symbol is one path, so it can't use a dash pattern). */
const dashed = (x0: number, y0: number, x1: number, y1: number, dash = 8, gap = 6) => {
  const len = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / len, uy = (y1 - y0) / len, out: string[] = [];
  for (let t = 0; t < len; t += dash + gap) {
    const e = Math.min(len, t + dash);
    out.push(`M${r2(x0 + ux * t)} ${r2(y0 + uy * t)} L${r2(x0 + ux * e)} ${r2(y0 + uy * e)}`);
  }
  return out.join(" ");
};
/** Point at angle a (radians, 0 = up, clockwise) and radius r around (cx, cy). */
const polar = (cx: number, cy: number, r: number, a: number) => [r2(cx + Math.sin(a) * r), r2(cy - Math.cos(a) * r)];
/** A star-like outline: n spikes alternating between radius ro and ri (a conifer seen from above). */
const spiky = (cx: number, cy: number, ro: number, ri: number, n: number) =>
  Array.from({ length: n * 2 }, (_, i) => polar(cx, cy, i % 2 ? ri : ro, (i * Math.PI) / n)).map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ") + " Z";
/** A scalloped outline: n arcs bulging outward around a circle of radius r (a shrub seen from above). */
const scalloped = (cx: number, cy: number, r: number, n: number) => {
  const pts = Array.from({ length: n }, (_, i) => polar(cx, cy, r, (i * 2 * Math.PI) / n));
  const rr = r2(2 * r * Math.sin(Math.PI / n) * 0.65);
  return `M${pts[0][0]} ${pts[0][1]} ` + pts.map((_, i) => { const [x, y] = pts[(i + 1) % n]; return `A${rr} ${rr} 0 0 1 ${x} ${y}`; }).join(" ") + " Z";
};
/** n leaf shapes radiating from (cx, cy) out to radius r (a potted plant seen from above). */
const leaves = (cx: number, cy: number, r: number, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i * 2 * Math.PI) / n + Math.PI / n, [tx, ty] = polar(cx, cy, r, a), [lx, ly] = polar(cx, cy, r * 0.6, a - 0.45), [rx, ry] = polar(cx, cy, r * 0.6, a + 0.45);
    return `M${cx} ${cy} Q${lx} ${ly} ${tx} ${ty} Q${rx} ${ry} ${cx} ${cy}`;
  }).join(" ");
const ARROW_UP = (x: number, y: number) => `M${x - 10} ${y + 14} L${x} ${y} L${x + 10} ${y + 14}`;

export const SYMBOLS: SymbolDef[] = [
  // Openings
  { id: "door", name: "Door", group: "Openings", vb: [100, 100], size: [0.9, 0.9], d: "M0 100 L0 0 M0 0 A100 100 0 0 1 100 100 M0 100 H100" },
  { id: "door-double", name: "Double door", group: "Openings", vb: [100, 50], size: [1.6, 0.8], d: "M0 50 V0 A50 50 0 0 1 50 50 M100 50 V0 A50 50 0 0 0 50 50 M0 50 H100" },
  { id: "door-sliding", name: "Sliding door", group: "Openings", vb: [100, 16], size: [1.8, 0.2], d: "M0 0 H100 V16 H0 Z M4 5 H56 M44 11 H96" },
  { id: "door-pocket", name: "Pocket door", group: "Openings", vb: [200, 16], size: [1.8, 0.15], d: "M0 0 V16 M100 0 H200 V16 H100 M8 8 H150 M100 0 V4 M100 12 V16" },
  { id: "door-bifold", name: "Bi-fold door", group: "Openings", vb: [100, 30], size: [1.2, 0.36], d: "M0 30 H100 M0 30 L25 4 L50 30 L75 4 L100 30" },
  { id: "door-revolving", name: "Revolving door", group: "Openings", vb: [100, 100], size: [2.0, 2.0], d: `${circle(50, 50, 50)} M50 0 V100 M0 50 H100` },
  { id: "door-garage", name: "Garage door", group: "Openings", vb: [250, 200], size: [2.5, 2.0], d: `${rect(0, 0, 250, 12)} ${dashed(10, 12, 10, 200, 12, 8)} ${dashed(240, 12, 240, 200, 12, 8)}` },
  { id: "window", name: "Window", group: "Openings", vb: [100, 16], size: [1.2, 0.2], d: "M0 0 H100 V16 H0 Z M0 8 H100" },
  { id: "window-casement", name: "Casement window", group: "Openings", vb: [100, 66], size: [1.0, 0.66], d: "M0 50 H100 V66 H0 Z M0 58 H100 M0 50 V0 A50 50 0 0 1 50 50 M100 50 V0 A50 50 0 0 0 50 50" },
  { id: "opening", name: "Wall opening", group: "Openings", vb: [100, 16], size: [1.0, 0.2], d: `M0 0 V16 M100 0 V16 ${dashed(0, 0, 100, 0)} ${dashed(0, 16, 100, 16)}` },

  // Structure
  { id: "column", name: "Column", group: "Structure", vb: [100, 100], size: [0.4, 0.4], d: "M0 0 H100 V100 H0 Z M0 0 L100 100 M100 0 L0 100" },
  { id: "column-round", name: "Round column", group: "Structure", vb: [100, 100], size: [0.4, 0.4], d: `${circle(50, 50, 50)} M15 15 L85 85 M85 15 L15 85` },
  { id: "column-steel", name: "Steel column", group: "Structure", vb: [100, 100], size: [0.3, 0.3], d: "M0 0 H100 V14 H57 V86 H100 V100 H0 V86 H43 V14 H0 Z", fill: "#111827" },
  { id: "beam", name: "Beam above", group: "Structure", vb: [300, 30], size: [3.0, 0.3], d: `${dashed(0, 0, 300, 0, 14, 8)} ${dashed(0, 30, 300, 30, 14, 8)} M0 0 V30 M300 0 V30` },
  {
    id: "stairs", name: "Stairs", group: "Structure", vb: [100, 280], size: [1.0, 2.8],
    d: "M0 0 H100 V280 H0 Z " + Array.from({ length: 13 }, (_, i) => `M0 ${(i + 1) * 20} H100`).join(" ") + " M50 270 V12 M40 26 L50 12 L60 26",
  },
  {
    id: "stairs-l", name: "L-shaped stairs", group: "Structure", vb: [200, 200], size: [2.0, 2.0],
    d: "M0 0 H200 V100 H100 V200 H0 Z " + Array.from({ length: 5 }, (_, i) => `M0 ${100 + i * 20} H100 M${100 + i * 20} 0 V100`).join(" ") + " M50 190 V50 H186 M172 40 L186 50 L172 60",
  },
  {
    id: "stairs-u", name: "U-shaped stairs", group: "Structure", vb: [200, 280], size: [2.0, 2.8],
    d: "M0 0 H200 V280 H0 Z M100 80 V280 " + Array.from({ length: 10 }, (_, i) => `M0 ${80 + i * 20} H200`).join(" ") + " M50 270 V40 H150 V266 M140 252 L150 266 L160 252",
  },
  {
    id: "stairs-spiral", name: "Spiral stairs", group: "Structure", vb: [100, 100], size: [1.6, 1.6],
    d: `${circle(50, 50, 50)} ${circle(50, 50, 7)} ` + Array.from({ length: 12 }, (_, i) => { const [x0, y0] = polar(50, 50, 7, (i * Math.PI) / 6), [x1, y1] = polar(50, 50, 50, (i * Math.PI) / 6); return `M${x0} ${y0} L${x1} ${y1}`; }).join(" "),
  },
  { id: "ramp", name: "Ramp", group: "Structure", vb: [120, 360], size: [1.2, 3.6], d: `${rect(0, 0, 120, 360)} M60 345 V15 ${ARROW_UP(60, 15)} M20 345 L60 300 L100 345` },
  { id: "lift", name: "Lift", group: "Structure", vb: [100, 100], size: [1.6, 1.6], d: `${rect(0, 0, 100, 100)} ${rect(10, 10, 80, 80)} M10 10 L90 90 M90 10 L10 90` },
  { id: "fireplace", name: "Fireplace", group: "Structure", vb: [150, 80], size: [1.5, 0.8], d: `${rect(0, 0, 150, 50)} M35 50 L45 15 H105 L115 50 M20 50 V78 H130 V50` },

  // Bath
  { id: "toilet", name: "Toilet", group: "Bath", vb: [60, 100], size: [0.4, 0.7], d: "M5 0 H55 V22 H5 Z M30 28 C58 28 58 98 30 98 C2 98 2 28 30 28 Z" },
  { id: "bidet", name: "Bidet", group: "Bath", vb: [40, 60], size: [0.38, 0.56], d: `${rect(0, 0, 40, 10)} M20 14 C40 14 40 58 20 58 C0 58 0 14 20 14 Z ${circle(20, 34, 3)}` },
  { id: "urinal", name: "Urinal", group: "Bath", vb: [40, 35], size: [0.4, 0.35], d: `${rect(0, 0, 40, 6)} M4 6 V14 Q4 33 20 33 Q36 33 36 14 V6 ${circle(20, 18, 2.5)}` },
  { id: "sink", name: "Washbasin", group: "Bath", vb: [100, 70], size: [0.6, 0.45], d: "M0 0 H100 V70 H0 Z M18 14 H82 Q90 14 90 24 V52 Q90 62 80 62 H20 Q10 62 10 52 V24 Q10 14 18 14 Z M50 4 V12" },
  { id: "sink-double", name: "Double vanity", group: "Bath", vb: [140, 55], size: [1.4, 0.55], d: `${rect(0, 0, 140, 55)} ${ellipse(35, 31, 22, 16)} ${ellipse(105, 31, 22, 16)} M35 4 V13 M105 4 V13` },
  { id: "bathtub", name: "Bathtub", group: "Bath", vb: [170, 75], size: [1.7, 0.75], d: "M0 0 H170 V75 H0 Z M8 8 H138 Q162 8 162 37.5 Q162 67 138 67 H8 Z M24 37.5 m-4 0 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0" },
  { id: "shower", name: "Shower", group: "Bath", vb: [100, 100], size: [0.9, 0.9], d: "M0 0 H100 V100 H0 Z M0 0 L100 100 M100 0 L0 100 " + circle(50, 50, 6) },
  { id: "shower-quadrant", name: "Corner shower", group: "Bath", vb: [90, 90], size: [0.9, 0.9], d: `M0 0 H90 A90 90 0 0 1 0 90 Z ${circle(28, 28, 4)}` },

  // Kitchen
  { id: "counter", name: "Counter with hob", group: "Kitchen", vb: [240, 60], size: [2.4, 0.6], d: "M0 0 H240 V60 H0 Z " + [circle(150, 18, 9), circle(178, 18, 9), circle(150, 44, 9), circle(178, 44, 9)].join(" ") + " M20 10 H90 V50 H20 Z M55 4 V10" },
  { id: "sink-kitchen", name: "Double sink", group: "Kitchen", vb: [120, 60], size: [1.2, 0.6], d: `${rect(0, 0, 120, 60)} ${rect(8, 12, 48, 40)} ${rect(64, 12, 48, 40)} M60 3 V12 ${circle(32, 32, 3)} ${circle(88, 32, 3)}` },
  { id: "cooktop", name: "Hob", group: "Kitchen", vb: [60, 60], size: [0.6, 0.6], d: `${rect(0, 0, 60, 60)} ${circle(17, 17, 9)} ${circle(43, 17, 7)} ${circle(17, 43, 7)} ${circle(43, 43, 10)}` },
  { id: "fridge", name: "Fridge", group: "Kitchen", vb: [60, 65], size: [0.6, 0.65], d: "M0 0 H60 V65 H0 Z M0 10 H60 M10 0 L50 10 M50 0 L10 10" },
  { id: "fridge-double", name: "Double fridge", group: "Kitchen", vb: [90, 70], size: [0.9, 0.7], d: `${rect(0, 0, 90, 70)} M0 10 H90 M45 10 V70 M10 0 L80 10 M80 0 L10 10` },
  { id: "island", name: "Island & stools", group: "Kitchen", vb: [200, 140], size: [2.0, 1.4], d: `${rect(0, 0, 200, 90)} ${circle(45, 120, 15)} ${circle(100, 120, 15)} ${circle(155, 120, 15)}` },

  // Utility
  { id: "washer", name: "Washing machine", group: "Utility", vb: [60, 60], size: [0.6, 0.6], d: `${rect(0, 0, 60, 60)} M0 12 H60 ${circle(30, 36, 18)} ${circle(30, 36, 11)}` },
  { id: "dryer", name: "Dryer", group: "Utility", vb: [60, 60], size: [0.6, 0.6], d: `${rect(0, 0, 60, 60)} M0 12 H60 ${circle(30, 36, 18)} M20 32 H40 M20 40 H40` },
  { id: "water-heater", name: "Water heater", group: "Utility", vb: [60, 60], size: [0.55, 0.55], d: `${circle(30, 30, 30)} ${circle(30, 30, 20)} M30 10 V50` },
  { id: "ac-unit", name: "AC unit", group: "Utility", vb: [90, 35], size: [0.9, 0.35], d: `${rect(0, 0, 90, 35)} ${circle(60, 17.5, 13)} M60 4.5 V30.5 M47 17.5 H73 M10 6 V29 M18 6 V29 M26 6 V29 M34 6 V29` },

  // Furniture
  { id: "bed-double", name: "Double bed", group: "Furniture", vb: [160, 200], size: [1.6, 2.0], d: "M0 0 H160 V200 H0 Z M10 8 H74 V40 H10 Z M86 8 H150 V40 H86 Z M0 52 H160" },
  { id: "bed-king", name: "King bed", group: "Furniture", vb: [180, 200], size: [1.8, 2.0], d: "M0 0 H180 V200 H0 Z M10 8 H84 V40 H10 Z M96 8 H170 V40 H96 Z M0 52 H180" },
  { id: "bed-single", name: "Single bed", group: "Furniture", vb: [90, 200], size: [0.9, 2.0], d: "M0 0 H90 V200 H0 Z M12 8 H78 V40 H12 Z M0 52 H90" },
  { id: "crib", name: "Cot", group: "Furniture", vb: [70, 130], size: [0.7, 1.3], d: `${rect(0, 0, 70, 130)} ${rect(6, 6, 58, 118)}` },
  { id: "nightstand", name: "Bedside table", group: "Furniture", vb: [50, 40], size: [0.5, 0.4], d: `${rect(0, 0, 50, 40)} ${circle(25, 20, 10)} M18 20 H32 M25 13 V27` },
  { id: "wardrobe", name: "Wardrobe", group: "Furniture", vb: [120, 60], size: [1.2, 0.6], d: "M0 0 H120 V60 H0 Z M60 0 V60 M8 30 H52 M68 30 H112" },
  { id: "sofa", name: "Sofa", group: "Furniture", vb: [200, 90], size: [2.0, 0.9], d: "M0 0 H200 V90 H0 Z M0 25 H200 M20 25 V90 M180 25 V90 M100 25 V90" },
  { id: "sofa-corner", name: "Corner sofa", group: "Furniture", vb: [260, 200], size: [2.6, 2.0], d: "M0 0 H260 V90 H90 V200 H0 Z M25 200 V25 H260 M90 25 V90 M175 25 V90 M240 25 V90 M25 90 H90 M25 145 H90 M25 180 H90" },
  { id: "armchair", name: "Armchair", group: "Furniture", vb: [90, 90], size: [0.85, 0.85], d: "M0 0 H90 V90 H0 Z M0 25 H90 M18 25 V90 M72 25 V90" },
  { id: "coffee-table", name: "Coffee table", group: "Furniture", vb: [120, 60], size: [1.2, 0.6], d: `${rect(0, 0, 120, 60)} ${rect(8, 8, 104, 44)}` },
  { id: "tv-unit", name: "TV unit", group: "Furniture", vb: [180, 45], size: [1.8, 0.45], d: `${rect(0, 0, 180, 36)} ${rect(35, 39, 110, 6)} M60 0 V36 M120 0 V36` },
  { id: "chair", name: "Chair", group: "Furniture", vb: [50, 50], size: [0.45, 0.45], d: `${rect(0, 0, 50, 10)} ${rect(5, 10, 40, 40)}` },
  { id: "dining", name: "Table & 4 chairs", group: "Furniture", vb: [160, 160], size: [1.6, 1.6], d: "M40 30 H120 V130 H40 Z M10 45 H32 V70 H10 Z M10 90 H32 V115 H10 Z M128 45 H150 V70 H128 Z M128 90 H150 V115 H128 Z" },
  { id: "dining-6", name: "Table & 6 chairs", group: "Furniture", vb: [240, 160], size: [2.4, 1.6], d: `${rect(30, 40, 180, 80)} ` + [45, 105, 165].map((x) => `${rect(x, 8, 30, 24)} ${rect(x, 128, 30, 24)}`).join(" ") },
  { id: "dining-round", name: "Round table & 4 chairs", group: "Furniture", vb: [160, 160], size: [1.6, 1.6], d: `${circle(80, 80, 45)} ${rect(65, 8, 30, 22)} ${rect(65, 130, 30, 22)} ${rect(8, 65, 22, 30)} ${rect(130, 65, 22, 30)}` },
  { id: "desk", name: "Desk & chair", group: "Furniture", vb: [140, 120], size: [1.4, 1.2], d: "M0 0 H140 V60 H0 Z M50 72 H90 V114 H50 Z M50 72 Q70 66 90 72" },
  { id: "bookshelf", name: "Bookshelf", group: "Furniture", vb: [100, 30], size: [1.0, 0.3], d: `${rect(0, 0, 100, 30)} M33 0 V30 M67 0 V30 M0 30 L33 0 M33 30 L67 0 M67 30 L100 0` },
  { id: "piano", name: "Upright piano", group: "Furniture", vb: [150, 95], size: [1.5, 0.95], d: `${rect(0, 0, 150, 60)} M0 45 H150 ` + Array.from({ length: 14 }, (_, i) => `M${10 + i * 10} 45 V60`).join(" ") + ` ${rect(45, 70, 60, 25)}` },
  { id: "plant", name: "Potted plant", group: "Furniture", vb: [60, 60], size: [0.5, 0.5], d: `${circle(30, 30, 29)} ${leaves(30, 30, 25, 6)}` },

  // Site
  { id: "tree", name: "Tree", group: "Site", vb: [100, 100], size: [4, 4], d: `${circle(50, 50, 48)} ${circle(50, 50, 30)} M50 38 V62 M38 50 H62` },
  { id: "tree-conifer", name: "Conifer", group: "Site", vb: [100, 100], size: [3, 3], d: `${spiky(50, 50, 50, 36, 16)} ${circle(50, 50, 4)}` },
  { id: "shrub", name: "Shrub", group: "Site", vb: [100, 100], size: [1.5, 1.5], d: `${scalloped(50, 50, 42, 9)} ${circle(50, 50, 3)}` },
  { id: "car", name: "Car", group: "Site", vb: [180, 450], size: [1.8, 4.5], d: "M20 0 H160 Q180 0 180 30 V420 Q180 450 160 450 H20 Q0 450 0 420 V30 Q0 0 20 0 Z M15 110 Q90 80 165 110 L155 170 H25 Z M25 330 H155 L165 380 Q90 400 15 380 Z" },
  { id: "parking", name: "Parking bay", group: "Site", vb: [250, 500], size: [2.5, 5.0], d: "M0 500 V0 H250 V500" },
  { id: "bench", name: "Bench", group: "Site", vb: [180, 50], size: [1.8, 0.5], d: `${rect(0, 0, 180, 50)} M0 12.5 H180 M0 25 H180 M0 37.5 H180` },
  { id: "pool", name: "Pool", group: "Site", vb: [400, 800], size: [4, 8], d: `${rect(0, 0, 400, 800)} ${rect(15, 15, 370, 770)} M330 15 V75 M360 15 V75 M330 35 H360 M330 55 H360` },

  // Annotation
  { id: "north", name: "North arrow", group: "Annotation", vb: [60, 100], size: [1.2, 2.0], d: "M30 0 L58 95 L30 78 Z", fill: "#111827" },
  { id: "north-outline", name: "North arrow (outline)", group: "Annotation", vb: [60, 100], size: [1.2, 2.0], d: "M30 0 L58 95 L30 78 L2 95 Z M30 0 V78" },
  { id: "section", name: "Section marker", group: "Annotation", vb: [120, 60], size: [1.6, 0.8], d: `${circle(30, 30, 28)} M2 30 H58 M58 30 H120 M106 22 L120 30 L106 38` },
  { id: "elevation", name: "Elevation marker", group: "Annotation", vb: [100, 100], size: [1.2, 1.2], d: `M50 0 L100 50 L50 100 L0 50 Z ${circle(50, 50, 28)} M22 50 H78` },
  { id: "detail", name: "Detail callout", group: "Annotation", vb: [80, 80], size: [1.0, 1.0], d: `${circle(40, 40, 38)} M2 40 H78` },
  { id: "grid", name: "Grid line", group: "Annotation", vb: [60, 160], size: [0.75, 2.0], d: `${circle(30, 30, 28)} M30 58 V160` },
  { id: "level", name: "Level marker", group: "Annotation", vb: [120, 40], size: [1.6, 0.55], d: "M0 0 H40 L20 34 Z M40 0 H120", fill: "#111827" },
  { id: "revision", name: "Revision triangle", group: "Annotation", vb: [60, 52], size: [0.6, 0.52], d: "M30 0 L60 52 H0 Z" },
  { id: "entrance", name: "Entrance arrow", group: "Annotation", vb: [60, 100], size: [0.9, 1.5], d: "M30 0 L60 40 H42 V100 H18 V40 H0 Z", fill: "#111827" },
  { id: "break", name: "Break line", group: "Annotation", vb: [200, 40], size: [3.0, 0.6], d: "M0 20 H90 L95 4 L105 36 L110 20 H200" },
  { id: "scale-bar", name: "Scale bar (5 m)", group: "Annotation", vb: [250, 20], size: [5.0, 0.4], d: `${rect(0, 0, 250, 10)} ` + Array.from({ length: 6 }, (_, i) => `M${i * 50} 0 V20`).join(" ") + " M0 5 H250" },
];

export const SYMBOL_BY_ID = new Map(SYMBOLS.map((s) => [s.id, s]));
