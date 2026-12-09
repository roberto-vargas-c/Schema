"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { fill, type OnboardingCopy } from "@/lib/onboarding/copy";
import { TIP_STEPS, placeTip, type Placement, type Rect } from "@/lib/onboarding/tips";

const shown = (el: Element | null): el is HTMLElement => {
  if (!(el instanceof HTMLElement)) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
};

/** The first target of a step that is on screen now, and the words for it. */
function findTarget(step: (typeof TIP_STEPS)[number]) {
  for (const t of step.targets) {
    const el = document.querySelector(`[data-tour="${t.tour}"]`);
    if (shown(el)) return { el, copy: t.copy };
  }
  return null;
}

const sameRect = (a: Rect | null, b: Rect | null) =>
  a === b || (!!a && !!b && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5);

/**
 * A few tips that point at the toolbar, templates, plug-ins, the board chat and Share, one at a time. Steps whose button
 * isn't there (a viewer has no toolbar tools) are left out. `onFinish` runs once, when the last tip is closed or the
 * tips are skipped.
 */
export function BoardTips({ copy, onFinish }: { copy: OnboardingCopy["tips"]; onFinish: () => void }) {
  const [steps] = useState(() => TIP_STEPS.filter((s) => findTarget(s)));
  const [i, setI] = useState(0);
  const [anchor, setAnchor] = useState<Rect | null>(null);
  const [place, setPlace] = useState<Placement | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const step = steps[i];
  const target = step ? findTarget(step) : null;
  const words = target ? copy.steps[target.copy] : null;

  const finish = useCallback(() => { onFinish(); }, [onFinish]);
  const next = useCallback(() => { if (i + 1 < steps.length) setI(i + 1); else finish(); }, [i, steps.length, finish]);

  // Bring the step's button into view (the phone toolbar scrolls sideways), then follow it while it moves.
  useEffect(() => {
    if (!step) return;
    const first = findTarget(step);
    if (first && first.el.closest("[data-tour='toolbar']") && first.el.dataset.tour !== "toolbar") {
      first.el.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
    }
    let raf = 0;
    let last: Rect | null = null;
    const track = () => {
      const t = findTarget(step);
      const r = t?.el.getBoundingClientRect();
      const rect = r ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
      if (!sameRect(rect, last)) { last = rect; setAnchor(rect); }
      raf = requestAnimationFrame(track);
    };
    track();
    return () => cancelAnimationFrame(raf);
  }, [step]);

  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!tip) return;
    const p = placeTip(anchor, { width: tip.offsetWidth, height: tip.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
    setPlace((o) => (o && o.left === p.left && o.top === p.top && o.side === p.side && o.arrow === p.arrow ? o : p));
  }, [anchor, i]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); finish(); }
      else if (e.key === "ArrowRight" && !(e.target as HTMLElement)?.closest?.("input,textarea,[contenteditable]")) { e.stopPropagation(); e.preventDefault(); next(); }
      else if (e.key === "ArrowLeft" && i > 0 && !(e.target as HTMLElement)?.closest?.("input,textarea,[contenteditable]")) { e.stopPropagation(); e.preventDefault(); setI(i - 1); }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [finish, next, i]);

  useEffect(() => { if (steps.length === 0) finish(); }, [steps.length, finish]);
  if (!step || !words) return null;

  const pad = 6;
  const last = i === steps.length - 1;
  const arrowStyle: React.CSSProperties | undefined = !place || place.side === "center" ? undefined
    : place.side === "right" ? { left: -6, top: place.arrow - 6 }
    : place.side === "left" ? { right: -6, top: place.arrow - 6 }
    : place.side === "below" ? { top: -6, left: place.arrow - 6 }
    : { bottom: -6, left: place.arrow - 6 };

  return (
    <div className="pointer-events-none fixed inset-0 z-[60]" data-board-tips>
      {/* A ring around what the tip is about, with the rest of the screen a little dimmed. Clicks go through. */}
      {anchor && (
        <div className="absolute rounded-xl ring-2 ring-brand-500 transition-all duration-200 motion-reduce:transition-none"
          style={{ left: anchor.left - pad, top: anchor.top - pad, width: anchor.width + pad * 2, height: anchor.height + pad * 2, boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.28)" }} />
      )}
      <div ref={tipRef} role="dialog" aria-live="polite" aria-label={words.title}
        className="card pointer-events-auto absolute w-[min(20rem,calc(100vw-24px))] p-4 shadow-xl transition-[left,top] duration-200 motion-reduce:transition-none"
        style={{ left: place?.left ?? -9999, top: place?.top ?? 0 }}>
        {arrowStyle && <span aria-hidden className="absolute h-3 w-3 rotate-45 border-slate-200 bg-white" style={arrowStyle} />}
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-brand-700">{fill(copy.of, { n: i + 1, total: steps.length })}</p>
            <h2 className="mt-0.5 text-base font-semibold">{words.title}</h2>
          </div>
          <button className="btn-ghost -mr-1 -mt-1 p-1 text-slate-400" title={copy.close} aria-label={copy.close} onClick={finish}><X size={16} /></button>
        </div>
        <p className="relative mt-1.5 text-sm text-slate-600">{words.body}</p>
        <div className="relative mt-4 flex items-center gap-2">
          {!last && <button className="text-sm text-slate-500 hover:text-slate-700 hover:underline" onClick={finish}>{copy.skip}</button>}
          <span className="flex-1" />
          {i > 0 && <button className="btn-ghost px-3 py-1.5 text-sm" onClick={() => setI(i - 1)}>{copy.back}</button>}
          <button className="btn-primary px-3 py-1.5 text-sm" onClick={next} autoFocus>{last ? copy.done : copy.next}</button>
        </div>
      </div>
    </div>
  );
}
