import { makeElement, type BoardElement, type ConnectorElement } from "./types";
import { SLIDE_GAP, SLIDE_H, SLIDE_W } from "./slides";

// Slide layouts: each draws one 16:9 slide (a frame with ordinary text and shapes inside it) from a few words of content, in
// one of the themes. The presentation templates, the "Add slide" menu and the AI's presentations are all built from these.
// The look is bold on purpose: heavy headlines, blocks of flat color, a short thick rule, small typewriter labels.

export type SlideLayoutId = "title" | "agenda" | "section" | "points" | "two-column" | "image-text" | "comparison" | "timeline" | "statement" | "closing" | "blank";

export const SLIDE_LAYOUTS: { id: SlideLayoutId; name: string }[] = [
  { id: "title", name: "Title" },
  { id: "agenda", name: "Agenda" },
  { id: "section", name: "Section" },
  { id: "points", name: "Key points" },
  { id: "two-column", name: "Two columns" },
  { id: "image-text", name: "Picture and text" },
  { id: "comparison", name: "Comparison" },
  { id: "timeline", name: "Timeline" },
  { id: "statement", name: "Big statement" },
  { id: "closing", name: "Closing" },
  { id: "blank", name: "Blank slide" },
];

export type SlideColumn = { heading: string; points: string[] };
/** The words on a slide. Which parts a layout uses is listed with each layout below; the rest is ignored. */
export type SlideContent = {
  layout: SlideLayoutId;
  title: string;
  /** A second line: under the title, or as the small label above it. */
  subtitle?: string;
  points?: string[];
  left?: SlideColumn;
  right?: SlideColumn;
  /** Speaker notes, kept on the slide's frame. */
  notes?: string;
};

export type SlideThemeId = "schema" | "night" | "studio";
export type SlideTheme = {
  id: SlideThemeId; name: string;
  /** Background and text of ordinary slides. */
  paper: string; ink: string; muted: string; line: string;
  /** A quiet block of color on the paper. */
  soft: string;
  /** The strong color (blocks, rules, numbers), its darker tone, and the second color used sparingly. */
  accent: string; deep: string; second: string;
  /** Background and text of the title and closing slides. */
  cover: string; onCover: string; coverMuted: string;
  /** Font of headlines; the default sans-serif when missing. */
  headFont?: string;
};

export const SLIDE_THEMES: SlideTheme[] = [
  { id: "schema", name: "Schema", paper: "#ffffff", ink: "#13212b", muted: "#5b6b78", line: "#d5dde3", soft: "#e6f6f2",
    accent: "#0f8573", deep: "#0d6b5e", second: "#f59e0b", cover: "#13212b", onCover: "#ffffff", coverMuted: "#a9bac6" },
  { id: "night", name: "Night", paper: "#13212b", ink: "#ffffff", muted: "#a9bac6", line: "#2c4150", soft: "#1d3140",
    accent: "#14a38b", deep: "#0d6b5e", second: "#f59e0b", cover: "#0f8573", onCover: "#ffffff", coverMuted: "#cbf5ec" },
  { id: "studio", name: "Studio", paper: "#f4efe6", ink: "#1c1917", muted: "#6b635b", line: "#d9cfbf", soft: "#e8dfd0",
    accent: "#c2410c", deep: "#7c2d12", second: "#1c1917", cover: "#1c1917", onCover: "#f4efe6", coverMuted: "#b8ada0", headFont: "serif" },
];
export const slideTheme = (id?: string) => SLIDE_THEMES.find((t) => t.id === id) ?? SLIDE_THEMES[0];

const W = SLIDE_W, H = SLIDE_H, M = 110;

/** How many lines `text` takes at this size and width (an estimate: the board measures for real when it draws). */
export function estLines(text: string, size: number, width: number, bold = false, mono = false): number {
  const per = Math.max(1, Math.floor(width / (size * (mono ? 0.62 : bold ? 0.58 : 0.51))));
  return text.split("\n").reduce((n, para) => {
    let lines = 1, len = 0;
    for (const word of para.split(/\s+/)) {
      const w = Math.min(word.length, per);
      if (len && len + 1 + w > per) { lines++; len = w; } else len += (len ? 1 : 0) + w;
    }
    return n + lines;
  }, 0);
}

type TextOpts = { bold?: boolean; font?: string; align?: "left" | "center" | "right"; maxLines?: number; min?: number };

/** One slide being drawn: adds items inside the frame at (ox, oy), stacked in the order they are added. */
class Slide {
  els: BoardElement[] = [];
  private z = 1;
  constructor(readonly ox: number, readonly oy: number, readonly t: SlideTheme) {}
  add<T extends BoardElement>(e: T): T { e.z = this.z++; this.els.push(e); return e; }
  frame(name: string, fill: string, n: number, notes?: string) {
    const f = makeElement("frame", this.ox, this.oy, { width: W, height: H, text: name.slice(0, 60), fill, stroke: this.t.line, slide: notes ? { n, made: true, notes } : { n, made: true } });
    f.z = 0;
    this.els.push(f);
    return f;
  }
  /** A flat block of color; with text, the text sits in its middle in a color that reads on it. */
  block(x: number, y: number, w: number, h: number, fill: string, text = "", fontSize = 24, extra: Partial<BoardElement> = {}) {
    return this.add(makeElement("rect", this.ox + x, this.oy + y, { width: w, height: h, fill, stroke: fill, text, fontSize, ...extra }));
  }
  /**
   * Text that starts at (x, y). The size steps down until the words fit `maxLines`, and the item is as tall as its words, so
   * the next thing can go under it: returns the y under it.
   */
  text(x: number, y: number, w: number, text: string, size: number, color: string, o: TextOpts = {}) {
    let fs = size;
    const min = o.min ?? Math.round(size * 0.55);
    const mono = o.font === "mono";
    while (o.maxLines && fs > min && estLines(text, fs, w, o.bold, mono) > o.maxLines) fs = Math.max(min, Math.round(fs * 0.9));
    const lines = estLines(text, fs, w, o.bold, mono);
    const height = Math.ceil(fs * 1.25 * lines);
    this.add(makeElement("text", this.ox + x, this.oy + y, {
      width: w, height, text, fontSize: fs, stroke: color, align: o.align ?? "left",
      ...(o.bold ? { bold: true } : {}), ...(o.font ? { font: o.font } : {}),
    }));
    return y + height;
  }
  /** A headline in the theme's headline font. */
  head(x: number, y: number, w: number, text: string, size: number, color: string, maxLines = 2) {
    return this.text(x, y, w, text, size, color, { bold: true, font: this.t.headFont, maxLines });
  }
  /** A small typewriter label in capitals. */
  label(x: number, y: number, w: number, text: string, color: string, size = 22) {
    return this.text(x, y, w, text.toUpperCase(), size, color, { font: "mono", maxLines: 1, min: 14 });
  }
  rule(x1: number, y1: number, x2: number, y2: number, stroke: string, weight = 4) {
    const c = makeElement("connector", 0, 0) as ConnectorElement;
    return this.add({ ...c, width: 0, height: 0, stroke, weight, arrowEnd: false, arrowStart: false, style: "straight",
      from: { x: this.ox + x1, y: this.oy + y1 }, to: { x: this.ox + x2, y: this.oy + y2 } } as ConnectorElement);
  }
  /** The three overlapping squares of the Schema mark, `s` wide each, in the theme's colors. */
  squares(x: number, y: number, s: number, c: [string, string, string]) {
    this.block(x, y + s * 0.25, s, s, c[0]);
    this.block(x + s * 0.44, y, s, s, c[1], "", 24, { opacity: 0.9 });
    this.block(x + s * 0.75, y + s * 0.5, s, s, c[2], "", 24, { opacity: 0.92 });
  }
  /** Rows of points, each with a square bullet; stops before `bottom`. */
  points(x: number, y: number, w: number, points: string[], size: number, color: string, bullet: string, bottom = H - M + 30) {
    for (const p of points) {
      const lines = estLines(p, size, w - 44);
      if (y + size * 1.25 * Math.min(lines, 3) > bottom) break;
      this.block(x, y + size * 0.42, Math.round(size * 0.45), Math.round(size * 0.45), bullet);
      y = this.text(x + 44, y, w - 44, p, size, color, { maxLines: 3 }) + Math.round(size * 0.55);
    }
    return y;
  }
  /** The top of an ordinary slide: a spine of color down the left edge, a short thick rule, the small label and the headline. */
  top(c: SlideContent, w = W - 2 * M, x = M) {
    const t = this.t;
    this.block(0, 0, 24, H, t.accent);
    this.block(x, 92, 96, 12, t.second);
    let y = 128;
    if (c.subtitle) y = this.label(x, y, w, c.subtitle, t.accent) + 10;
    return this.head(x, y, w, c.title, 64, t.ink) + 44;
  }
}

const split = (p: string): [string, string] => {
  const i = p.search(/[:–—]\s/);
  return i > 0 && i < 48 ? [p.slice(0, i).trim(), p.slice(i + 1).trim()] : [p, ""];
};

const DRAW: Record<SlideLayoutId, (s: Slide, c: SlideContent, n: number) => void> = {
  // title, subtitle (the line under it), points[0] (who and when)
  title: (s, c, n) => {
    const t = s.t;
    s.frame(c.title, t.cover, n, c.notes);
    s.squares(1010, 230, 300, [t.accent, t.deep === t.cover ? t.second : t.deep, t.second === t.cover ? t.accent : t.second]);
    s.block(M, 150, 96, 12, t.second === t.cover ? t.accent : t.second);
    let y = s.head(M, 200, 840, c.title, 104, t.onCover, 3) + 28;
    if (c.subtitle) y = s.text(M, y, 840, c.subtitle, 34, t.coverMuted, { maxLines: 3 });
    if (c.points?.[0]) s.label(M, H - 150, 840, c.points[0], t.coverMuted);
  },
  // title, subtitle (a line under it), points (the items, up to 6)
  agenda: (s, c, n) => {
    const t = s.t;
    s.frame(c.title, t.paper, n, c.notes);
    s.block(0, 0, 560, H, t.accent);
    s.block(M, 92, 96, 12, t.second);
    let y = s.head(M, 128, 400, c.title, 68, "#ffffff", 3) + 24;
    if (c.subtitle) y = s.text(M, y, 400, c.subtitle, 26, "#ffffff", { maxLines: 4 });
    const items = (c.points ?? []).slice(0, 6);
    const row = Math.min(130, (H - 2 * 90) / Math.max(1, items.length));
    items.forEach((p, i) => {
      const ry = 90 + i * row;
      s.text(660, ry + row / 2 - 30, 110, String(i + 1).padStart(2, "0"), 44, t.accent, { bold: true, font: t.headFont });
      s.text(780, ry + row / 2 - (estLines(p, 34, 710) > 1 ? 40 : 21), 710, p, 34, t.ink, { maxLines: 2 });
      if (i < items.length - 1) s.rule(660, ry + row, W - M, ry + row, t.line, 2);
    });
  },
  // title, subtitle (the small label above it, such as "Part 2")
  section: (s, c, n) => {
    const t = s.t;
    s.frame(c.title, t.accent, n, c.notes);
    s.block(W - 420, H - 420, 420, 420, t.deep);
    s.block(W - 250, H - 590, 170, 170, t.second, "", 24, { opacity: 0.95 });
    let y = 300;
    if (c.subtitle) y = s.label(M, y, 1000, c.subtitle, "#ffffff", 26) + 18;
    y = s.head(M, y, 1040, c.title, 116, "#ffffff", 3);
    s.block(M, Math.min(y + 36, H - 130), 160, 14, "#ffffff");
  },
  // title, subtitle (label), points (up to 6)
  points: (s, c, n) => {
    const t = s.t;
    s.frame(c.title, t.paper, n, c.notes);
    const y = s.top(c);
    const pts = (c.points ?? []).slice(0, 6);
    s.points(M, y, W - 2 * M, pts, pts.length > 4 ? 30 : 36, t.ink, t.accent);
  },
  // title, subtitle (label), left and right (a heading and points each)
  "two-column": (s, c, n) => {
    const t = s.t;
    s.frame(c.title, t.paper, n, c.notes);
    const y = s.top(c);
    const cw = (W - 2 * M - 60) / 2;
    [c.left, c.right].forEach((col, i) => {
      if (!col) return;
      const x = M + i * (cw + 60);
      s.block(x, y, cw, 8, i ? t.second : t.accent);
      const hy = s.head(x, y + 30, cw, col.heading, 38, t.ink) + 24;
      s.points(x, hy, cw, col.points.slice(0, 5), 28, t.ink, i ? t.second : t.accent);
    });
  },
  // title, subtitle (label), points (up to 5); the left half is a place for a picture
  "image-text": (s, c, n) => {
    const t = s.t;
    s.frame(c.title, t.paper, n, c.notes);
    s.block(0, 0, 720, H, t.soft, "Put a picture here", 26, { textColor: t.muted });
    s.block(720, 0, 16, H, t.accent);
    const x = 820, w = W - x - M + 20;
    s.block(x, 92, 96, 12, t.second);
    let y = 128;
    if (c.subtitle) y = s.label(x, y, w, c.subtitle, t.accent) + 10;
    y = s.head(x, y, w, c.title, 58, t.ink, 3) + 40;
    s.points(x, y, w, (c.points ?? []).slice(0, 5), 28, t.ink, t.accent);
  },
  // title, subtitle (label), left and right (the two sides)
  comparison: (s, c, n) => {
    const t = s.t;
    s.frame(c.title, t.paper, n, c.notes);
    const y = Math.max(s.top(c), 300), h = H - y - 80, cw = (W - 2 * M - 40) / 2;
    [c.left, c.right].forEach((col, i) => {
      const x = M + i * (cw + 40);
      s.block(x, y, cw, h, i ? t.accent : t.soft);
      if (!col) return;
      const ink = i ? "#ffffff" : t.ink;
      const hy = s.head(x + 44, y + 40, cw - 88, col.heading, 38, ink) + 24;
      s.points(x + 44, hy, cw - 88, col.points.slice(0, 4), 26, ink, i ? "#ffffff" : t.accent, y + h - 30);
    });
    s.add(makeElement("ellipse", s.ox + W / 2 - 52, s.oy + y + h / 2 - 52, { width: 104, height: 104, fill: t.second, stroke: t.second, text: "vs", fontSize: 34, bold: true }));
  },
  // title, subtitle (label), points (up to 5 steps, each "When: what happens")
  timeline: (s, c, n) => {
    const t = s.t;
    s.frame(c.title, t.paper, n, c.notes);
    s.top(c);
    const steps = (c.points ?? []).slice(0, 5);
    const y = 500, cw = (W - 2 * M) / Math.max(1, steps.length);
    s.rule(M, y, W - M, y, t.ink, 6);
    steps.forEach((p, i) => {
      const [label, detail] = split(p);
      const x = M + i * cw;
      s.label(x, y - 80, cw - 30, `${String(i + 1).padStart(2, "0")}`, t.accent, 26);
      s.block(x, y - 22, 44, 44, i === steps.length - 1 ? t.second : t.accent);
      const ly = s.head(x, y + 50, cw - 30, label, 32, t.ink, 3) + 12;
      if (detail) s.text(x, ly, cw - 30, detail, 22, t.muted, { maxLines: 4 });
    });
  },
  // title (the statement), subtitle (who said it, or where the number comes from)
  statement: (s, c, n) => {
    const t = s.t;
    s.frame(c.title, t.soft, n, c.notes);
    s.block(0, 0, W, 24, t.accent);
    s.block(M, 150, 160, 14, t.second);
    const y = s.head(M, 220, W - 2 * M, c.title, 84, t.ink, 4) + 40;
    if (c.subtitle) s.label(M, Math.min(y, H - 130), W - 2 * M, c.subtitle, t.accent, 24);
  },
  // title, subtitle (the line under it), points (up to 3 next steps or contact lines)
  closing: (s, c, n) => {
    const t = s.t;
    s.frame(c.title, t.cover, n, c.notes);
    s.squares(1150, 470, 210, [t.accent, t.deep === t.cover ? t.second : t.deep, t.second === t.cover ? t.accent : t.second]);
    s.block(M, 150, 96, 12, t.second === t.cover ? t.accent : t.second);
    let y = s.head(M, 200, 980, c.title, 104, t.onCover, 2) + 24;
    if (c.subtitle) y = s.text(M, y, 980, c.subtitle, 34, t.coverMuted, { maxLines: 2 });
    s.points(M, Math.max(y + 50, 520), 940, (c.points ?? []).slice(0, 3), 28, t.onCover, t.accent, H - 80);
  },
  blank: (s, c, n) => { s.frame(c.title, s.t.paper, n, c.notes); },
};

/** One slide at (x, y): its frame (numbered `n` in the presentation) and what is on it. */
export function slideElements(c: SlideContent, theme: SlideTheme, x = 0, y = 0, n = 1): BoardElement[] {
  const s = new Slide(x, y, theme);
  (DRAW[c.layout] ?? DRAW.points)(s, c, n);
  return s.els;
}

/** Slides laid out in rows of `perRow` from (x, y), in presentation order; stacking order runs on from slide to slide. */
export function deckElements(slides: SlideContent[], theme: SlideTheme, x = 0, y = 0, perRow = 4): BoardElement[] {
  let z = 0;
  return slides.flatMap((c, i) => {
    const els = slideElements(c, theme, x + (i % perRow) * (W + SLIDE_GAP), y + Math.floor(i / perRow) * (H + SLIDE_GAP + 40), i + 1);
    for (const e of els) if (e.type !== "frame") e.z = ++z;
    return els;
  });
}

/** What a new slide of each layout starts with. */
export const SAMPLE: Record<SlideLayoutId, SlideContent> = {
  title: { layout: "title", title: "Presentation title", subtitle: "What this is about, in one line", points: ["Your name · date"] },
  agenda: { layout: "agenda", title: "Agenda", subtitle: "What we'll cover", points: ["Where we are", "What we found", "What we propose", "Next steps"] },
  section: { layout: "section", title: "Section title", subtitle: "Part 1" },
  points: { layout: "points", title: "The main message of this slide", subtitle: "Key points", points: ["First point", "Second point", "Third point"] },
  "two-column": { layout: "two-column", title: "Two sides of one idea", subtitle: "Overview",
    left: { heading: "First column", points: ["First point", "Second point", "Third point"] },
    right: { heading: "Second column", points: ["First point", "Second point", "Third point"] } },
  "image-text": { layout: "image-text", title: "Show it, then say it", subtitle: "In pictures", points: ["What we're looking at", "Why it matters", "What to notice"] },
  comparison: { layout: "comparison", title: "Option A or option B", subtitle: "Comparison",
    left: { heading: "Option A", points: ["What it gives us", "What it costs", "The risk"] },
    right: { heading: "Option B", points: ["What it gives us", "What it costs", "The risk"] } },
  timeline: { layout: "timeline", title: "How we get there", subtitle: "Timeline",
    points: ["Now: Agree the brief", "Next: First design", "Then: Review and refine", "Later: Hand over"] },
  statement: { layout: "statement", title: "One sentence everyone should remember.", subtitle: "Source or speaker" },
  closing: { layout: "closing", title: "Thank you", subtitle: "Questions?", points: ["Next step one", "Next step two", "How to reach us"] },
  blank: { layout: "blank", title: "Slide" },
};

/** The slides of the presentation templates, in order. */
export const TEMPLATE_DECK: SlideLayoutId[] = ["title", "agenda", "section", "points", "two-column", "image-text", "comparison", "timeline", "statement", "closing"];

export const templateDeck = (theme: SlideThemeId) => deckElements(TEMPLATE_DECK.map((id) => SAMPLE[id]), slideTheme(theme), 0, 0, 5);
