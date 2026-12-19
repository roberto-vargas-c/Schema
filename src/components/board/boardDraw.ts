"use client";

import Konva from "konva";

/**
 * How the board is drawn fast. Konva draws every node on its layer on every redraw, with every detail, wherever it is
 * and however small it shows. A big board spends nearly all of a pan or zoom there, so three things are left out of a
 * redraw when nobody can see the difference:
 *
 *  - items that sit outside the part of the canvas being drawn (React keeps items around the view mounted, ready to
 *    scroll in, and Konva would draw all of them on every frame);
 *  - shadows too small on screen to see;
 *  - text too small on screen to read.
 *
 * A stage opts in with the attribute `lod` (the board does; dialogs with their own stage don't). Exports draw everything.
 */

type Rect = { x: number; y: number; width: number; height: number };
/** An item's box on the board, and where its node was when that box was worked out. */
export type CullBox = Rect & {
  nx: number; ny: number;
  /** The node can draw outside its item's box (text that runs on below it): its real extent is measured once, when first drawn. */
  measure?: boolean;
  /** A line between items: always drawn. It is redrawn from where its items are while they are dragged, and bends outside its box. */
  line?: boolean;
};

/** Text smaller than this on screen (CSS px) is left out; so is a shadow whose blur and offset are under SHADOW_MIN. */
const TEXT_MIN = 2.2;
const SHADOW_MIN = 0.75;

let exporting = 0;
/** Runs `f` (an export) with every item drawn in full detail. */
export function withFullDetail<T>(f: () => T): T {
  exporting++;
  try { return f(); } finally { exporting--; }
}

/** The zoom a board stage is drawn at, or 0 for a stage that draws everything in full. */
function lodScale(node: Konva.Node): number {
  if (exporting) return 0;
  const st = node.getStage();
  return st && st.attrs.lod ? Math.abs(st.attrs.scaleX ?? 1) : 0;
}

let patched = false;
function patchKonva() {
  if (patched) return;
  patched = true;
  const shape = Konva.Shape.prototype, hasShadow = shape.hasShadow;
  shape.hasShadow = function (this: Konva.Shape) {
    if (!hasShadow.call(this)) return false;
    const s = lodScale(this);
    if (!s) return true;
    const a = this.attrs;
    return Math.max(a.shadowBlur ?? 0, Math.abs(a.shadowOffsetX ?? 0), Math.abs(a.shadowOffsetY ?? 0)) * s >= SHADOW_MIN;
  };
  const text = Konva.Text.prototype, drawText = text.drawScene;
  text.drawScene = function (this: Konva.Text, ...a: Parameters<Konva.Text["drawScene"]>) {
    const s = lodScale(this);
    if (s && (this.attrs.fontSize ?? 12) * s < TEXT_MIN) return this;
    return drawText.apply(this, a);
  };
}

const state = new WeakMap<Konva.Layer, { region: Rect | null }>();

/**
 * Makes `layer` skip, on each redraw, its children that are outside what is being drawn. `boxes` gives the box of each
 * child by node id (children without one are always drawn), or null to draw everything, e.g. during a resize, when nodes
 * are not the size their items say. While items are dragged, their boxes move with their nodes. Returns the undo.
 */
export function installCulling(layer: Konva.Layer, boxes: () => Map<string, CullBox> | null): () => void {
  patchKonva();
  const st = { region: null as Rect | null };
  state.set(layer, st);
  const wrap = <K extends "drawScene" | "drawHit">(name: K) => {
    const orig = layer[name] as (...a: unknown[]) => Konva.Layer;
    (layer as unknown as Record<string, unknown>)[name] = function (this: Konva.Layer, ...a: unknown[]) {
      const stage = this.getStage(), map = boxes(), all = this.children;
      // Drawing onto another canvas (an export, a cached copy): everything.
      if (a[0] || a[1] || !stage || !map || exporting || !all || all.length < 40) return orig.apply(this, a);
      const s = stage.scaleX() || 1, r = st.region ?? { x: 0, y: 0, width: stage.width(), height: stage.height() };
      // Shadows, frame titles, badges and thick lines reach a little outside an item's box.
      const pad = 48 + 32 / s;
      const x0 = (r.x - stage.x()) / s - pad, y0 = (r.y - stage.y()) / s - pad;
      const moving = Konva.DD.isDragging;
      const x1 = (r.x + r.width - stage.x()) / s + pad, y1 = (r.y + r.height - stage.y()) / s + pad;
      const seen = all.filter((n) => {
        const b = map.get(n.attrs.id);
        if (!b || b.line) return true;
        // A dragged item is its box, moved by as much as its node has moved.
        let dx = 0, dy = 0;
        if (b.nx !== n.attrs.x || b.ny !== n.attrs.y) {
          if (!moving) return true;
          dx = n.attrs.x - b.nx; dy = n.attrs.y - b.ny;
        } else if (b.measure) {
          b.measure = false;
          const m = n.getClientRect({ relativeTo: this });
          const mx = Math.min(b.x, m.x), my = Math.min(b.y, m.y);
          b.width = Math.max(b.x + b.width, m.x + m.width) - mx; b.height = Math.max(b.y + b.height, m.y + m.height) - my;
          b.x = mx; b.y = my;
        }
        if (b.measure) return true;
        return b.x + dx < x1 && b.x + dx + b.width > x0 && b.y + dy < y1 && b.y + dy + b.height > y0;
      });
      if (seen.length === all.length) return orig.apply(this, a);
      this.children = seen;
      try { return orig.apply(this, a); } finally { this.children = all; }
    };
    return () => { (layer as unknown as Record<string, unknown>)[name] = orig; };
  };
  const undo = [wrap("drawScene"), wrap("drawHit")];
  return () => { undo.forEach((f) => f()); state.delete(layer); };
}

/**
 * Draws again only the part of `layer` inside `r` (in the stage's own pixels): the items that touch it, clipped to it.
 * A playing GIF uses this, so its next frame costs a small patch of the canvas, not a redraw of the whole board.
 * False when the layer can't do it (no culling installed): the caller redraws the layer.
 */
export function redrawRegion(layer: Konva.Layer, r: Rect): boolean {
  const st = state.get(layer), stage = layer.getStage();
  if (!st || !stage) return false;
  const x = Math.max(0, Math.floor(r.x) - 1), y = Math.max(0, Math.floor(r.y) - 1);
  const w = Math.min(stage.width(), Math.ceil(r.x + r.width) + 1) - x, h = Math.min(stage.height(), Math.ceil(r.y + r.height) + 1) - y;
  if (w <= 0 || h <= 0) return true;
  const canvas = layer.getCanvas(), ctx = canvas.getContext()._context as CanvasRenderingContext2D, pr = canvas.getPixelRatio();
  const clear = layer.attrs.clearBeforeDraw;
  ctx.save();
  ctx.setTransform(pr, 0, 0, pr, 0, 0);
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.clearRect(x, y, w, h);
  st.region = { x, y, width: w, height: h };
  layer.attrs.clearBeforeDraw = false;
  try { layer.drawScene(); } finally {
    layer.attrs.clearBeforeDraw = clear;
    st.region = null;
    ctx.restore();
  }
  return true;
}
