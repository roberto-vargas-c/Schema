"use client";

import { useEffect, useRef, useState } from "react";
import { Code2, Play, ShieldCheck, Square } from "lucide-react";
import type { BoardElement, EmbedElement } from "@/lib/board/types";
import { EMBED_HEADER, EMBED_STOP_ROOM, HTML_SANDBOX, PAGE_SANDBOX, embedSrc, safeFrameUrl } from "@/lib/board/htmlEmbed";
import { cssNum } from "./geometry";
import { runToken, useEmbedStamp, type EmbedRuns } from "./embedRuns";
import { tr } from "@/lib/i18n";

/** Where a frame's address comes from: our own file on the embed origin, or the other site's https address. */
function frameSrc(el: EmbedElement, origin: string): string | null {
  return el.html?.key ? embedSrc(origin, el.html.key) : el.live ? safeFrameUrl(el.url) : null;
}

const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

/** The frame an embed runs in. Our own pages get the tight sandbox and no permissions; another site's page keeps its own origin. */
export function EmbedFrame({ el, origin, dark, className }: { el: EmbedElement; origin: string; dark: boolean; className?: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const src = frameSrc(el, origin);
  const own = !!el.html?.key;
  // Pages that follow the system's light or dark setting follow the board's instead, where the browser passes it on.
  const tell = () => { if (own) ref.current?.contentWindow?.postMessage({ type: "schema:theme", theme: dark ? "dark" : "light" }, "*"); };
  useEffect(tell, [dark]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!src) return null;
  // Our own pages read the mode from the address as they start (no flash of the other one); the frame isn't reloaded when
  // only this part of the address changes.
  const address = own ? `${src}#theme=${dark ? "dark" : "light"}` : src;
  return (
    <iframe ref={ref} src={address} title={el.title || tr("Embedded content")} className={className} onLoad={tell}
      sandbox={own ? HTML_SANDBOX : PAGE_SANDBOX} referrerPolicy="no-referrer" loading="eager"
      allow={own ? "" : "fullscreen; clipboard-write"} {...(own ? { credentialless: "" } : {})}
      style={{ border: 0, colorScheme: dark ? "dark" : "light", background: own ? (dark ? "#1c232d" : "#ffffff") : "#ffffff" }} />
  );
}

/**
 * The running side of embeds, laid over the board: for each HTML embed or live page, the frame it runs in, or the
 * question that comes before it runs. Each box sits on its item's body (under the title strip the canvas draws) and
 * scales with the board like everything else. A frame only takes the pointer once its embed is the active one, so
 * panning, zooming and dragging over it keep working.
 */
export function HtmlEmbeds({
  embeds, runs, origin, dark, meId, selection, interactive, onCode,
}: {
  embeds: EmbedElement[]; runs: EmbedRuns; origin: string; dark: boolean; meId: string | null;
  /** Selected item ids, and every item (for frames): what is being dragged hides its frame until it is put down. */
  selection: { ids: string[]; all: BoardElement[] };
  /** False while a drawing tool is picked: clicks then draw, and don't reach into embeds. */
  interactive: boolean;
  onCode: (el: EmbedElement) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const live = useRef({ embeds, runs, interactive });
  live.current = { embeds, runs, interactive };

  // One pointer watcher for the board: a plain click on a running embed makes it the active one; a press anywhere else
  // hands the pointer back to the board; and a drag hides the frames of what is being moved (the canvas moves the item
  // itself, the frame catches up when it is put down).
  useEffect(() => {
    let down: { x: number; y: number; t: number; onCanvas: boolean } | null = null;
    const canvasOf = (t: EventTarget | null) => (t instanceof HTMLCanvasElement ? (t.closest("[data-board-canvas]") as HTMLElement | null) : null);
    const onDown = (e: PointerEvent) => {
      const inside = rootRef.current?.contains(e.target as Node);
      if (!inside && live.current.runs.active) live.current.runs.setActive(null);
      down = { x: e.clientX, y: e.clientY, t: Date.now(), onCanvas: !!canvasOf(e.target) };
    };
    const onMove = (e: PointerEvent) => {
      if (down?.onCanvas && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) setDragging(true);
    };
    const onUp = (e: PointerEvent) => {
      const d = down;
      down = null;
      // After the canvas has put the item down and React has its new place.
      setTimeout(() => setDragging(false), 60);
      const box = canvasOf(e.target);
      if (!d?.onCanvas || !box || e.button !== 0 || !live.current.interactive) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || Date.now() - d.t > 500) return;
      const r = box.getBoundingClientRect();
      const cam = {
        x: parseFloat(box.style.getPropertyValue("--cam-x")) || 0, y: parseFloat(box.style.getPropertyValue("--cam-y")) || 0,
        s: parseFloat(box.style.getPropertyValue("--cam-s")) || 1,
      };
      const wx = (e.clientX - r.left - cam.x) / cam.s, wy = (e.clientY - r.top - cam.y) / cam.s;
      // The one on top, among running embeds whose body holds the point (turned ones are tested in their own axes).
      const hit = live.current.embeds.filter((el) => {
        if (!live.current.runs.isRunning(el)) return false;
        const a = (-(el.rotation || 0) * Math.PI) / 180, dx = wx - el.x, dy = wy - el.y;
        const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
        return lx >= 0 && lx <= el.width && ly >= EMBED_HEADER && ly <= el.height;
      }).sort((p, q) => q.z - p.z)[0];
      if (hit) live.current.runs.setActive(hit.id);
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, []);

  // What moves with the drag: the selected items, and what sits in a selected frame.
  const moving = (el: EmbedElement) => {
    if (!dragging) return false;
    if (selection.ids.includes(el.id)) return true;
    const cx = el.x + el.width / 2, cy = el.y + el.height / 2;
    return selection.all.some((f) => f.type === "frame" && selection.ids.includes(f.id) && cx >= f.x && cx <= f.x + f.width && cy >= f.y && cy <= f.y + f.height);
  };

  return (
    <div ref={rootRef}>
      {embeds.map((el) => {
        // Face-down in private mode: nothing of it shows, so nothing of it runs.
        if (el.privateOwner && el.privateOwner !== meId) return null;
        if (!runToken(el)) return null;
        const w = Math.max(0, el.width - 2), h = Math.max(0, el.height - EMBED_HEADER - 1);
        if (w < 80 || h < 24) return null;
        const running = runs.isRunning(el), active = running && runs.active === el.id;
        return (
          <div key={el.id} className="pointer-events-none absolute left-0 top-0 z-[3]" data-embed={el.id}
            style={{
              transformOrigin: "0 0", opacity: el.opacity ?? 1, visibility: moving(el) ? "hidden" : undefined,
              transform: `translate(calc(${cssNum(el.x)}px * var(--cam-s) + var(--cam-x)), calc(${cssNum(el.y)}px * var(--cam-s) + var(--cam-y))) scale(var(--cam-s)) rotate(${cssNum(el.rotation || 0)}deg)`,
            }}>
            <div className={`absolute overflow-hidden rounded-b-[9px] ${active ? "pointer-events-auto ring-2 ring-brand-500" : ""}`}
              style={{ left: 1, top: EMBED_HEADER, width: w, height: h }}>
              {running
                ? <EmbedFrame el={el} origin={origin} dark={dark} className="h-full w-full" />
                : <RunPrompt el={el} origin={origin} small={h < 150 || w < 240} onRun={() => runs.run(el)} onCode={el.html ? () => onCode(el) : undefined} />}
            </div>
            {running && (
              <button className="pointer-events-auto absolute flex h-[22px] w-[52px] items-center justify-center gap-1 rounded-md text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                style={{ left: el.width - EMBED_STOP_ROOM, top: (EMBED_HEADER - 22) / 2 }} title={tr("Stop this embed")} aria-label={tr("Stop this embed")}
                onClick={() => runs.stop(el.id)}>
                <Square size={10} fill="currentColor" /> {tr("Stop")}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Before an embed runs for someone: what it is, who put it there (as the server recorded it), and the button that starts it. */
function RunPrompt({ el, origin, small, onRun, onCode }: { el: EmbedElement; origin: string; small: boolean; onRun: () => void; onCode?: () => void }) {
  const stamp = useEmbedStamp(origin, el.html?.key, true);
  const who = stamp?.by.name;
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-100 p-3 text-center">
      {!small && (
        <>
          <p className="max-w-[22rem] text-sm font-medium text-slate-800">
            {el.html
              ? who ? tr("Interactive embed added by {name}", { name: who }) : tr("Interactive embed")
              : tr("Live page from {site}", { site: hostOf(el.url) })}
          </p>
          <p className="flex max-w-[22rem] items-start gap-1.5 text-left text-xs text-slate-500">
            <ShieldCheck size={14} className="mt-px shrink-0 text-brand-600" />
            <span>{el.html
              ? tr("It runs in a sandbox: it can't see this board, your account or other sites.")
              : tr("It opens in a frame and can't see this board. The site will see that you opened it.")}</span>
          </p>
        </>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button className="btn-primary pointer-events-auto py-1.5" onClick={onRun} title={el.html ? tr("Run this embed") : tr("Load this page")}>
          <Play size={14} fill="currentColor" /> {el.html ? tr("Run") : tr("Load")}
        </button>
        {onCode && !small && (
          <button className="btn-outline pointer-events-auto py-1.5" onClick={onCode}><Code2 size={14} /> {tr("View code")}</button>
        )}
      </div>
    </div>
  );
}
