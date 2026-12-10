"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import Konva from "konva";
import { ExternalLink, Lock, MousePointerClick, RefreshCw } from "lucide-react";
import type { BoardElement, EmbedElement } from "@/lib/board/types";
import { GOOGLE_HEADER, GOOGLE_KINDS, googleAccessProbeUrl, googleOpenUrl, googlePreviewUrl, type GoogleRef } from "@/lib/board/googleFiles";
import { cssNum } from "./geometry";
import { tr } from "@/lib/i18n";

// The live Google files of a board. The canvas can't draw a web page, so each file is a frame laid over its item, moved and
// scaled with the board through the camera's CSS variables (like comment pins). Google serves the frame straight to the
// person's browser with their own Google sign-in, so everyone sees what Google lets them see and nothing of the file passes
// through Schema.
//
// A frame swallows the pointer, so it only reacts once "Use it here" is on for that item; until then clicks, drags and the
// scroll wheel go through to the board. Frames are heavy: only the few largest on screen are loaded, and items too small to
// read show the card drawn on the canvas.

/** Fewest pixels across on screen for a frame to be worth loading. */
const MIN_ON_SCREEN = 200;
const MAX_FRAMES = 6;

type Access = "checking" | "ok" | "denied";
/** What the check found per file, so panning away and back doesn't ask Google again. */
const accessCache = new Map<string, { state: Access; at: number }>();
const OK_FOR = 10 * 60_000, DENIED_FOR = 45_000;

/**
 * Whether this person's browser can open the file in Google: it asks Google for the file's thumbnail, which only loads for
 * someone signed in to Google with access (or for anyone, when the file is shared by link).
 */
function useAccess(ref: GoogleRef, attempt: number): Access {
  const probe = googleAccessProbeUrl(ref);
  const key = `${ref.id}:${attempt}`;
  const cached = () => {
    const c = accessCache.get(ref.id);
    return c && Date.now() - c.at < (c.state === "ok" ? OK_FOR : DENIED_FOR) ? c.state : null;
  };
  const [state, setState] = useState<Access>(() => (probe ? (attempt === 0 && cached()) || "checking" : "ok"));
  useEffect(() => {
    if (!probe) { setState("ok"); return; }
    const hit = attempt === 0 ? cached() : null;
    if (hit) { setState(hit); return; }
    setState("checking");
    let alive = true;
    const done = (s: Access) => { if (!alive) return; alive = false; window.clearTimeout(t); accessCache.set(ref.id, { state: s, at: Date.now() }); setState(s); };
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    img.onload = () => done(img.naturalWidth > 0 ? "ok" : "denied");
    img.onerror = () => done("denied");
    const t = window.setTimeout(() => done("denied"), 12_000);
    img.src = `${probe}&_=${Date.now().toString(36)}`;
    return () => { alive = false; window.clearTimeout(t); img.onload = img.onerror = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [probe, key]);
  return state;
}

function GoogleFrame({ el, rank, active, onActive, registerNode }: {
  el: EmbedElement; rank: number; active: boolean; onActive: (id: string | null) => void; registerNode: (id: string, node: HTMLDivElement | null) => void;
}) {
  const g = el.google!;
  const [attempt, setAttempt] = useState(0);
  /** "Show it anyway": for when the check is wrong (a file with no thumbnail yet). */
  const [forced, setForced] = useState(false);
  const access = useAccess(g, attempt);
  const src = googlePreviewUrl(g);
  const open = googleOpenUrl(g, el.url);
  const label = tr(GOOGLE_KINDS[g.kind]?.label ?? "Google Drive");
  const show = access === "ok" || forced;
  const headBtn = "pointer-events-auto flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800";
  return (
    <div ref={(n) => registerNode(el.id, n)} data-google-embed={el.id} className="pointer-events-none absolute"
      style={{
        zIndex: rank,
        left: `calc(${cssNum(el.x)}px * var(--cam-s) + var(--cam-x))`, top: `calc(${cssNum(el.y)}px * var(--cam-s) + var(--cam-y))`,
        width: el.width, height: el.height, transformOrigin: "0 0", transform: `scale(var(--cam-s)) rotate(${cssNum(el.rotation || 0)}deg)`,
        opacity: el.opacity ?? 1,
      }}>
      <div className="absolute right-1.5 top-1.5 flex gap-0.5">
        <button className={`${headBtn} ${active ? "bg-brand-50 text-brand-700" : ""}`} aria-pressed={active}
          title={active ? tr("Back to the board (Esc)") : tr("Use it here: scroll and click inside the file")}
          aria-label={active ? tr("Back to the board (Esc)") : tr("Use it here: scroll and click inside the file")}
          onClick={() => onActive(active ? null : el.id)}><MousePointerClick size={15} /></button>
        <a className={headBtn} href={open} target="_blank" rel="noopener noreferrer" title={tr("Open in Google")} aria-label={tr("Open in Google")}><ExternalLink size={15} /></a>
      </div>
      <div className={`absolute inset-x-px bottom-px overflow-hidden rounded-b-[9px] ${active ? "pointer-events-auto ring-2 ring-brand-500" : ""}`} style={{ top: GOOGLE_HEADER }}>
        {show && src ? (
          <iframe src={src} title={el.title || label} loading="lazy" referrerPolicy="no-referrer" allow="fullscreen" allowFullScreen
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"
            className="h-full w-full border-0 bg-white" style={{ pointerEvents: active ? "auto" : "none" }} />
        ) : access === "denied" ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-50 p-4 text-center" data-google-denied>
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-200 text-slate-600"><Lock size={18} /></span>
            <p className="text-sm font-semibold text-slate-800">{tr("You don't have access to this file")}</p>
            <p className="max-w-[26rem] text-xs text-slate-500">{tr("It's shared with certain people in Google. Ask for access, or sign in to Google with an account that has it.")}</p>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
              <a className="btn-primary pointer-events-auto px-3 py-1.5 text-xs" href={open} target="_blank" rel="noopener noreferrer">{tr("Request access in Google")}</a>
              <button className="btn-outline pointer-events-auto px-3 py-1.5 text-xs" onClick={() => { setForced(false); setAttempt((a) => a + 1); }}><RefreshCw size={12} />{" "}{tr("Check again")}</button>
            </div>
            <button className="pointer-events-auto text-[11px] text-slate-400 underline hover:text-slate-600" onClick={() => setForced(true)}>{tr("Show it anyway")}</button>
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-slate-50 text-xs text-slate-500">{tr("Checking your access in Google…")}</div>
        )}
      </div>
    </div>
  );
}

/** The live frames of the board's Google files that are large enough on screen. */
export const GoogleEmbeds = memo(function GoogleEmbeds({ elements, camera, hiddenIds, selection }: {
  elements: BoardElement[]; camera: { x: number; y: number; scale: number }; hiddenIds?: Set<string>; selection: string[];
}) {
  const [active, setActive] = useState<string | null>(null);
  const google = useMemo(
    () => elements.filter((e): e is EmbedElement => e.type === "embed" && !!(e as EmbedElement).google && !!googlePreviewUrl((e as EmbedElement).google!)),
    [elements],
  );
  const shown = useMemo(() => {
    if (!google.length || typeof window === "undefined") return [];
    const vw = window.innerWidth, vh = window.innerHeight, s = camera.scale;
    return google
      .filter((e) => !hiddenIds?.has(e.id) && e.width * s >= MIN_ON_SCREEN && (e.height - GOOGLE_HEADER) * s >= 80)
      .map((e) => {
        const l = e.x * s + camera.x, t = e.y * s + camera.y, w = e.width * s, h = e.height * s;
        // How much of it is on screen (a rotated item is judged by where it would sit unrotated: close enough to choose by).
        const seen = Math.max(0, Math.min(l + w, vw + 300) - Math.max(l, -300)) * Math.max(0, Math.min(t + h, vh + 300) - Math.max(t, -300));
        return { e, seen };
      })
      .filter((x) => x.seen > 0 || x.e.id === active)
      .sort((a, b) => Number(b.e.id === active) - Number(a.e.id === active) || b.seen - a.seen)
      .slice(0, MAX_FRAMES).map((x) => x.e)
      // A steady order, so a frame isn't loaded again when another one overtakes it.
      .sort((a, b) => (a.id < b.id ? -1 : 1));
  }, [google, camera, hiddenIds, active]);

  // "Use it here" ends with Esc, a click anywhere else, or when something else is selected.
  useEffect(() => {
    if (!active) return;
    const away = (e: PointerEvent) => {
      const box = (e.target as HTMLElement | null)?.closest?.("[data-google-embed]");
      if (box?.getAttribute("data-google-embed") !== active) setActive(null);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setActive(null); };
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away, true); window.removeEventListener("keydown", esc); };
  }, [active]);
  const selKey = selection.join(",");
  useEffect(() => { if (active && selKey && selKey !== active) setActive(null); }, [selKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (active && !shown.some((e) => e.id === active)) setActive(null); }, [shown, active]);

  // While an item is dragged, resized or rotated the canvas moves its drawing before the board's data changes, so for as long
  // as a pointer is down each frame follows its item's drawing.
  const nodes = useRef(new Map<string, HTMLDivElement>());
  const registerNode = useRef((id: string, n: HTMLDivElement | null) => { if (n) nodes.current.set(id, n); else nodes.current.delete(id); }).current;
  useEffect(() => {
    if (!shown.length) return;
    let frame = 0, until = 0;
    const drawn = new Map<string, Konva.Node | null>();
    const find = (id: string) => {
      const hit = drawn.get(id);
      if (hit && hit.getStage()) return hit;
      let n: Konva.Node | null = null;
      for (const st of Konva.stages) { n = st.findOne((x: Konva.Node) => x.id() === id) ?? null; if (n) break; }
      drawn.set(id, n);
      return n;
    };
    const sync = () => {
      for (const [id, div] of nodes.current) {
        const n = find(id);
        if (!n) continue;
        const el = shown.find((e) => e.id === id);
        if (!el) continue;
        div.style.left = `calc(${cssNum(n.x())}px * var(--cam-s) + var(--cam-x))`;
        div.style.top = `calc(${cssNum(n.y())}px * var(--cam-s) + var(--cam-y))`;
        div.style.width = `${cssNum(el.width * n.scaleX())}px`;
        div.style.height = `${cssNum(el.height * n.scaleY())}px`;
        div.style.transform = `scale(var(--cam-s)) rotate(${cssNum(n.rotation())}deg)`;
      }
    };
    const loop = () => {
      sync();
      frame = performance.now() < until ? requestAnimationFrame(loop) : 0;
    };
    const start = (ms: number) => { until = Math.max(until, performance.now() + ms); if (!frame) frame = requestAnimationFrame(loop); };
    const down = () => start(60_000);
    const up = () => { until = performance.now() + 400; if (!frame) frame = requestAnimationFrame(loop); };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    // Arrow keys, undo and other people's edits move items too.
    start(300);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, [shown]);

  // Frames stack in the order of their items; the order in the page stays put, so restacking doesn't load a frame again.
  const byZ = [...shown].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
  if (!shown.length) return null;
  return (
    <div className="pointer-events-none absolute left-0 top-0 z-[3]">
      {shown.map((el) => <GoogleFrame key={el.id} el={el} rank={byZ.indexOf(el) + 1} active={active === el.id} onActive={setActive} registerNode={registerNode} />)}
    </div>
  );
});
