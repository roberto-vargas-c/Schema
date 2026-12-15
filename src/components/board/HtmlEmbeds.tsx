"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Check, Code2, Maximize2, Minimize2, Play, ShieldCheck, Square, X } from "lucide-react";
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
  embeds, runs, origin, dark, meId, selection, interactive, onCode, onShot,
}: {
  embeds: EmbedElement[]; runs: EmbedRuns; origin: string; dark: boolean; meId: string | null;
  /** Selected item ids, and every item (for frames): what is being dragged hides its frame until it is put down. */
  selection: { ids: string[]; all: BoardElement[] };
  /** False while a drawing tool is picked: clicks then draw, and don't reach into embeds. */
  interactive: boolean;
  onCode: (el: EmbedElement) => void;
  /** Puts a picture of what an embed shows on the board, next to it (editors). Without it there is no camera button. */
  onShot?: (el: EmbedElement, picture: Blob, size: { width: number; height: number }) => Promise<void>;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  // Which running pages draw on a canvas, as they told us themselves (by run token): those can have their picture taken.
  const [views, setViews] = useState<Map<string, { gl: boolean }>>(new Map());
  const [shooting, setShooting] = useState<{ id: string; state: "busy" | "done" } | null>(null);
  const shotN = useRef(0);
  const frameOf = (id: string) => rootRef.current?.querySelector<HTMLIFrameElement>(`[data-embed="${CSS.escape(id)}"] iframe`) ?? null;

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { type?: unknown; gl?: unknown } | null;
      if (!d || d.type !== "schema:view" || !e.source) return;
      for (const frame of rootRef.current?.querySelectorAll<HTMLIFrameElement>("[data-embed] iframe") ?? []) {
        if (frame.contentWindow !== e.source) continue;
        const id = frame.closest<HTMLElement>("[data-embed]")?.dataset.embed;
        const el = live.current.embeds.find((x) => x.id === id);
        const token = el?.html?.key ? runToken(el) : null;
        if (token) setViews((cur) => (cur.get(token)?.gl || (cur.has(token) && !d.gl) ? cur : new Map(cur).set(token, { gl: d.gl === true })));
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  /** Asks the page for a picture of its canvas (see VIEW_HOOK) and hands it on as an ordinary JPEG. */
  const shoot = async (el: EmbedElement) => {
    const win = frameOf(el.id)?.contentWindow;
    if (!win || !onShot || shooting?.state === "busy") return;
    setShooting({ id: el.id, state: "busy" });
    try {
      const n = ++shotN.current;
      const url = await new Promise<string | null>((resolve) => {
        const done = (v: string | null) => { window.removeEventListener("message", onMessage); clearTimeout(timer); resolve(v); };
        const onMessage = (e: MessageEvent) => {
          const d = e.data as { type?: unknown; n?: unknown; url?: unknown } | null;
          if (e.source !== win || !d || d.type !== "schema:shot-result" || d.n !== n) return;
          done(typeof d.url === "string" && d.url.startsWith("data:image/jpeg;base64,") && d.url.length < 24e6 ? d.url : null);
        };
        const timer = setTimeout(() => done(null), 5000);
        window.addEventListener("message", onMessage);
        win.postMessage({ type: "schema:shot", n }, "*");
      });
      if (!url) throw new Error("no picture");
      // What came from the page is drawn again here, so what goes on the board is a picture and nothing else.
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext("2d")!.drawImage(img, 0, 0);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.92));
      if (!blob) throw new Error("no picture");
      await onShot(el, blob, { width: c.width, height: c.height });
      setShooting({ id: el.id, state: "done" });
      setTimeout(() => setShooting((s) => (s?.id === el.id && s.state === "done" ? null : s)), 1600);
    } catch {
      setShooting(null);
    }
  };

  // Full screen: what happens there stays there (the board must not pan, zoom or pick items behind it), and Esc leaves.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const inFull = (e: Event) => !!(e.target as Element | null)?.closest?.("[data-embed-full]");
    const stop = (e: Event) => { if (inFull(e)) e.stopPropagation(); };
    const wheel = (e: WheelEvent) => { if (inFull(e)) { e.stopPropagation(); if (e.ctrlKey) e.preventDefault(); } };
    const types = ["pointermove", "mousedown", "touchstart", "touchmove", "dblclick", "gesturestart", "gesturechange", "contextmenu"];
    types.forEach((t) => root.addEventListener(t, stop));
    root.addEventListener("wheel", wheel, { passive: false });
    return () => { types.forEach((t) => root.removeEventListener(t, stop)); root.removeEventListener("wheel", wheel); };
  }, []);
  const fullId = runs.full, setFull = runs.setFull;
  useEffect(() => {
    if (!fullId) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setFull(null); } };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [fullId, setFull]);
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
        const running = runs.isRunning(el), active = running && runs.active === el.id;
        const full = running && runs.full === el.id;
        if (!full && (w < 80 || h < 24)) return null;
        const view = running && el.html?.key ? views.get(runToken(el)!) : undefined;
        const shot = shooting?.id === el.id ? shooting.state : null;
        const camera = !!view && !!onShot;
        const tools = el.width >= 200;
        const tool = "pointer-events-auto absolute flex h-[22px] w-[24px] items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50";
        const bar = "flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-2 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-50 max-sm:h-9";
        const shotTitle = tr("Put a picture of this view on the board, next to the embed");
        // In place the box sits on its item and follows the board; full screen it takes the window. The frame stays the
        // same element either way, so the page isn't loaded again and a 3D scene keeps the view it had.
        return (
          <div key={el.id} data-embed={el.id} {...(full ? { "data-embed-full": "", "data-own-gestures": "" } : {})}
            className={full ? "pointer-events-auto fixed inset-0 z-50 flex flex-col items-center bg-slate-900/70 sm:p-6" : "pointer-events-none absolute left-0 top-0 z-[3]"}
            onClick={full ? (e) => { if (e.target === e.currentTarget) runs.setFull(null); } : undefined}
            style={full ? { colorScheme: dark ? "dark" : "light" } : {
              transformOrigin: "0 0", opacity: el.opacity ?? 1, visibility: moving(el) ? "hidden" : undefined,
              transform: `translate(calc(${cssNum(el.x)}px * var(--cam-s) + var(--cam-x)), calc(${cssNum(el.y)}px * var(--cam-s) + var(--cam-y))) scale(var(--cam-s)) rotate(${cssNum(el.rotation || 0)}deg)`,
            }}>
            {full && (
              <div key="bar" className="flex h-12 w-full max-w-7xl shrink-0 items-center gap-1 border-b border-slate-200 bg-white pl-3 pr-1.5 pt-[env(safe-area-inset-top)] max-sm:h-[calc(3rem+env(safe-area-inset-top))] sm:rounded-t-xl">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-slate-800">{el.title || (el.html ? tr("HTML embed") : hostOf(el.url))}</div>
                  <div className="truncate text-[11px] leading-tight text-slate-500">{view?.gl ? tr("3D scene") : el.html ? tr("Interactive embed") : tr("Live page from {site}", { site: hostOf(el.url) })}</div>
                </div>
                {camera && (
                  <button className={bar} disabled={shot === "busy"} data-embed-shot title={shotTitle} aria-label={tr("Take picture")} onClick={() => { void shoot(el); }}>
                    {shot === "done" ? <Check size={16} /> : <Camera size={16} />}
                    <span className="max-sm:hidden">{shot === "done" ? tr("Added") : tr("Take picture")}</span>
                  </button>
                )}
                <button className={`${bar} w-8 px-0 max-sm:w-9`} title={tr("Back to the board")} aria-label={tr("Back to the board")} onClick={() => runs.setFull(null)}><Minimize2 size={16} /></button>
                <button className={`${bar} w-8 px-0 max-sm:w-9`} title={tr("Close")} aria-label={tr("Close")} onClick={() => runs.setFull(null)}><X size={16} /></button>
              </div>
            )}
            <div key="body" className={full
              ? "min-h-0 w-full max-w-7xl flex-1 overflow-hidden bg-white sm:max-h-[53rem] sm:rounded-b-xl sm:shadow-2xl"
              : `absolute overflow-hidden rounded-b-[9px] ${active ? "pointer-events-auto ring-2 ring-brand-500" : ""}`}
              style={full ? undefined : { left: 1, top: EMBED_HEADER, width: w, height: h }}>
              {running
                ? <EmbedFrame el={el} origin={origin} dark={dark} className="h-full w-full" />
                : <RunPrompt el={el} origin={origin} small={h < 150 || w < 240} onRun={() => runs.run(el)} onCode={el.html ? () => onCode(el) : undefined} />}
            </div>
            {running && !full && (
              <div key="tools">
                {tools && camera && (
                  <button className={tool} disabled={shot === "busy"} data-embed-shot style={{ left: el.width - EMBED_STOP_ROOM, top: (EMBED_HEADER - 22) / 2 }}
                    title={shotTitle} aria-label={tr("Take picture")} onClick={() => { void shoot(el); }}>
                    {shot === "done" ? <Check size={13} /> : <Camera size={13} />}
                  </button>
                )}
                {tools && (
                  <button className={tool} data-embed-expand style={{ left: el.width - EMBED_STOP_ROOM + 28, top: (EMBED_HEADER - 22) / 2 }}
                    title={tr("Full screen")} aria-label={tr("Full screen")} onClick={() => runs.setFull(el.id)}>
                    <Maximize2 size={13} />
                  </button>
                )}
                <button className="pointer-events-auto absolute flex h-[22px] w-[52px] items-center justify-center gap-1 rounded-md text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  style={{ left: el.width - 60, top: (EMBED_HEADER - 22) / 2 }} title={tr("Stop this embed")} aria-label={tr("Stop this embed")}
                  onClick={() => runs.stop(el.id)}>
                  <Square size={10} fill="currentColor" /> {tr("Stop")}
                </button>
              </div>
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
