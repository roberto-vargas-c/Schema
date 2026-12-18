"use client";

import { useEffect, useRef } from "react";
import Konva from "konva";
import { Shape } from "react-konva";
import { FLOW_LINE, GEN_WIDTH, pluggedIn, type FlowWire as Wire, type WireFeed } from "@/lib/board/gen";

/** Where a wire starts from, by what it brings; every wire arrives at its node in the brand color. */
export const WIRE_TINT: Record<WireFeed, string> = { image: "#34d399", reference: "#8b5cf6", words: "#f59e0b", empty: "#94a3b8" };

/** How thick a wire is drawn: at least its own weight, and in step with the size of the node it goes into. */
export const wireWidth = (weight: number | undefined, wire: Wire) => Math.max(weight ?? 2, (3 * wire.node.width) / GEN_WIDTH);

type Props = {
  id?: string;
  /** The eight numbers of the wire's curve (see connectorPath). */
  points: number[];
  wire: Wire;
  weight?: number;
  selected?: boolean;
  dark?: boolean;
  opacity?: number;
  /** The node is making a picture: light runs along the wire towards it. */
  busy?: boolean;
  /** The line has a caption on its middle, so the badge that says what it brings is left out. */
  captioned?: boolean;
  listening?: boolean;
};

const curve = (c: CanvasRenderingContext2D, p: number[]) => {
  c.beginPath();
  c.moveTo(p[0], p[1]);
  c.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]);
};

/** The small picture in a wire's badge, in a box of half-side `r` around the origin: a picture, stacked swatches or lines of text. */
function glyph(c: CanvasRenderingContext2D, feed: WireFeed, r: number) {
  c.beginPath();
  if (feed === "words") {
    for (const [y, w] of [[-0.62, 1], [0, 1], [0.62, 0.55]]) { c.moveTo(-r, y * r); c.lineTo(-r + 2 * r * w, y * r); }
  } else if (feed === "reference") {
    c.roundRect(-r, -r * 0.35, r * 1.35, r * 1.35, r * 0.3);
    c.moveTo(-r * 0.35, -r * 0.7); c.lineTo(-r * 0.35, -r); c.lineTo(r, -r); c.lineTo(r, r * 0.35); c.lineTo(r * 0.7, r * 0.35);
  } else {
    c.roundRect(-r, -r * 0.85, r * 2, r * 1.7, r * 0.3);
    c.moveTo(-r * 0.7, r * 0.5); c.lineTo(-r * 0.1, -r * 0.1); c.lineTo(r * 0.3, r * 0.3); c.lineTo(r * 0.55, r * 0.05); c.lineTo(r * 0.8, r * 0.3);
  }
  c.stroke();
  if (feed === "image") { c.beginPath(); c.arc(r * 0.45, -r * 0.38, r * 0.17, 0, Math.PI * 2); c.fill(); }
}

/**
 * A line into an AI image node, drawn as a wire: a smooth curve that takes the color of what it brings (the picture to work
 * from, a reference, words) and turns into the brand color as it reaches the node, a badge on its middle saying which it is,
 * and a port where it plugs into the node. A line that brings nothing yet is grey and dashed. One Konva shape, so the board
 * handles it like any other connector (it keeps the connector's id and its `points`).
 */
export function FlowWire({ id, points, wire, weight, selected, dark, opacity = 1, busy, captioned, listening = true }: Props) {
  const ref = useRef<Konva.Shape>(null);
  useEffect(() => {
    const n = ref.current;
    if (!busy || !n || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const anim = new Konva.Animation((f) => { n.setAttr("phase", (f?.time ?? 0) / 1000); }, n.getLayer());
    anim.start();
    return () => { anim.stop(); n.setAttr("phase", 0); };
  }, [busy]);
  const w = wireWidth(weight, wire);
  return (
    <Shape ref={ref} id={id} name={id ? "connector" : undefined} points={points} bezier listening={listening} opacity={opacity}
      stroke="#000" strokeWidth={w} hitStrokeWidth={Math.max(16, w + 8)} feed={wire.feed} selected={!!selected} dark={!!dark} busy={!!busy} captioned={!!captioned}
      sceneFunc={(ctx, shape) => {
        const p = pluggedIn(shape.getAttr("points") as number[], wire);
        if (!p || p.length < 8) return;
        const c = ctx._context;
        const feed = wire.feed, empty = feed === "empty";
        const from = WIRE_TINT[feed], to = empty ? WIRE_TINT.empty : FLOW_LINE;
        const paper = dark ? "#0f172a" : "#ffffff";
        const alpha = c.globalAlpha;
        const ink = c.createLinearGradient(p[0], p[1], p[6], p[7]);
        ink.addColorStop(0, from); ink.addColorStop(1, to);
        c.save();
        c.lineCap = "round"; c.lineJoin = "round";
        if (selected) { curve(c, p); c.strokeStyle = "#0f8573"; c.globalAlpha = alpha * 0.3; c.lineWidth = w * 4; c.stroke(); }
        // A soft glow under the line, then the line itself.
        curve(c, p); c.strokeStyle = ink; c.globalAlpha = alpha * (empty ? 0.1 : 0.22); c.lineWidth = w * 3; c.stroke();
        c.globalAlpha = alpha; c.lineWidth = w;
        if (empty) c.setLineDash([w * 3, w * 2.6]);
        c.stroke();
        c.setLineDash([]);
        const phase = shape.getAttr("phase") as number | undefined;
        if (busy && phase) {
          // Light running towards the node while it works.
          curve(c, p); c.strokeStyle = "#ffffff"; c.globalAlpha = alpha * 0.9; c.lineWidth = w * 0.5;
          c.setLineDash([w * 2, w * 9]); c.lineDashOffset = -phase * w * 22; c.stroke();
          c.setLineDash([]); c.globalAlpha = alpha;
        }
        // Where it leaves its item, and the port where it plugs into the node.
        c.beginPath(); c.arc(p[0], p[1], w * 1.25, 0, Math.PI * 2); c.fillStyle = from; c.fill();
        c.beginPath(); c.arc(p[6], p[7], w * 2, 0, Math.PI * 2); c.fillStyle = paper; c.fill();
        c.strokeStyle = to; c.lineWidth = w * 0.8; c.stroke();
        if (!empty) { c.beginPath(); c.arc(p[6], p[7], w * 0.85, 0, Math.PI * 2); c.fillStyle = to; c.fill(); }
        if (!empty && !captioned) {
          const x = (p[0] + 3 * p[2] + 3 * p[4] + p[6]) / 8, y = (p[1] + 3 * p[3] + 3 * p[5] + p[7]) / 8, r = w * 4;
          c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = paper; c.fill();
          c.strokeStyle = from; c.lineWidth = w * 0.7; c.stroke();
          c.translate(x, y);
          c.fillStyle = from; c.lineWidth = w * 0.62;
          glyph(c, feed, r * 0.48);
        }
        c.restore();
      }}
      hitFunc={(ctx, shape) => {
        const p = pluggedIn(shape.getAttr("points") as number[], wire);
        if (!p || p.length < 8) return;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        ctx.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]);
        ctx.strokeShape(shape);
      }} />
  );
}
