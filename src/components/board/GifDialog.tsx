"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, ImagePlus, X } from "lucide-react";
import type { ImageElement, VideoElement } from "@/lib/board/types";
import { cropRect } from "@/lib/board/imageExport";
import {
  backAndForth, fitInside, gifBytesText, gifSize, videoFrames,
  DEFAULT_FRAME_SECONDS, DEFAULT_GIF_FPS, DEFAULT_GIF_SIZE, GIF_FPS, GIF_FRAME_SECONDS, GIF_SIZES, MAX_GIF_PICTURES, MAX_GIF_SECONDS, START_GIF_SECONDS,
} from "@/lib/board/gifMake";
import { encodeGif } from "./gifEncode";
import { saveBlob } from "./downloads";
import { TrimBar, trimRange, MIN_TRIM } from "./VideoTrim";
import { tr, trn } from "@/lib/i18n";

/** What the GIF is made from: pictures on the board (more can be added from the computer), or one video. */
export type GifSource =
  | { kind: "pictures"; pictures: Pick<ImageElement, "id" | "src" | "crop" | "flipX" | "flipY">[] }
  | { kind: "video"; video: VideoElement };

type Look = { crop?: ImageElement["crop"]; flipX?: boolean; flipY?: boolean };
type Frame = { key: string; canvas: HTMLCanvasElement };
/** Pictures are kept no larger than the largest GIF, so a board of big photos doesn't fill the memory. */
const KEEP_SIDE = GIF_SIZES[GIF_SIZES.length - 1];

async function decodePicture(blob: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  try {
    return await createImageBitmap(blob);
  } catch {
    // SVGs and a few older formats only load as an <img>.
    const url = URL.createObjectURL(blob);
    try {
      const img = new window.Image();
      await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = url; });
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}

/** The picture as it looks on the board (cropped and mirrored), drawn once at the size the GIF maker keeps. */
async function pictureFrame(blob: Blob, look: Look = {}): Promise<HTMLCanvasElement> {
  const pic = await decodePicture(blob);
  const part = cropRect(pic.width, pic.height, look.crop);
  const { width, height } = gifSize(part.width, part.height, KEEP_SIDE);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(look.flipX ? width : 0, look.flipY ? height : 0);
  ctx.scale(look.flipX ? -1 : 1, look.flipY ? -1 : 1);
  ctx.drawImage(pic, part.x, part.y, part.width, part.height, 0, 0, width, height);
  if ("close" in pic) (pic as ImageBitmap).close();
  return canvas;
}

function drawFitted(ctx: CanvasRenderingContext2D, frame: HTMLCanvasElement, W: number, H: number) {
  ctx.clearRect(0, 0, W, H);
  const at = fitInside(frame.width, frame.height, W, H);
  ctx.drawImage(frame, at.x, at.y, at.width, at.height);
}

/** Shows `time` of the video and resolves once that frame can be drawn. */
function seekTo(video: HTMLVideoElement, time: number) {
  return new Promise<void>((resolve) => {
    if (Math.abs(video.currentTime - time) < 0.001 && video.readyState >= 2) { resolve(); return; }
    const done = () => { clearTimeout(timer); video.removeEventListener("seeked", done); resolve(); };
    // A seek that never reports back (a stalled download) keeps the frame it has instead of hanging the GIF.
    const timer = setTimeout(done, 4000);
    video.addEventListener("seeked", done);
    video.currentTime = time;
  });
}

let nextKey = 0;

/**
 * Makes an animated GIF: from pictures, shown one after the other, or from a part of a video. The GIF is made here in the
 * browser and then goes on the board as a picture that plays, or is saved as a file.
 */
export function GifDialog({ source, maxBytes, onAdd, onClose }: {
  source: GifSource;
  /** The largest file the board takes. */
  maxBytes: number;
  /** Puts the finished GIF on the board. */
  onAdd: (gif: Blob, size: { width: number; height: number }) => Promise<void>;
  onClose: () => void;
}) {
  const isVideo = source.kind === "video";
  const [maxSide, setMaxSide] = useState<number>(DEFAULT_GIF_SIZE);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ share: number; then: "add" | "save" } | null>(null);
  const stop = useRef<AbortController | null>(null);
  /** The last GIF made, so Download after Add to board (or the other way round) doesn't make it twice. */
  const made = useRef<{ key: string; blob: Blob } | null>(null);
  const [madeBytes, setMadeBytes] = useState<{ key: string; bytes: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !stop.current) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); stop.current?.abort(); };
  }, [onClose]);

  // ── Pictures ──
  const [frames, setFrames] = useState<Frame[]>([]);
  const [loading, setLoading] = useState(0);
  const [seconds, setSeconds] = useState<number>(DEFAULT_FRAME_SECONDS);
  const [bounce, setBounce] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const addBlobs = async (items: { blob: () => Promise<Blob>; look?: Look }[]) => {
    setError(null);
    setLoading((n) => n + items.length);
    let failed = 0;
    for (const it of items) {
      try {
        const canvas = await pictureFrame(await it.blob(), it.look);
        setFrames((f) => (f.length >= MAX_GIF_PICTURES ? f : [...f, { key: `f${nextKey++}`, canvas }]));
      } catch { failed++; }
      setLoading((n) => n - 1);
    }
    if (failed) setError(trn(failed, "{n} picture couldn't be read and was left out.", "{n} pictures couldn't be read and were left out."));
  };
  const started = useRef(false);
  useEffect(() => {
    if (source.kind !== "pictures" || started.current) return;
    started.current = true;
    void addBlobs(source.pictures.map((p) => ({
      blob: async () => { const res = await fetch(p.src); if (!res.ok) throw new Error("not found"); return res.blob(); },
      look: p,
    })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const shown = useMemo(() => (bounce ? backAndForth(frames) : frames), [frames, bounce]);
  const pictureSize = frames[0] ? gifSize(frames[0].canvas.width, frames[0].canvas.height, maxSide) : null;
  // The preview plays the pictures the way the GIF will.
  useEffect(() => {
    const canvas = previewRef.current;
    if (isVideo || !canvas || !pictureSize || !shown.length) return;
    canvas.width = pictureSize.width; canvas.height = pictureSize.height;
    const ctx = canvas.getContext("2d")!;
    let i = 0;
    const draw = () => { drawFitted(ctx, shown[i % shown.length].canvas, canvas.width, canvas.height); i++; };
    draw();
    const timer = setInterval(draw, seconds * 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVideo, shown, seconds, pictureSize?.width, pictureSize?.height]);
  const move = (i: number, by: number) => setFrames((f) => {
    const j = i + by;
    if (j < 0 || j >= f.length) return f;
    const next = [...f];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  // ── Video ──
  const video = isVideo ? source.video : null;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [range, setRange] = useState<{ start: number; end: number } | null>(null);
  const [time, setTime] = useState(0);
  const [fps, setFps] = useState<number>(DEFAULT_GIF_FPS);
  const crop = video?.crop;
  const part = nat ? cropRect(nat.w, nat.h, crop) : null;
  const videoSize = part ? gifSize(part.width, part.height, maxSide) : null;
  const plan = range ? videoFrames(range.start, range.end, fps) : null;
  /** Keeps the chosen part within what a GIF can take: the handle that isn't being dragged follows. */
  const changeRange = (start: number, end: number) => {
    setRange((old) => {
      if (end - start <= MAX_GIF_SECONDS) return { start, end };
      return old && start !== old.start ? { start, end: start + MAX_GIF_SECONDS } : { start: end - MAX_GIF_SECONDS, end };
    });
  };

  const size = isVideo ? videoSize : pictureSize;
  const count = isVideo ? plan?.times.length ?? 0 : shown.length;
  const key = isVideo
    ? `${maxSide}|${fps}|${range?.start}|${range?.end}`
    : `${maxSide}|${seconds}|${bounce}|${frames.map((f) => f.key).join()}`;
  const ready = !!size && !loading && (isVideo ? !!plan : frames.length >= 2);

  const make = async (signal: AbortSignal, onProgress: (share: number) => void): Promise<Blob> => {
    if (made.current?.key === key) return made.current.blob;
    const { width, height } = size!;
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    let bytes: Uint8Array<ArrayBuffer>;
    if (video && plan && part) {
      // A player of its own, so the one in the dialog can keep showing the chosen part.
      const v = document.createElement("video");
      v.muted = true; v.playsInline = true; v.preload = "auto";
      await new Promise<void>((ok, fail) => {
        v.onloadeddata = () => ok();
        v.onerror = () => fail(new Error(tr("This video can't be read here.")));
        v.src = video.src;
      });
      try {
        bytes = await encodeGif(plan.times.length, width, height, async (i) => {
          await seekTo(v, plan.times[i]);
          ctx.drawImage(v, part.x, part.y, part.width, part.height, 0, 0, width, height);
          return { data: ctx.getImageData(0, 0, width, height).data, delay: plan.delays[i] };
        }, onProgress, signal);
      } finally {
        v.removeAttribute("src"); v.load();
      }
    } else {
      bytes = await encodeGif(shown.length, width, height, (i) => {
        drawFitted(ctx, shown[i].canvas, width, height);
        return { data: ctx.getImageData(0, 0, width, height).data, delay: seconds * 1000 };
      }, onProgress, signal);
    }
    const blob = new Blob([bytes], { type: "image/gif" });
    made.current = { key, blob };
    setMadeBytes({ key, bytes: blob.size });
    return blob;
  };
  const run = async (then: "add" | "save") => {
    if (!ready || busy) return;
    setError(null);
    const ctl = new AbortController();
    stop.current = ctl;
    setBusy({ share: 0, then });
    videoRef.current?.pause();
    try {
      const blob = await make(ctl.signal, (share) => setBusy({ share, then }));
      if (then === "save") { saveBlob(blob, isVideo ? `${(video!.name ?? "video").replace(/\.[^.]+$/, "")}.gif` : "animation.gif"); return; }
      if (blob.size > maxBytes) {
        const v = { size: gifBytesText(blob.size), max: Math.floor(maxBytes / 1024 / 1024) };
        setError(isVideo ? tr("This GIF is {size}, more than the {max} MB a board takes. Choose a smaller size, fewer frames a second or a shorter part.", v)
          : tr("This GIF is {size}, more than the {max} MB a board takes. Choose a smaller size or fewer pictures.", v));
        return;
      }
      await onAdd(blob, size!);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setError(e instanceof Error ? e.message : tr("Couldn't make the GIF"));
    } finally {
      stop.current = null;
      setBusy(null);
    }
  };

  const field = "flex flex-col gap-1 text-xs font-medium text-slate-500";
  const pct = (v: number) => `${v * 100}%`;
  return (
    <div className="m-scrim fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4" onPointerDown={() => { if (!busy) onClose(); }}>
      <div className="card flex max-h-[94vh] w-[min(92vw,44rem)] flex-col gap-3 overflow-y-auto p-4" data-testid="gif-dialog" onPointerDown={(e) => e.stopPropagation()}>
        <h2 className="font-semibold">{isVideo ? tr("Video to GIF") : tr("Make a GIF")}</h2>

        {video ? (
          <>
            <div className="relative mx-auto max-w-full overflow-hidden rounded-lg bg-black"
              style={part ? { aspectRatio: `${part.width} / ${part.height}`, height: "min(46vh, 22rem)" } : { height: "min(46vh, 22rem)", aspectRatio: "16 / 9" }}>
              {/* Muted and inline so an iPhone plays it here; it loops over the chosen part, cropped as on the board. */}
              <video ref={videoRef} src={`${video.src}#t=0.1`} muted playsInline autoPlay preload="auto" className="pointer-events-none absolute max-w-none"
                style={crop ? { left: pct(-crop.x / crop.width), top: pct(-crop.y / crop.height), width: pct(1 / crop.width), height: pct(1 / crop.height) } : { left: 0, top: 0, width: "100%", height: "100%" }}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget, d = Number.isFinite(v.duration) ? v.duration : 0;
                  setNat({ w: v.videoWidth, h: v.videoHeight }); setDuration(d);
                  if (d) {
                    const r = trimRange(video, d);
                    const end = r.end - r.start > MAX_GIF_SECONDS ? r.start + START_GIF_SECONDS : r.end;
                    setRange({ start: r.start, end }); v.currentTime = r.start; setTime(r.start);
                  }
                }}
                onTimeUpdate={(e) => {
                  const v = e.currentTarget;
                  if (!v.paused && range && (v.currentTime >= range.end || v.currentTime < range.start - 0.3)) v.currentTime = range.start;
                  setTime(v.currentTime);
                }}
                onEnded={(e) => { if (range) { e.currentTarget.currentTime = range.start; void e.currentTarget.play().catch(() => {}); } }} />
            </div>
            {duration > 0 && range ? (
              duration > MIN_TRIM && (
                <TrimBar duration={duration} start={range.start} end={range.end} time={Math.min(duration, time)}
                  onChange={changeRange}
                  onSeek={(t) => { const v = videoRef.current; if (v) { v.currentTime = t; void v.play().catch(() => {}); } setTime(t); }} />
              )
            ) : <p className="text-center text-sm text-slate-500">{tr("Reading the video…")}</p>}
          </>
        ) : (
          <>
            <div className="mx-auto flex h-[min(40vh,18rem)] w-full items-center justify-center rounded-lg bg-slate-100">
              {frames.length ? <canvas ref={previewRef} data-testid="gif-preview" className="max-h-full max-w-full" />
                : <p className="text-sm text-slate-500">{loading ? tr("Reading the pictures…") : tr("Add the pictures that become the GIF's frames.")}</p>}
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1" data-testid="gif-frames">
              {frames.map((f, i) => (
                <div key={f.key} className="group/frame relative h-20 w-20 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-50">
                  <FrameThumb canvas={f.canvas} />
                  <span className="absolute left-1 top-1 rounded bg-slate-900/70 px-1 text-[10px] font-medium tabular-nums text-white">{i + 1}</span>
                  <button className="absolute right-0.5 top-0.5 rounded bg-white/90 p-0.5 text-slate-700 shadow hover:bg-white" title={tr("Remove")} aria-label={tr("Remove picture {n}", { n: i + 1 })}
                    onClick={() => setFrames((all) => all.filter((x) => x.key !== f.key))}><X size={13} /></button>
                  <div className="absolute inset-x-0.5 bottom-0.5 flex justify-between">
                    <button className="rounded bg-white/90 p-0.5 text-slate-700 shadow hover:bg-white disabled:opacity-0" disabled={i === 0} title={tr("Earlier")} aria-label={tr("Move picture {n} earlier", { n: i + 1 })} onClick={() => move(i, -1)}><ChevronLeft size={13} /></button>
                    <button className="rounded bg-white/90 p-0.5 text-slate-700 shadow hover:bg-white disabled:opacity-0" disabled={i === frames.length - 1} title={tr("Later")} aria-label={tr("Move picture {n} later", { n: i + 1 })} onClick={() => move(i, 1)}><ChevronRight size={13} /></button>
                  </div>
                </div>
              ))}
              {frames.length < MAX_GIF_PICTURES && (
                <button className="flex h-20 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-slate-300 text-xs text-slate-500 hover:bg-slate-50"
                  title={tr("Add pictures from this device")} onClick={() => fileRef.current?.click()}>
                  <ImagePlus size={18} />{tr("Add")}
                </button>
              )}
              <input ref={fileRef} type="file" accept="image/*" multiple hidden
                onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void addBlobs(files.map((f) => ({ blob: async () => f }))); }} />
            </div>
          </>
        )}

        <div className="flex flex-wrap items-end gap-3">
          {isVideo ? (
            <label className={field}>{tr("Frames a second")}
              <select className="input py-1 text-sm" value={fps} onChange={(e) => setFps(Number(e.target.value))}>
                {GIF_FPS.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </label>
          ) : (
            <label className={field}>{tr("Each picture shows for")}
              <select className="input py-1 text-sm" value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
                {GIF_FRAME_SECONDS.map((s) => <option key={s} value={s}>{tr("{s} s", { s })}</option>)}
              </select>
            </label>
          )}
          <label className={field}>{tr("Size")}
            <select className="input py-1 text-sm" value={maxSide} onChange={(e) => setMaxSide(Number(e.target.value))}>
              {GIF_SIZES.map((s) => <option key={s} value={s}>{tr("{s} px", { s })}</option>)}
            </select>
          </label>
          {!isVideo && (
            <label className="flex items-center gap-2 pb-1.5 text-sm">
              <input type="checkbox" checked={bounce} onChange={(e) => setBounce(e.target.checked)} />{tr("Play back and forth")}
            </label>
          )}
          {size && count > 0 && (
            <p className="ml-auto pb-1.5 text-xs tabular-nums text-slate-500" data-testid="gif-summary">
              {trn(count, "{n} frame", "{n} frames")} · {size.width} × {size.height}{madeBytes?.key === key ? ` · ${gifBytesText(madeBytes.bytes)}` : ""}
            </p>
          )}
        </div>
        {!isVideo && !loading && frames.length < 2 && <p className="text-xs text-slate-500">{tr("A GIF needs at least two pictures.")}</p>}
        {isVideo && duration > MAX_GIF_SECONDS && <p className="text-xs text-slate-500">{tr("Up to {n} seconds of a video can become a GIF.", { n: MAX_GIF_SECONDS })}</p>}
        {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}

        {busy ? (
          <div className="flex items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(busy.share * 100)}>
              <div className="h-full bg-brand-500 transition-[width]" style={{ width: pct(busy.share) }} />
            </div>
            <span className="text-xs tabular-nums text-slate-500">{busy.share < 1 ? tr("Making the GIF… {p}%", { p: Math.round(busy.share * 100) }) : tr("Adding to the board…")}</span>
            <button className="btn-outline" onClick={() => stop.current?.abort()} disabled={busy.share >= 1}>{tr("Cancel")}</button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button className="btn-ghost flex items-center gap-1.5" disabled={!ready} onClick={() => void run("save")} title={tr("Save the GIF as a file")}><Download size={15} />{tr("Download")}</button>
            <div className="ml-auto flex gap-2">
              <button className="btn-outline" onClick={onClose}>{tr("Cancel")}</button>
              <button className="btn-primary" disabled={!ready} onClick={() => void run("add")}>{tr("Add to board")}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** A frame in the strip, drawn small once. */
function FrameThumb({ canvas }: { canvas: HTMLCanvasElement }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = 160; c.height = 160;
    drawFitted(c.getContext("2d")!, canvas, 160, 160);
  }, [canvas]);
  return <canvas ref={ref} className="h-full w-full" />;
}
