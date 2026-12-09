"use client";

import Konva from "konva";
import type { GifFrames } from "./gif";
import { redrawRegion } from "./boardDraw";

/**
 * Plays every GIF on the board from one clock. Each GIF used to run its own timer, re-render its item in React and ask
 * for a redraw of the whole board (and of what Konva reads to find the item under the pointer) for every frame, so a
 * big board with one GIF in view was redrawn nonstop. Now one tick per screen refresh puts the frames that are due
 * straight on their nodes and draws again only the patches of canvas those GIFs cover.
 */

type Player = { node: { current: Konva.Image | null }; gif: GifFrames; ends: number[]; shown: number };
const players = new Set<Player>();
const timelines = new WeakMap<GifFrames, number[]>();
let raf = 0;

/** When each frame ends, counted from the start of a loop. */
function ends(gif: GifFrames): number[] {
  let e = timelines.get(gif);
  if (!e) {
    let t = 0;
    // Browsers play a GIF that asks for less than 20 ms a frame at 100 ms.
    e = gif.frames.map((_, i) => (t += gif.delays[i] >= 20 ? gif.delays[i] : 100));
    timelines.set(gif, e);
  }
  return e;
}

function indexAt(e: number[], now: number): number {
  const t = now % e[e.length - 1];
  let lo = 0, hi = e.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (e[mid] > t) hi = mid; else lo = mid + 1; }
  return lo;
}

/** The frame a GIF shows right now (the same on every item that shows it). */
export function gifFrameNow(gif: GifFrames): HTMLCanvasElement {
  return gif.frames[indexAt(ends(gif), performance.now())];
}

/** GIFs smaller than this on screen (CSS px, longest side) stand still: nobody can see them move. */
const MIN_SIDE = 28;
/** No patch is drawn before this time: a board that is slow to draw gets fewer GIF frames, never a stuck pointer. */
let nextDraw = 0;

function tick(now: number) {
  raf = players.size ? requestAnimationFrame(tick) : 0;
  if (now < nextDraw) return;
  const dirty = new Map<Konva.Layer, { x: number; y: number; width: number; height: number }[]>();
  const auto = Konva.autoDrawEnabled;
  for (const p of players) {
    const i = indexAt(p.ends, now);
    if (i === p.shown) continue;
    const node = p.node.current, layer = node?.getLayer(), stage = layer?.getStage();
    if (!node || !layer || !stage) continue;
    const r = node.getClientRect();
    // Out of sight or tiny: it keeps the frame it shows, and picks up the right one when it is next drawn.
    if (r.x >= stage.width() || r.y >= stage.height() || r.x + r.width <= 0 || r.y + r.height <= 0) continue;
    if (Math.max(r.width, r.height) < MIN_SIDE) continue;
    p.shown = i;
    // Straight onto the node; the patch is drawn below, so Konva isn't asked for a whole redraw.
    Konva.autoDrawEnabled = false;
    try { node.image(p.gif.frames[i]); } finally { Konva.autoDrawEnabled = auto; }
    const list = dirty.get(layer);
    if (list) list.push(r); else dirty.set(layer, [r]);
  }
  if (!dirty.size) return;
  const t0 = performance.now();
  dirty.forEach((rects, layer) => {
    // A redraw of the whole layer is already on its way and will show these frames.
    if ((layer as unknown as { _waitingForDraw?: boolean })._waitingForDraw) return;
    const stage = layer.getStage()!;
    const area = rects.reduce((a, r) => a + r.width * r.height, 0);
    // Many GIFs, or big ones: one pass over the layer is cheaper than a patch for each.
    if (rects.length > 6 || area > stage.width() * stage.height() * 0.4) { layer.drawScene(); return; }
    for (const r of rects) if (!redrawRegion(layer, r)) { layer.batchDraw(); return; }
  });
  // Drawing takes at most about a fifth of the time, as for panning.
  const took = performance.now() - t0;
  nextDraw = took > 5 ? t0 + took * 5 : 0;
}

/** Plays `gif` on the node in `node` until the returned function is called. */
export function playGif(node: { current: Konva.Image | null }, gif: GifFrames): () => void {
  const e = ends(gif);
  const p: Player = { node, gif, ends: e, shown: indexAt(e, performance.now()) };
  players.add(p);
  if (!raf) raf = requestAnimationFrame(tick);
  return () => { players.delete(p); };
}
