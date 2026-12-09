import { makeElement, type BaseElement, type BoardElement, type CardStatus, type ConnectorElement, type TableElement, type TopicElement } from "./types";

// ── Building blocks ─────────────────────────────────────────────────────────

export const Y = { yellow: "#fde68a", pink: "#fbcfe8", blue: "#bfdbfe", green: "#bbf7d0", violet: "#ddd6fe", orange: "#fed7aa", gray: "#e5e7eb" };

export class Builder {
  els: BoardElement[] = [];
  private z = 1;
  add<T extends BoardElement>(e: T): T {
    e.z = this.z++;
    this.els.push(e);
    return e;
  }
  frame(x: number, y: number, w: number, h: number, text: string, fill = "#ffffff") {
    return this.add(makeElement("frame", x, y, { width: w, height: h, text, fill }));
  }
  title(x: number, y: number, text: string, size = 44, w = 1200, color = "#0f172a") {
    return this.add(makeElement("text", x, y, { width: w, height: Math.round(size * 1.35), text, fontSize: size, stroke: color, align: "left" }));
  }
  text(x: number, y: number, w: number, text: string, size = 18, color = "#475569", align: "left" | "center" | "right" = "left") {
    const lines = text.split("\n").length;
    return this.add(makeElement("text", x, y, { width: w, height: Math.round(size * 1.4 * lines + 8), text, fontSize: size, stroke: color, align }));
  }
  note(x: number, y: number, text: string, fill = Y.yellow, size = 160) {
    return this.add(makeElement("sticky", x, y, { width: size, height: size, text, fill, fontSize: text.length > 60 ? 14 : 16 }));
  }
  box(x: number, y: number, w: number, h: number, text = "", fill = "#ffffff", stroke = "#cbd5e1", fontSize = 16, type: "rect" | "ellipse" | "diamond" = "rect") {
    return this.add(makeElement(type, x, y, { width: w, height: h, text, fill, stroke, fontSize }));
  }
  /** A filled band, with no outline (headers, bars, zones). */
  band(x: number, y: number, w: number, h: number, fill: string, text = "", fontSize = 18) {
    return this.box(x, y, w, h, text, fill, fill, fontSize);
  }
  card(x: number, y: number, text: string, status: CardStatus = "todo", stroke = "#2563eb", w = 240) {
    return this.add(makeElement("card", x, y, { width: w, height: 104, text, status, stroke }));
  }
  table(x: number, y: number, w: number, cells: string[][], extra: Partial<BaseElement> = {}) {
    return this.add(makeElement("table", x, y, { width: w, height: 34 * cells.length, cells, header: true, fontSize: 14, ...extra } as Partial<BoardElement>) as TableElement);
  }
  line(a: BoardElement, b: BoardElement, opts: Partial<ConnectorElement> = {}) {
    const c = makeElement("connector", 0, 0) as ConnectorElement;
    return this.add({
      ...c, stroke: "#475569", arrowEnd: true, arrowStart: false,
      from: { id: a.id, x: a.x + a.width / 2, y: a.y + a.height / 2 },
      to: { id: b.id, x: b.x + b.width / 2, y: b.y + b.height / 2 },
      ...opts,
    } as ConnectorElement);
  }
  /** A free line between two points (axes, dividers). */
  rule(x1: number, y1: number, x2: number, y2: number, stroke = "#334155", arrow = false, weight = 3) {
    const c = makeElement("connector", 0, 0) as ConnectorElement;
    return this.add({ ...c, stroke, weight, arrowEnd: arrow, arrowStart: false, from: { x: x1, y: y1 }, to: { x: x2, y: y2 } } as ConnectorElement);
  }
  topic(x: number, y: number, text: string, level: number, root: TopicElement | null, color: string) {
    const t = makeElement("topic", x, y, {
      width: level === 0 ? 220 : 180, height: level === 0 ? 60 : 44, text, fontSize: level === 0 ? 20 : 15,
      fill: level === 0 ? "#0f8573" : "#ffffff", stroke: level === 0 ? "#0f8573" : color,
    }) as TopicElement;
    t.root = root?.id ?? t.id;
    t.level = level;
    return this.add(t);
  }
}

/** Columns of frames, one note each (kanban, retro). */
export function columns(titles: string[], colors: string[]): BoardElement[] {
  const b = new Builder();
  titles.forEach((t, i) => {
    const x = i * 440;
    b.frame(x, 0, 400, 640, t);
    b.note(x + 30, 60, `Add a note to “${t}”`, colors[i % colors.length], 180);
  });
  return b.els;
}

/** A 2 by 2 matrix with labelled axes and quadrants. */
export function matrix(b: Builder, x: number, y: number, size: number, axes: { x: [string, string]; y: [string, string] },
  quadrants: { title: string; hint: string; fill: string }[], notes: string[][]) {
  const h = size / 2;
  // quadrants: top-left, top-right, bottom-left, bottom-right
  const pos = [[0, 0], [h, 0], [0, h], [h, h]];
  quadrants.forEach((q, i) => {
    const [qx, qy] = pos[i];
    b.band(x + qx + 6, y + qy + 6, h - 12, h - 12, q.fill);
    b.text(x + qx + 30, y + qy + 24, h - 60, q.title, 26, "#0f172a");
    b.text(x + qx + 30, y + qy + 64, h - 60, q.hint, 15);
    (notes[i] ?? []).forEach((n, j) => b.note(x + qx + 30 + j * 175, y + qy + h - 200, n, "#ffffff", 150));
  });
  b.rule(x - 30, y + size + 30, x + size + 40, y + size + 30, "#334155", true);
  b.rule(x - 30, y + size + 30, x - 30, y - 40, "#334155", true);
  b.text(x, y + size + 44, h, axes.x[0], 16, "#334155");
  b.text(x + h, y + size + 44, h, axes.x[1], 16, "#334155", "right");
  b.text(x - 260, y + size - 30, 220, axes.y[0], 16, "#334155", "right");
  b.text(x - 260, y, 220, axes.y[1], 16, "#334155", "right");
}
