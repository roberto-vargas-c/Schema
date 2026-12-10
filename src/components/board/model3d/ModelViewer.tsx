"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Axis3d, Camera, Check, Eye, EyeOff, ImageUp, Layers, Loader2, RotateCcw } from "lucide-react";
import type { ModelFormat, ModelLayer, ModelView } from "@/lib/board/models";
import type { ModelStage } from "./stage";
import { registerModelCapture } from "../modelCapture";
import { tr } from "@/lib/i18n";

/**
 * A 3D model, live: drag to turn it, scroll or pinch to zoom, right-drag or two fingers to pan. It fills its parent (a
 * ViewerFrame). The file is downloaded and read here, in the browser, and three.js arrives with the first model opened.
 */
export function ModelViewer({ id, src, format, view, aspect, dark, onSaveView, onShot }: {
  /** The item's id, under which other board tools can ask for a picture of the current view (see modelCapture). */
  id?: string;
  src: string; format: ModelFormat;
  /** The view to open with (the one its picture on the board shows). */
  view?: ModelView | null;
  /** Width over height of the item on the board, which its picture is taken for. */
  aspect: number;
  dark?: boolean;
  /** Editors: keeps the current view and layers as the model's picture on the board. */
  onSaveView?: (view: ModelView, poster: Blob) => Promise<void>;
  /** Editors: puts a picture of the current view on the board, next to the model (to mark up, or to start an AI image from). */
  onShot?: (picture: Blob, size: { width: number; height: number }) => Promise<void>;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<ModelStage | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const aspectRef = useRef(aspect);
  aspectRef.current = aspect;
  const [phase, setPhase] = useState<{ at: "download"; done: number } | { at: "read" } | { at: "ready" } | { at: "error"; message: string }>({ at: "download", done: 0 });
  const [layers, setLayers] = useState<ModelLayer[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [layersOpen, setLayersOpen] = useState(false);
  const [saving, setSaving] = useState<"no" | "busy" | "done">("no");
  const [shooting, setShooting] = useState<"no" | "busy" | "done">("no");
  const [hint, setHint] = useState(true);
  const [touch, setTouch] = useState(false);

  useEffect(() => {
    let alive = true;
    const abort = new AbortController();
    let stage: ModelStage | null = null;
    let observer: ResizeObserver | null = null;
    let unregister: (() => void) | null = null;
    (async () => {
      try {
        const res = await fetch(src, { signal: abort.signal });
        if (!res.ok) throw new Error(tr("The model file couldn't be downloaded ({status}).", { status: res.status }));
        const total = Number(res.headers.get("content-length")) || 0;
        let data: ArrayBuffer;
        if (res.body && total) {
          // Read in pieces, to show how far along a large model is.
          const bytes = new Uint8Array(total);
          const reader = res.body.getReader();
          let at = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (at + value.length > total) throw new Error(tr("The model file couldn't be downloaded ({status}).", { status: "size" }));
            bytes.set(value, at);
            at += value.length;
            if (alive) setPhase({ at: "download", done: at / total });
          }
          data = bytes.buffer.slice(0, at);
        } else data = await res.arrayBuffer();
        if (!alive) return;
        setPhase({ at: "read" });
        const [{ parseModel }, { ModelStage: Stage }] = await Promise.all([import("./loaders"), import("./stage")]);
        const model = await parseModel(format, data);
        if (!alive || !canvasRef.current || !boxRef.current) return;
        stage = new Stage(canvasRef.current, true);
        stageRef.current = stage;
        stage.setModel(model);
        const size = () => {
          const r = boxRef.current?.getBoundingClientRect();
          if (r && r.width > 0 && r.height > 0) stage!.resize(r.width, r.height, Math.min(window.devicePixelRatio || 1, 2));
        };
        size();
        stage.applyView(viewRef.current);
        stage.onMove = () => setHint(false);
        observer = new ResizeObserver(size);
        observer.observe(boxRef.current);
        if (id) {
          unregister = registerModelCapture(id, (w, h, background) => {
            const r = boxRef.current?.getBoundingClientRect();
            const a = r && r.width > 0 && r.height > 0 ? r.width / r.height : clampAspect(aspectRef.current);
            const width = w ?? 1600;
            return stage!.snapshot(width, h ?? Math.round(width / a), background ?? undefined);
          });
        }
        setLayers(model.layers);
        setHidden(new Set(viewRef.current?.hidden ?? model.layers.filter((l) => l.off).map((l) => l.id)));
        setPhase({ at: "ready" });
      } catch (e) {
        if (!alive || abort.signal.aborted) return;
        const message = e instanceof Error && e.message ? tr(e.message) : tr("This model can't be shown.");
        setPhase({ at: "error", message });
      }
    })();
    return () => {
      alive = false;
      abort.abort();
      observer?.disconnect();
      unregister?.();
      stage?.dispose();
      stageRef.current = null;
    };
  }, [src, format, id]);

  useEffect(() => {
    setTouch(window.matchMedia?.("(pointer: coarse)").matches ?? false);
    const t = setTimeout(() => setHint(false), 6000);
    return () => clearTimeout(t);
  }, []);

  const show = useCallback((next: Set<string>) => {
    setHidden(next);
    stageRef.current?.setHidden(next);
    setSaving("no");
  }, []);
  const reset = () => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.applyView(viewRef.current);
    setHidden(new Set(viewRef.current?.hidden ?? layers.filter((l) => l.off).map((l) => l.id)));
  };
  const turnUp = () => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.setUp(stage.up === "z" ? "y" : "z");
    stage.fit();
    setSaving("no");
  };
  const save = async () => {
    const stage = stageRef.current;
    if (!stage || !onSaveView || saving === "busy") return;
    setSaving("busy");
    try {
      const width = 960;
      await onSaveView(stage.getView(), await stage.snapshot(width, Math.round(width / clampAspect(aspect))));
      setSaving("done");
    } catch {
      setSaving("no");
    }
  };

  const shoot = async () => {
    const stage = stageRef.current, r = boxRef.current?.getBoundingClientRect();
    if (!stage || !r || !onShot || shooting === "busy") return;
    setShooting("busy");
    try {
      // What is on screen now, at twice a laptop screen's sharpness at most; on white, as a render service wants it.
      const width = Math.round(Math.min(2400, Math.max(1200, r.width * 2)));
      const height = Math.round(width * (r.height / r.width));
      await onShot(await stage.snapshot(width, height, "#ffffff"), { width, height });
      setShooting("done");
      setTimeout(() => setShooting((s) => (s === "done" ? "no" : s)), 2500);
    } catch {
      setShooting("no");
    }
  };

  const ready = phase.at === "ready";
  const tool = "flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40 [&>svg]:shrink-0";
  return (
    <div ref={boxRef} className="@container absolute inset-0 select-none overflow-hidden" data-model-viewer={phase.at}
      style={{ background: dark ? "radial-gradient(120% 90% at 50% 35%, #232c38 0%, #161c24 100%)" : "radial-gradient(120% 90% at 50% 35%, #ffffff 0%, #e9edf2 100%)" }}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none outline-none" style={{ opacity: ready ? 1 : 0 }} />
      {(phase.at === "download" || phase.at === "read") && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-sm text-slate-600">
          <Loader2 size={22} className="animate-spin text-brand-600" />
          <span>{phase.at === "download" ? tr("Downloading the model… {pct}%", { pct: Math.round(phase.done * 100) }) : tr("Reading the model…")}</span>
          {phase.at === "download" && (
            <div className="h-1 w-40 max-w-[60%] overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-brand-500 transition-[width]" style={{ width: `${Math.round(phase.done * 100)}%` }} /></div>
          )}
        </div>
      )}
      {phase.at === "error" && (
        <div className="absolute inset-0 flex items-center justify-center p-5 text-center text-sm text-slate-700"><p className="max-w-md">{phase.message}</p></div>
      )}
      {ready && hint && !layersOpen && (
        <div className="pointer-events-none absolute left-1/2 top-2 max-w-[92%] -translate-x-1/2 truncate rounded-full bg-slate-900/75 px-3 py-1 text-xs text-white">
          {touch ? tr("One finger turns · two fingers zoom and move") : tr("Drag to turn · scroll to zoom · right-drag to move")}
        </div>
      )}
      {ready && (
        <div className="card absolute bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-1/2 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto p-1 shadow-lg">
          {layers.length > 0 && (
            <button className={`${tool} ${layersOpen ? "bg-brand-50 text-brand-700" : ""}`} aria-pressed={layersOpen} aria-label={tr("Layers")} title={tr("Show and hide layers")} onClick={() => setLayersOpen((o) => !o)}>
              <Layers size={16} /><span className="@max-[600px]:hidden">{tr("Layers")}</span>
              {hidden.size > 0 && <span className="rounded-full bg-slate-200 px-1.5 text-[11px] tabular-nums text-slate-600">{layers.length - hidden.size}/{layers.length}</span>}
            </button>
          )}
          <button className={tool} aria-label={tr("Reset view")} title={tr("Back to the saved view")} onClick={reset}><RotateCcw size={16} /><span className="@max-[600px]:hidden">{tr("Reset view")}</span></button>
          <button className={tool} title={tr("Lying on its side? Switch between Z up and Y up")} aria-label={tr("Turn upright")} onClick={turnUp}><Axis3d size={16} /></button>
          {onShot && (
            <button className={tool} disabled={shooting === "busy"} data-model-shot aria-label={tr("Take picture")} title={tr("Put a picture of this view on the board, next to the model")} onClick={shoot}>
              {shooting === "busy" ? <Loader2 size={16} className="animate-spin" /> : shooting === "done" ? <Check size={16} className="text-brand-600" /> : <Camera size={16} />}
              <span className="@max-[600px]:hidden">{shooting === "done" ? tr("Added") : tr("Take picture")}</span>
            </button>
          )}
          {onSaveView && (
            <button className={tool} disabled={saving === "busy"} aria-label={tr("Set as cover")} title={tr("Use this view and these layers as the model's picture on the board")} onClick={save}>
              {saving === "busy" ? <Loader2 size={16} className="animate-spin" /> : saving === "done" ? <Check size={16} className="text-brand-600" /> : <ImageUp size={16} />}
              <span className="@max-[600px]:hidden">{saving === "done" ? tr("Saved") : tr("Set as cover")}</span>
            </button>
          )}
        </div>
      )}
      {ready && layersOpen && layers.length > 0 && (
        <div className="card absolute bottom-[calc(max(0.5rem,env(safe-area-inset-bottom))+3.25rem)] left-2 right-2 top-auto flex max-h-[55%] flex-col shadow-lg sm:bottom-auto sm:right-auto sm:top-2 sm:max-h-[calc(100%-4.5rem)] sm:w-64">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500">{tr("Layers")}</span>
            <button className="text-xs text-brand-700 hover:underline" onClick={() => show(hidden.size ? new Set() : new Set(layers.map((l) => l.id)))}>
              {hidden.size ? tr("Show all") : tr("Hide all")}
            </button>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1">
            {layers.map((l) => {
              const off = hidden.has(l.id);
              return (
                <li key={l.id}>
                  <button className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100" aria-pressed={!off}
                    onClick={() => { const next = new Set(hidden); if (off) next.delete(l.id); else next.add(l.id); show(next); }}>
                    {off ? <EyeOff size={15} className="shrink-0 text-slate-400" /> : <Eye size={15} className="shrink-0 text-slate-600" />}
                    <span className="h-3 w-3 shrink-0 rounded-sm border border-slate-300" style={{ background: l.color ?? "#d9dde3" }} />
                    <span className={`min-w-0 flex-1 truncate ${off ? "text-slate-400" : "text-slate-800"}`} title={l.name}>{l.name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** A poster is never taken thinner than 1:3 or wider than 4:1, however the item was stretched. */
const clampAspect = (a: number) => (Number.isFinite(a) && a > 0 ? Math.max(1 / 3, Math.min(a, 4)) : 4 / 3);
