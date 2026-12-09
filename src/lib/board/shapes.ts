// Extra diagram shapes, generated at the element's real size so strokes don't distort.
export type ShapeDef = {
  id: string;
  name: string;
  /** Other words the shape picker's search finds it by. */
  keywords?: string;
  /** The outline, filled with the shape's color. */
  path: (w: number, h: number) => string;
  /** Inner lines, drawn over the fill and never filled themselves. */
  lines?: (w: number, h: number) => string;
  /** Parts filled with the line color, like the dot of an end point. */
  solid?: (w: number, h: number) => string;
  /** Lines only, never filled: braces, brackets. */
  open?: boolean;
  /** Size of a shape put down with a plain click, when it isn't the usual 160 × 120. */
  size?: [number, number];
};

const f = (n: number) => +n.toFixed(1);

function star(w: number, h: number) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.5 : 0.21;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(w / 2 + Math.cos(a) * r * w).toFixed(1)} ${(h / 2 + Math.sin(a) * r * h * 1.05 + h * 0.03).toFixed(1)}`);
  }
  return `M${pts.join(" L")} Z`;
}

function polygon(n: number, w: number, h: number, turn = 0) {
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + turn + (i * 2 * Math.PI) / n;
    pts.push(`${(w / 2 + (Math.cos(a) * w) / 2).toFixed(1)} ${(h / 2 + (Math.sin(a) * h) / 2).toFixed(1)}`);
  }
  return `M${pts.join(" L")} Z`;
}

/** An ellipse filling the box (or a smaller one around its middle). */
function ellipse(w: number, h: number, k = 1) {
  const rx = (w / 2) * k, ry = (h / 2) * k, cx = w / 2, cy = h / 2;
  return `M${f(cx - rx)} ${f(cy)} A${f(rx)} ${f(ry)} 0 1 1 ${f(cx + rx)} ${f(cy)} A${f(rx)} ${f(ry)} 0 1 1 ${f(cx - rx)} ${f(cy)} Z`;
}

function roundRect(w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  return `M${f(r)} 0 H${f(w - r)} A${f(r)} ${f(r)} 0 0 1 ${f(w)} ${f(r)} V${f(h - r)} A${f(r)} ${f(r)} 0 0 1 ${f(w - r)} ${f(h)} H${f(r)} A${f(r)} ${f(r)} 0 0 1 0 ${f(h - r)} V${f(r)} A${f(r)} ${f(r)} 0 0 1 ${f(r)} 0 Z`;
}

/** A puffy cloud: round bumps on an ellipse, kept inside the box. */
function cloud(w: number, h: number) {
  const n = 9, bump = 0.2;
  const rx = w * (0.5 - bump * 0.45), ry = h * (0.5 - bump * 0.45);
  const pts = Array.from({ length: n }, (_, i) => {
    const a = Math.PI + (i * 2 * Math.PI) / n;
    return [w / 2 + Math.cos(a) * rx, h / 2 + Math.sin(a) * ry];
  });
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 1; i <= n; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i % n];
    const r = Math.hypot(x1 - x0, y1 - y0) * 0.6;
    d += ` A${f(r)} ${f(r)} 0 0 1 ${f(x1)} ${f(y1)}`;
  }
  return `${d} Z`;
}

function brace(w: number, h: number, right: boolean) {
  const x = (v: number) => f(right ? w - v : v);
  return `M${x(w)} 0 Q${x(w / 2)} 0 ${x(w / 2)} ${f(h * 0.1)} V${f(h * 0.4)} Q${x(w / 2)} ${f(h / 2)} ${x(0)} ${f(h / 2)}`
    + ` Q${x(w / 2)} ${f(h / 2)} ${x(w / 2)} ${f(h * 0.6)} V${f(h * 0.9)} Q${x(w / 2)} ${f(h)} ${x(w)} ${f(h)}`;
}

/** The wavy-bottomed sheet of the document shape, in a box. */
function sheet(x: number, y: number, w: number, h: number) {
  return `M${f(x)} ${f(y)} H${f(x + w)} V${f(y + h * 0.85)} Q${f(x + w * 0.75)} ${f(y + h * 0.7)} ${f(x + w / 2)} ${f(y + h * 0.85)} T${f(x)} ${f(y + h * 0.85)} Z`;
}

function documents(w: number, h: number) {
  const o = Math.min(w, h) * 0.07;
  const fw = w - 2 * o, fh = h - 2 * o;
  const bottom = (dy: number) => f(dy + fh * 0.78);
  return `M${f(2 * o)} ${f(o)} V0 H${f(w)} V${bottom(0)} H${f(w - o)}`
    + ` M${f(o)} ${f(2 * o)} V${f(o)} H${f(w - o)} V${bottom(o)} H${f(w - 2 * o)} ${sheet(0, 2 * o, fw, fh)}`;
}

const arrowLeft = (w: number, h: number) => `M${w} ${h * 0.3} H${w * 0.35} V0 L0 ${h / 2} L${w * 0.35} ${h} V${h * 0.7} H${w} Z`;
const arrowBoth = (w: number, h: number) =>
  `M0 ${h / 2} L${w * 0.25} 0 V${h * 0.3} H${w * 0.75} V0 L${w} ${h / 2} L${w * 0.75} ${h} V${h * 0.7} H${w * 0.25} V${h} Z`;
const D = Math.SQRT1_2;

export const SHAPES: ShapeDef[] = [
  { id: "triangle", name: "Triangle", keywords: "extract", path: (w, h) => `M${w / 2} 0 L${w} ${h} L0 ${h} Z` },
  { id: "hexagon", name: "Hexagon", keywords: "preparation", path: (w, h) => `M${w * 0.25} 0 H${w * 0.75} L${w} ${h / 2} L${w * 0.75} ${h} H${w * 0.25} L0 ${h / 2} Z` },
  { id: "pentagon", name: "Pentagon", path: (w, h) => polygon(5, w, h), size: [140, 140] },
  { id: "parallelogram", name: "Parallelogram", keywords: "data input output", path: (w, h) => `M${w * 0.2} 0 H${w} L${w * 0.8} ${h} H0 Z` },
  { id: "trapezoid", name: "Trapezoid", path: (w, h) => `M${w * 0.2} 0 H${w * 0.8} L${w} ${h} H0 Z` },
  {
    id: "cylinder", name: "Database", keywords: "cylinder storage disk can", path: (w, h) => {
      const ry = Math.min(h * 0.15, 24);
      return `M0 ${ry} A${w / 2} ${ry} 0 0 1 ${w} ${ry} V${h - ry} A${w / 2} ${ry} 0 0 1 0 ${h - ry} Z`;
    },
    lines: (w, h) => { const ry = Math.min(h * 0.15, 24); return `M0 ${ry} A${w / 2} ${ry} 0 0 0 ${w} ${ry}`; },
  },
  { id: "star", name: "Star", path: star, size: [140, 140] },
  { id: "arrow", name: "Block arrow", keywords: "right arrow", path: (w, h) => `M0 ${h * 0.3} H${w * 0.65} V0 L${w} ${h / 2} L${w * 0.65} ${h} V${h * 0.7} H0 Z` },
  { id: "chevron", name: "Chevron", keywords: "step process arrow", path: (w, h) => `M0 0 H${w * 0.75} L${w} ${h / 2} L${w * 0.75} ${h} H0 L${w * 0.25} ${h / 2} Z` },
  { id: "callout", name: "Speech bubble", keywords: "callout comment chat", path: (w, h) => `M0 0 H${w} V${h * 0.75} H${w * 0.38} L${w * 0.15} ${h} L${w * 0.2} ${h * 0.75} H0 Z` },
  { id: "document", name: "Document", keywords: "page paper", path: (w, h) => `M0 0 H${w} V${h * 0.85} Q${w * 0.75} ${h * 0.7} ${w / 2} ${h * 0.85} T0 ${h * 0.85} Z` },
  { id: "plus", name: "Cross", keywords: "plus add", path: (w, h) => `M${w / 3} 0 H${(2 * w) / 3} V${h / 3} H${w} V${(2 * h) / 3} H${(2 * w) / 3} V${h} H${w / 3} V${(2 * h) / 3} H0 V${h / 3} H${w / 3} Z`, size: [120, 120] },

  // Basic shapes
  { id: "rounded", name: "Rounded rectangle", keywords: "alternate process box", path: (w, h) => roundRect(w, h, Math.min(w, h) * 0.2), size: [180, 120] },
  { id: "arrow-left", name: "Left arrow", keywords: "block arrow back", path: arrowLeft },
  { id: "arrow-both", name: "Double arrow", keywords: "left right arrow block", path: arrowBoth, size: [180, 100] },
  { id: "octagon", name: "Octagon", keywords: "stop", path: (w, h) => polygon(8, w, h, Math.PI / 8), size: [140, 140] },
  { id: "tag", name: "Tag", keywords: "pentagon arrow label flag", path: (w, h) => `M0 0 H${w * 0.75} L${w} ${h / 2} L${w * 0.75} ${h} H0 Z`, size: [180, 90] },
  { id: "cloud-shape", name: "Cloud", keywords: "idea thought", path: cloud, size: [180, 120] },
  { id: "note", name: "Note", keywords: "page folded corner sheet", path: (w, h) => { const c = Math.min(w, h) * 0.22; return `M0 0 H${w - c} L${w} ${c} V${h} H0 Z`; },
    lines: (w, h) => { const c = Math.min(w, h) * 0.22; return `M${w - c} 0 V${c} H${w}`; }, size: [140, 160] },
  { id: "brace-left", name: "Left brace", keywords: "curly bracket {", path: (w, h) => brace(w, h, false), open: true, size: [50, 160] },
  { id: "brace-right", name: "Right brace", keywords: "curly bracket }", path: (w, h) => brace(w, h, true), open: true, size: [50, 160] },
  { id: "header-box", name: "Box with header", keywords: "container card class entity table title", path: (w, h) => `M0 0 H${w} V${h} H0 Z`, lines: (w, h) => `M0 ${Math.min(h * 0.25, 40)} H${w}`, size: [180, 140] },

  // Flowchart
  { id: "terminator", name: "Terminator", keywords: "start end pill stadium rounded", path: (w, h) => roundRect(w, h, h / 2), size: [180, 80] },
  { id: "predefined", name: "Predefined process", keywords: "subroutine function", path: (w, h) => `M0 0 H${w} V${h} H0 Z`, lines: (w, h) => `M${w * 0.1} 0 V${h} M${w * 0.9} 0 V${h}`, size: [180, 100] },
  { id: "documents", name: "Multiple documents", keywords: "pages stack", path: documents, size: [180, 130] },
  { id: "manual-input", name: "Manual input", keywords: "keyboard entry", path: (w, h) => `M0 ${h * 0.28} L${w} 0 V${h} H0 Z`, size: [180, 100] },
  { id: "drum", name: "Direct access storage", keywords: "drum cylinder horizontal disk", path: (w, h) => {
    const rx = Math.min(w * 0.12, 22);
    return `M${rx} 0 H${w - rx} A${rx} ${h / 2} 0 0 1 ${w - rx} ${h} H${rx} A${rx} ${h / 2} 0 0 1 ${rx} 0 Z`;
  }, lines: (w, h) => { const rx = Math.min(w * 0.12, 22); return `M${w - rx} 0 A${rx} ${h / 2} 0 0 0 ${w - rx} ${h}`; }, size: [180, 100] },
  { id: "internal-storage", name: "Internal storage", keywords: "memory", path: (w, h) => `M0 0 H${w} V${h} H0 Z`, lines: (w, h) => `M${Math.min(w * 0.15, 24)} 0 V${h} M0 ${Math.min(h * 0.2, 24)} H${w}`, size: [140, 120] },
  { id: "manual-operation", name: "Manual operation", keywords: "trapezoid", path: (w, h) => `M0 0 H${w} L${w * 0.8} ${h} H${w * 0.2} Z`, size: [180, 100] },
  { id: "delay", name: "Delay", keywords: "wait d", path: (w, h) => `M0 0 H${w / 2} A${w / 2} ${h / 2} 0 0 1 ${w / 2} ${h} H0 Z`, size: [160, 110] },
  { id: "stored-data", name: "Stored data", keywords: "storage", path: (w, h) => {
    const r = w * 0.12;
    return `M${r} 0 H${w} A${r} ${h / 2} 0 0 0 ${w} ${h} H${r} A${r} ${h / 2} 0 0 1 ${r} 0 Z`;
  }, size: [180, 100] },
  { id: "merge", name: "Merge", keywords: "triangle down", path: (w, h) => `M0 0 H${w} L${w / 2} ${h} Z`, size: [130, 110] },
  { id: "connector-circle", name: "Connector", keywords: "circle on-page reference", path: (w, h) => ellipse(w, h), size: [80, 80] },
  { id: "or", name: "Or", keywords: "circle plus", path: (w, h) => ellipse(w, h), lines: (w, h) => `M${w / 2} 0 V${h} M0 ${h / 2} H${w}`, size: [80, 80] },
  { id: "summing", name: "Summing junction", keywords: "circle x cross and", path: (w, h) => ellipse(w, h), lines: (w, h) => {
    const dx = (w / 2) * D, dy = (h / 2) * D;
    return `M${f(w / 2 - dx)} ${f(h / 2 - dy)} L${f(w / 2 + dx)} ${f(h / 2 + dy)} M${f(w / 2 + dx)} ${f(h / 2 - dy)} L${f(w / 2 - dx)} ${f(h / 2 + dy)}`;
  }, size: [80, 80] },
  { id: "loop-limit", name: "Loop limit", keywords: "loop", path: (w, h) => `M${w * 0.15} 0 H${w * 0.85} L${w} ${h * 0.3} V${h} H0 V${h * 0.3} Z`, size: [180, 100] },
  { id: "off-page", name: "Off-page connector", keywords: "reference link page", path: (w, h) => `M0 0 H${w} V${h * 0.6} L${w / 2} ${h} L0 ${h * 0.6} Z`, size: [100, 110] },
  { id: "display", name: "Display", keywords: "screen monitor", path: (w, h) => `M0 ${h / 2} L${w * 0.15} 0 H${w * 0.8} A${w * 0.2} ${h / 2} 0 0 1 ${w * 0.8} ${h} H${w * 0.15} Z`, size: [180, 100] },
  { id: "tape", name: "Sequential access storage", keywords: "magnetic tape q", path: (w, h) => ellipse(w, h), lines: (w, h) => `M${w / 2} ${h} H${w}`, size: [100, 100] },
  { id: "punched-tape", name: "Punched tape", keywords: "paper tape flag wave", path: (w, h) => `M0 ${h * 0.12} Q${w * 0.25} ${h * 0.28} ${w / 2} ${h * 0.12} T${w} ${h * 0.12} V${h * 0.88} Q${w * 0.75} ${h * 0.72} ${w / 2} ${h * 0.88} T0 ${h * 0.88} Z`, size: [180, 100] },
  { id: "card", name: "Card", keywords: "punched card cut corner", path: (w, h) => `M${Math.min(w * 0.2, 36)} 0 H${w} V${h} H0 V${Math.min(h * 0.3, 36)} Z`, size: [180, 100] },
  { id: "collate", name: "Collate", keywords: "hourglass", path: (w, h) => `M0 0 H${w} L0 ${h} H${w} Z`, size: [100, 120] },
  { id: "sort", name: "Sort", keywords: "diamond line", path: (w, h) => `M${w / 2} 0 L${w} ${h / 2} L${w / 2} ${h} L0 ${h / 2} Z`, lines: (w, h) => `M0 ${h / 2} H${w}`, size: [140, 140] },
  { id: "annotation", name: "Annotation", keywords: "comment bracket note [", path: (w, h) => `M${Math.min(w * 0.2, 30)} 0 H0 V${h} H${Math.min(w * 0.2, 30)}`, open: true, size: [180, 100] },
  { id: "start", name: "Start point", keywords: "filled circle dot initial", path: (w, h) => ellipse(w, h), solid: (w, h) => ellipse(w, h), size: [60, 60] },
  { id: "end", name: "End point", keywords: "circle dot final bullseye", path: (w, h) => ellipse(w, h), solid: (w, h) => ellipse(w, h, 0.55), size: [60, 60] },
  { id: "lightning", name: "Communication link", keywords: "lightning bolt flash", path: (w, h) => `M${w * 0.6} 0 L${w * 0.1} ${h * 0.56} H${w * 0.45} L${w * 0.35} ${h} L${w * 0.9} ${h * 0.4} H${w * 0.55} Z`, size: [80, 120] },
  { id: "folder", name: "Folder", keywords: "directory files", path: (w, h) => `M0 ${h * 0.1} Q0 0 ${w * 0.06} 0 H${w * 0.34} L${w * 0.42} ${h * 0.14} H${w} V${h} H0 Z`, size: [160, 120] },
];

export const SHAPE_BY_ID = new Map(SHAPES.map((s) => [s.id, s]));

/** An entry of the shape picker: one of the board's own shape tools, or a diagram shape above. */
export type PickerShape = { tool: "rect" | "ellipse" | "diamond"; name: string; keywords: string; path: (w: number, h: number) => string; size: [number, number] }
  | { tool: "shape"; id: string; name: string; keywords: string; def: ShapeDef };

const TOOL_SHAPES = {
  rect: { name: "Rectangle", keywords: "square box process", path: (w: number, h: number) => `M0 0 H${w} V${h} H0 Z` },
  ellipse: { name: "Circle", keywords: "ellipse oval round", path: (w: number, h: number) => ellipse(w, h) },
  diamond: { name: "Diamond", keywords: "rhombus decision", path: (w: number, h: number) => `M${w / 2} 0 L${w} ${h / 2} L${w / 2} ${h} L0 ${h / 2} Z` },
} as const;

function pick(id: string, name?: string): PickerShape {
  if (id in TOOL_SHAPES) {
    const t = TOOL_SHAPES[id as keyof typeof TOOL_SHAPES];
    return { tool: id as "rect", name: name ?? t.name, keywords: t.keywords, path: t.path, size: [180, 120] };
  }
  const def = SHAPE_BY_ID.get(id)!;
  return { tool: "shape", id, name: name ?? def.name, keywords: def.keywords ?? "", def };
}

/** The shape picker's sections, in the order they are shown. */
export const SHAPE_SECTIONS: { id: string; name: string; shapes: PickerShape[] }[] = [
  {
    id: "basic", name: "Basic shapes", shapes: [
      pick("rect"), pick("rounded"), pick("ellipse"), pick("triangle"), pick("diamond"), pick("callout"),
      pick("parallelogram"), pick("star"), pick("arrow"), pick("arrow-left"), pick("arrow-both"), pick("pentagon"),
      pick("octagon"), pick("hexagon"), pick("trapezoid"), pick("cloud-shape"), pick("plus"), pick("cylinder"),
      pick("brace-left"), pick("brace-right"), pick("chevron"), pick("tag"), pick("note"), pick("header-box"),
    ],
  },
  {
    id: "flowchart", name: "Flowchart", shapes: [
      pick("rect", "Process"), pick("diamond", "Decision"), pick("terminator"), pick("predefined"), pick("document"), pick("documents"),
      pick("parallelogram", "Data (input / output)"), pick("manual-input"), pick("hexagon", "Preparation"), pick("cylinder"), pick("drum"), pick("internal-storage"),
      pick("manual-operation"), pick("delay"), pick("stored-data"), pick("merge"), pick("triangle", "Extract"), pick("connector-circle"),
      pick("off-page"), pick("or"), pick("summing"), pick("loop-limit"), pick("display"), pick("tape"),
      pick("punched-tape"), pick("card"), pick("collate"), pick("sort"), pick("annotation"), pick("lightning"),
      pick("start"), pick("end"), pick("rounded", "Alternate process"), pick("folder"), pick("note"), pick("cloud-shape"),
    ],
  },
];

/** Shapes whose name or keywords hold every word of the search, each listed once. */
/** Shapes whose name or keywords hold every word; `localize` adds the name in the page's language. */
export function searchShapes(q: string, localize: (en: string) => string = (s) => s): PickerShape[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const out: PickerShape[] = [];
  for (const s of SHAPE_SECTIONS.flatMap((x) => x.shapes)) {
    const key = s.tool === "shape" ? s.id : s.tool;
    const text = `${s.name} ${localize(s.name)} ${s.keywords}`.toLowerCase();
    if (seen.has(key + s.name) || !words.every((w) => text.includes(w))) continue;
    seen.add(key + s.name);
    out.push(s);
  }
  return out;
}

/** Color pairs (fill, line) the shape picker puts new shapes down in. */
export const SHAPE_STYLES: { name: string; fill: string; stroke: string }[] = [
  { name: "White", fill: "#ffffff", stroke: "#1f2937" },
  { name: "Blue", fill: "#dbeafe", stroke: "#2563eb" },
  { name: "Teal", fill: "#ccfbf1", stroke: "#0f766e" },
  { name: "Green", fill: "#dcfce7", stroke: "#16a34a" },
  { name: "Yellow", fill: "#fef3c7", stroke: "#d97706" },
  { name: "Red", fill: "#fee2e2", stroke: "#dc2626" },
  { name: "Pink", fill: "#fce7f3", stroke: "#db2777" },
  { name: "Purple", fill: "#ede9fe", stroke: "#7c3aed" },
  { name: "Gray", fill: "#f1f5f9", stroke: "#475569" },
  { name: "Dark", fill: "#1f2937", stroke: "#111827" },
];
export type ShapeStyle = { fill: string; stroke: string };
