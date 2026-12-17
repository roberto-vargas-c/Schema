"use client";

import { useEffect, useRef, useState } from "react";
import type { Peer } from "./useBoard";
import type { CursorStyle } from "./boardPrefs";

type Camera = { x: number; y: number; scale: number };
type Shown = { clientId: number; name: string; color: string; cursor: { x: number; y: number } };

/** How long a soothing cursor may sit still before it fades back, and how long it takes to fade away once it is gone. */
export const REST_MS = 2500;
export const LEAVE_MS = 700;

const shownOf = (peers: Peer[]): Shown[] =>
  peers.flatMap((p) => (p.cursor ? [{ clientId: p.clientId, name: p.name, color: p.color, cursor: p.cursor }] : []));

/**
 * Other people's cursors on the board. "classic" is the arrow with a name tag. "soothing" is a soft dot in the person's
 * colour that glides behind their hand, fades in when they arrive, fades back while they rest and fades out when they
 * leave. The motion is transform and opacity only (see globals.css), and stops under Reduce motion.
 */
export function PeerCursors({ peers, camera, cursorStyle }: { peers: Peer[]; camera: Camera; cursorStyle: CursorStyle }) {
  const live = shownOf(peers);
  const soothing = cursorStyle === "soothing";

  // Cursors that have just gone (the person left, or their mouse left the board) stay a moment so they can fade out.
  const [gone, setGone] = useState<Shown[]>([]);
  const last = useRef(new Map<number, Shown>());
  useEffect(() => {
    const now = new Map(shownOf(peers).map((p) => [p.clientId, p]));
    const left = soothing ? [...last.current.values()].filter((p) => !now.has(p.clientId)) : [];
    last.current = now;
    setGone((g) => {
      const kept = g.filter((p) => !now.has(p.clientId));
      return left.length || kept.length !== g.length ? [...kept, ...left] : g;
    });
    if (!left.length) return;
    const ids = new Set(left.map((p) => p.clientId));
    // Not cleared when the peers change again: every cursor that left gets its own full fade.
    setTimeout(() => setGone((g) => g.filter((p) => !(ids.has(p.clientId) && left.includes(p)))), LEAVE_MS);
  }, [peers, soothing]);

  const s = camera.scale;
  if (!soothing) {
    return <>{live.map((p) => (
      <div key={p.clientId} className="pointer-events-none absolute left-0 top-0 transition-transform duration-75"
        style={{ transform: `translate(${p.cursor.x * s + camera.x}px, ${p.cursor.y * s + camera.y}px)` }}>
        <svg width="18" height="18" viewBox="0 0 18 18"><path d="M1 1l6 15 2.2-6.2L16 7.6z" fill={p.color} stroke="white" strokeWidth="1.2" /></svg>
        <span className="ml-3 rounded-md px-1.5 py-0.5 text-xs font-medium text-white shadow" style={{ background: p.color }}>{p.name}</span>
      </div>
    ))}</>;
  }
  const liveIds = new Set(live.map((p) => p.clientId));
  return (
    // The board's own pan moves this layer at once; only the person's movement glides.
    <div className="pointer-events-none absolute left-0 top-0" style={{ transform: `translate(${camera.x}px, ${camera.y}px)` }}>
      {[...live, ...gone.filter((p) => !liveIds.has(p.clientId))]
        .sort((a, b) => a.clientId - b.clientId)
        .map((p) => <SoothingCursor key={p.clientId} p={p} scale={s} leaving={!liveIds.has(p.clientId)} />)}
    </div>
  );
}

function SoothingCursor({ p, scale, leaving }: { p: Shown; scale: number; leaving: boolean }) {
  const [resting, setResting] = useState(false);
  const { x, y } = p.cursor;
  useEffect(() => {
    setResting(false);
    const t = setTimeout(() => setResting(true), REST_MS);
    return () => clearTimeout(t);
  }, [x, y]);
  return (
    <div className="peer-soft absolute left-0 top-0" style={{ transform: `translate(${x * scale}px, ${y * scale}px)` }}>
      <div className="peer-soft-in">
        <div className="peer-soft-fade" style={{ opacity: leaving ? 0 : resting ? 0.4 : 1 }}>
          <span className="peer-soft-halo" style={{ background: p.color }} />
          <span className="peer-soft-dot" style={{ background: p.color, boxShadow: `0 0 10px 2px ${p.color}66` }} />
          <span className="peer-soft-name" style={{ background: p.color, opacity: resting || leaving ? 0 : 0.92 }}>{p.name}</span>
        </div>
      </div>
    </div>
  );
}
