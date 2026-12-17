"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { glideAt, glideSettled, glideStep } from "@/lib/board/cursorGlide";
import type { Peer } from "./useBoard";
import type { CursorStyle } from "./boardPrefs";

type Camera = { x: number; y: number; scale: number };
type Shown = { clientId: number; name: string; color: string; avatar?: string | null; cursor: { x: number; y: number } };

/** How long a soothing cursor may sit still before it fades back, and how long it takes to fade away once it is gone. */
export const REST_MS = 2500;
export const LEAVE_MS = 700;

const shownOf = (peers: Peer[]): Shown[] =>
  peers.flatMap((p) => (p.cursor ? [{ clientId: p.clientId, name: p.name, color: p.color, avatar: p.avatar, cursor: p.cursor }] : []));

/**
 * Other people's cursors on the board. "classic" is the arrow with a name tag. "soothing" is a soft dot in the person's
 * colour with their profile picture and name, which glides behind their hand (lib/board/cursorGlide), fades in when
 * they arrive, fades back while they rest and fades out when they leave. The motion is transform and opacity only
 * (see globals.css), and stops under Reduce motion.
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

  // The glide is written straight to the element, a frame at a time, so React doesn't redraw the board for it.
  const el = useRef<HTMLDivElement>(null);
  const glide = useRef(glideAt({ x, y }));
  const target = useRef({ x, y });
  const scaleRef = useRef(scale);
  const frame = useRef(0);
  const write = () => {
    const g = glide.current.pos, k = scaleRef.current;
    if (el.current) el.current.style.transform = `translate3d(${g.x * k}px, ${g.y * k}px, 0)`;
  };
  useLayoutEffect(() => { scaleRef.current = scale; write(); }, [scale]);
  useEffect(() => {
    target.current = { x, y };
    const still = !!el.current?.closest(".reduce-motion") || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (still) { cancelAnimationFrame(frame.current); frame.current = 0; glide.current = glideAt(target.current); write(); return; }
    if (frame.current) return;
    let last = performance.now();
    const step = (now: number) => {
      glide.current = glideStep(glide.current, target.current, Math.min(now - last, 100));
      last = now;
      if (glideSettled(glide.current, target.current, 0.2 / scaleRef.current)) { glide.current = glideAt(target.current); frame.current = 0; }
      else frame.current = requestAnimationFrame(step);
      write();
    };
    frame.current = requestAnimationFrame(step);
  }, [x, y]);
  useEffect(() => () => { cancelAnimationFrame(frame.current); frame.current = 0; }, []);

  return (
    <div ref={el} className="peer-soft absolute left-0 top-0">
      <div className="peer-soft-in">
        <div className="peer-soft-fade" style={{ opacity: leaving ? 0 : resting ? 0.45 : 1 }}>
          <span className="peer-soft-halo" style={{ background: p.color }} />
          <span className="peer-soft-dot" style={{ background: p.color, boxShadow: `0 0 10px 2px ${p.color}66` }} />
          <span className="peer-soft-face" style={{ boxShadow: `0 0 0 2px ${p.color}, 0 2px 8px rgb(15 23 42 / 0.18)` }}>
            <Avatar name={p.name} color={p.color} src={p.avatar} size={24} />
          </span>
          <span className="peer-soft-name" style={{ background: p.color, opacity: resting || leaving ? 0 : 0.92 }}>{p.name}</span>
        </div>
      </div>
    </div>
  );
}
