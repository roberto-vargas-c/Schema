"use client";

/**
 * Camera effects for calls: a background behind the person (blurred, a drawn scene or their own picture)
 * and a mask on the face.
 *
 * The camera's picture is drawn frame by frame onto a canvas with the effects, and the canvas is what the
 * call sends, so everyone sees the same thing and nothing changes for them. Finding the person and the
 * face runs in this browser (MediaPipe, with its files served from /mediapipe): no picture leaves the
 * device for it. Until the person can be told from the room, a chosen background covers the whole picture,
 * so the room never shows by accident.
 */

import type { FaceLandmarker, ImageSegmenter } from "@mediapipe/tasks-vision";
import { drawScene, isScene } from "@/lib/board/callScenes";
import { drawMask, isMask, type MaskId } from "@/lib/board/callMasks";

/**
 * `bg`: "none", "blur", "blur-strong", "image" (the person's own picture), "scene:<id>" (drawn, lib/board/callScenes)
 * or "photo:<id>" (one of PHOTOS).
 */
export type CallFx = { bg: string; mask: MaskId | null };
/** Photo backgrounds, in public/call-backgrounds as <id>.jpg and <id>-thumb.jpg (generated with Nano Banana 3 in Magnific). */
export const PHOTOS = ["studio", "concrete", "library", "loft", "garden", "terrace"] as const;
export type PhotoId = (typeof PHOTOS)[number];
export const photoUrl = (id: PhotoId, thumb = false) => `/call-backgrounds/${id}${thumb ? "-thumb" : ""}.jpg`;
const photoOf = (bg: string): PhotoId | null => (bg.startsWith("photo:") && (PHOTOS as readonly string[]).includes(bg.slice(6)) ? (bg.slice(6) as PhotoId) : null);

export const NO_FX: CallFx = { bg: "none", mask: null };
export const fxOn = (fx: CallFx) => fx.bg !== "none" || !!fx.mask;

const FX_KEY = "schema.callFx", IMAGE_KEY = "schema.callBackground";
const FPS = 24;

export function readFx(): CallFx {
  try {
    const v = JSON.parse(localStorage.getItem(FX_KEY) ?? "null");
    const bg = typeof v?.bg === "string" && (["none", "blur", "blur-strong", "image"].includes(v.bg) || (v.bg.startsWith("scene:") && isScene(v.bg.slice(6))) || photoOf(v.bg)) ? v.bg : "none";
    return { bg: bg === "image" && !readBackgroundImage() ? "none" : bg, mask: isMask(v?.mask) ? v.mask : null };
  } catch { return NO_FX; }
}
export function writeFx(fx: CallFx) { try { localStorage.setItem(FX_KEY, JSON.stringify(fx)); } catch { /* private mode */ } }
export function readBackgroundImage(): string | null { try { return localStorage.getItem(IMAGE_KEY); } catch { return null; } }

/** Keeps a picture as the person's own background, sized down for the camera. Resolves to it as a data URL. */
export async function saveBackgroundImage(file: Blob): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1280 / bmp.width, 1280 / bmp.height);
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const url = c.toDataURL("image/jpeg", 0.85);
  try { localStorage.setItem(IMAGE_KEY, url); } catch { /* too big or private mode: it still works until the page closes */ }
  return url;
}

// ── MediaPipe, loaded the first time an effect needs it and kept for the page ──

const BASE = "/mediapipe";
let visionP: Promise<{ mod: typeof import("@mediapipe/tasks-vision"); files: Awaited<ReturnType<typeof import("@mediapipe/tasks-vision").FilesetResolver.forVisionTasks>> }> | null = null;
let segmenterP: Promise<ImageSegmenter> | null = null;
let faceP: Promise<FaceLandmarker> | null = null;

function vision() {
  return (visionP ??= (async () => {
    const mod = await import("@mediapipe/tasks-vision");
    return { mod, files: await mod.FilesetResolver.forVisionTasks(`${BASE}/wasm`) };
  })().catch((e) => { visionP = null; throw e; }));
}

/** Tries the graphics card first, then the processor. */
async function onGpuOrCpu<T>(make: (delegate: "GPU" | "CPU") => Promise<T>): Promise<T> {
  try { return await make("GPU"); } catch { return make("CPU"); }
}

function segmenter() {
  return (segmenterP ??= vision().then(({ mod, files }) => onGpuOrCpu((delegate) => mod.ImageSegmenter.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${BASE}/selfie_segmenter.tflite`, delegate },
    runningMode: "VIDEO", outputConfidenceMasks: true, outputCategoryMask: false,
  }))).catch((e) => { segmenterP = null; throw e; }));
}

function faceLandmarker() {
  return (faceP ??= vision().then(({ mod, files }) => onGpuOrCpu((delegate) => mod.FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${BASE}/face_landmarker.task`, delegate },
    runningMode: "VIDEO", numFaces: 1,
  }))).catch((e) => { faceP = null; throw e; }));
}

/** Calls `fn` about FPS times a second, also while the tab is in the background (where page timers slow to one a second). */
function ticker(fn: () => void): () => void {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${Math.round(1000 / FPS)});`], { type: "text/javascript" }));
    const w = new Worker(url);
    w.onmessage = fn;
    return () => { w.terminate(); URL.revokeObjectURL(url); };
  } catch {
    const t = setInterval(fn, 1000 / FPS);
    return () => clearInterval(t);
  }
}

export type FxTrack = {
  /** The camera picture with the effects, to send and to show. */
  track: MediaStreamTrack;
  set(fx: CallFx, image?: string | null): void;
  stop(): void;
};

/**
 * The picture of `camera` with `fx` applied, as a new track. `camera` stays the caller's to stop.
 * `onError` is told once per kind when an effect can't load (the background then covers the whole picture).
 */
export function fxTrack(camera: MediaStreamTrack, fx: CallFx, image: string | null, onError: (what: "background" | "mask") => void): FxTrack {
  const video = document.createElement("video");
  video.muted = true; video.playsInline = true;
  video.srcObject = new MediaStream([camera]);
  void video.play().catch(() => {});

  const out = document.createElement("canvas");
  const settings = camera.getSettings();
  out.width = settings.width ?? 640; out.height = settings.height ?? 480;
  const ctx = out.getContext("2d")!;
  const person = document.createElement("canvas"), pctx = person.getContext("2d")!;
  const maskCanvas = document.createElement("canvas"), mctx = maskCanvas.getContext("2d")!;
  const small = document.createElement("canvas"), sctx = small.getContext("2d")!;
  const scene = document.createElement("canvas"), scctx = scene.getContext("2d")!;
  let sceneOf = "";
  let maskPixels: ImageData | null = null, lastAlpha: Float32Array | null = null;
  let picture: HTMLImageElement | null = null, pictureSrc = "";

  let seg: ImageSegmenter | null = null, face: FaceLandmarker | null = null;
  let segAsked = false, faceAsked = false, stopped = false;
  const need = () => {
    if (fx.bg !== "none" && !segAsked) { segAsked = true; segmenter().then((s) => { seg = s; }, (e) => { console.warn("[call] background", e); if (!stopped) onError("background"); }); }
    if (fx.mask && !faceAsked) { faceAsked = true; faceLandmarker().then((f) => { face = f; }, (e) => { console.warn("[call] mask", e); if (!stopped) onError("mask"); }); }
    const photo = photoOf(fx.bg);
    const src = photo ? photoUrl(photo) : fx.bg === "image" ? image : null;
    if (src && src !== pictureSrc) { pictureSrc = src; picture = null; const img = new Image(); img.onload = () => { if (pictureSrc === src) picture = img; }; img.src = src; }
  };
  need();

  /** The model's 0 to 1 "this is the person" per pixel, as a see-through picture: person opaque, room clear. */
  const paintMask = (values: Float32Array, mw: number, mh: number) => {
    if (!maskPixels || maskPixels.width !== mw || maskPixels.height !== mh) {
      maskCanvas.width = mw; maskCanvas.height = mh;
      maskPixels = new ImageData(mw, mh); lastAlpha = null;
    }
    const px = maskPixels.data, prev = lastAlpha, cur = new Float32Array(values.length);
    for (let i = 0; i < values.length; i++) {
      // A firmer edge than the raw values, and half of the last frame mixed in so the edge doesn't flicker.
      let a = (values[i] - 0.3) / 0.4;
      a = a < 0 ? 0 : a > 1 ? 1 : a;
      if (prev) a = a * 0.6 + prev[i] * 0.4;
      cur[i] = a;
      px[i * 4 + 3] = a * 255;
    }
    lastAlpha = cur;
    mctx.putImageData(maskPixels, 0, 0);
  };

  const cover = (c: CanvasRenderingContext2D, img: CanvasImageSource, iw: number, ih: number, w: number, h: number) => {
    const k = Math.max(w / iw, h / ih);
    c.drawImage(img, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
  };

  const background = (w: number, h: number) => {
    if (fx.bg.startsWith("scene:") && isScene(fx.bg.slice(6))) {
      const key = `${fx.bg}|${w}x${h}`;
      if (sceneOf !== key) { scene.width = w; scene.height = h; drawScene(scctx, fx.bg.slice(6) as never, w, h); sceneOf = key; }
      ctx.drawImage(scene, 0, 0);
    } else if ((fx.bg === "image" || photoOf(fx.bg)) && picture) {
      cover(ctx, picture, picture.naturalWidth, picture.naturalHeight, w, h);
    } else {
      // Blur: shrink the picture, then draw it back large and soft. (A picture that hasn't loaded yet blurs too.)
      const strong = fx.bg !== "blur";
      const k = strong ? 20 : 10;
      small.width = Math.max(8, Math.round(w / k)); small.height = Math.max(8, Math.round(h / k));
      sctx.drawImage(video, 0, 0, small.width, small.height);
      ctx.save();
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      if ("filter" in ctx) ctx.filter = `blur(${Math.round((strong ? 0.05 : 0.022) * w)}px)`;
      // Drawn a little larger, so the soft edge falls outside the picture.
      ctx.drawImage(small, -w * 0.05, -h * 0.05, w * 1.1, h * 1.1);
      ctx.restore();
    }
  };

  let busy = false, restUntil = 0;
  const frame = () => {
    const now = performance.now();
    if (stopped || busy || now < restUntil || video.readyState < 2 || !video.videoWidth) return;
    busy = true;
    try {
      const w = video.videoWidth, h = video.videoHeight;
      if (out.width !== w || out.height !== h) { out.width = w; out.height = h; }
      if (fx.bg === "none") ctx.drawImage(video, 0, 0, w, h);
      else {
        let found = false;
        if (seg) {
          try {
            seg.segmentForVideo(video, now, (r) => {
              const m = r.confidenceMasks?.[0];
              if (m) { paintMask(m.getAsFloat32Array(), m.width, m.height); found = true; }
            });
          } catch (e) { console.warn("[call] segmenting failed", e); }
        }
        background(w, h);
        if (found) {
          if (person.width !== w || person.height !== h) { person.width = w; person.height = h; }
          pctx.globalCompositeOperation = "source-over";
          pctx.clearRect(0, 0, w, h);
          pctx.imageSmoothingEnabled = true;
          pctx.drawImage(maskCanvas, 0, 0, w, h);
          pctx.globalCompositeOperation = "source-in";
          pctx.drawImage(video, 0, 0, w, h);
          ctx.drawImage(person, 0, 0);
        }
      }
      if (fx.mask && face) {
        try {
          const pts = face.detectForVideo(video, now).faceLandmarks?.[0];
          if (pts) drawMask(ctx, fx.mask, pts, w, h);
        } catch (e) { console.warn("[call] face failed", e); }
      }
    } finally {
      busy = false;
      // On a slow device a frame can take longer than the time between two: leave the page at least as long again
      // to do everything else, so the camera gets fewer frames a second instead of the board freezing.
      const took = performance.now() - now;
      restUntil = performance.now() + Math.max(0, took - 1000 / FPS / 2);
    }
  };
  const stopTicker = ticker(frame);
  const track = out.captureStream(FPS).getVideoTracks()[0];

  return {
    track,
    set(next, img) { fx = next; if (img !== undefined) image = img; need(); },
    stop() {
      stopped = true;
      stopTicker();
      track.stop();
      video.pause(); video.srcObject = null;
    },
  };
}
