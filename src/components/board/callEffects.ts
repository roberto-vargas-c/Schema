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

/** The size `w` × `h` takes when its longer side may be at most `max`. Never larger than it was, never under a pixel. */
export function fitInside(w: number, h: number, max: number): { width: number; height: number } {
  const k = Math.min(1, max / w, max / h);
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

/**
 * Opens a picture file to draw it. Through an <img> first: that is what phones open their own photos with most
 * reliably (large ones, turned ones), and it keeps the way up the photo was taken.
 */
async function openPicture(file: Blob): Promise<{ img: CanvasImageSource; w: number; h: number; done: () => void }> {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error("not a picture")); img.src = src; });
    return { img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(src) };
  } catch {
    URL.revokeObjectURL(src);
    const bmp = await createImageBitmap(file);
    return { img: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close() };
  }
}

/** Keeps a picture as the person's own background, sized down for the camera. Resolves to it as a data URL. */
export async function saveBackgroundImage(file: Blob): Promise<string> {
  const { img, w, h, done } = await openPicture(file);
  let url: string;
  try {
    if (!w || !h) throw new Error("empty picture");
    const { width, height } = fitInside(w, h, 1280);
    const c = document.createElement("canvas");
    c.width = width; c.height = height;
    c.getContext("2d")!.drawImage(img, 0, 0, width, height);
    url = c.toDataURL("image/jpeg", 0.85);
  } finally { done(); }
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

/**
 * iPhone and iPad (every browser there is Safari underneath). The graphics card path of the person finder loads
 * there without an error but hands back empty or broken masks, so it starts on the processor instead.
 */
export function isAppleTouch(nav: { userAgent: string; platform?: string; maxTouchPoints?: number }): boolean {
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1);
}

/**
 * What MediaPipe draws on. Left to it everywhere else (a canvas off the page); on iPhone and iPad it gets one that
 * belongs to the page, which is the path Safari there has had the longest and is the dependable one.
 */
const workCanvas = () => (typeof navigator !== "undefined" && typeof document !== "undefined" && isAppleTouch(navigator) ? { canvas: document.createElement("canvas") } : {});

/** The person finder looks at the picture this large on its longer side (it works at 256 × 256 itself). */
export const SEG_SIDE = 256;
/** The face finder looks at the picture this large on its longer side. */
export const FACE_SIDE = 480;

/** Set once the person finder has been moved to the processor, for the rest of the page. */
let segOnCpu = false;

function segmenter() {
  return (segmenterP ??= vision().then(({ mod, files }) => {
    const make = (delegate: "GPU" | "CPU") => mod.ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${BASE}/selfie_segmenter.tflite`, delegate },
      runningMode: "VIDEO", outputConfidenceMasks: true, outputCategoryMask: false, ...workCanvas(),
    });
    if (segOnCpu || isAppleTouch(navigator)) { segOnCpu = true; return make("CPU"); }
    return make("GPU").catch(() => { segOnCpu = true; return make("CPU"); });
  }).catch((e) => { segmenterP = null; throw e; }));
}

/** The graphics card gave nothing usable: make the person finder again on the processor. */
function segmenterOnCpu(old: ImageSegmenter | null) {
  segOnCpu = true; segmenterP = null;
  try { old?.close(); } catch { /* already gone */ }
  return segmenter();
}

function faceLandmarker() {
  return (faceP ??= vision().then(({ mod, files }) => onGpuOrCpu((delegate) => mod.FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${BASE}/face_landmarker.task`, delegate },
    runningMode: "VIDEO", numFaces: 1, ...workCanvas(),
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
  video.muted = true; video.playsInline = true; video.autoplay = true;
  video.setAttribute("muted", ""); video.setAttribute("playsinline", ""); video.setAttribute("autoplay", "");
  video.srcObject = new MediaStream([camera]);

  const out = document.createElement("canvas");
  // Safari on iPhone only keeps a video's picture moving, and only sends a canvas, while they are part of the page.
  // So both sit in it, a pixel large and as good as invisible.
  const holder = document.createElement("div");
  holder.setAttribute("aria-hidden", "true");
  holder.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;opacity:0.01;pointer-events:none;z-index:-1";
  video.style.cssText = out.style.cssText = "width:1px;height:1px";
  holder.append(video, out);
  document.body.appendChild(holder);
  void video.play().catch(() => {});
  const settings = camera.getSettings();
  out.width = settings.width ?? 640; out.height = settings.height ?? 480;
  const ctx = out.getContext("2d")!;
  const person = document.createElement("canvas"), pctx = person.getContext("2d")!;
  const maskCanvas = document.createElement("canvas"), mctx = maskCanvas.getContext("2d")!;
  const small = document.createElement("canvas"), sctx = small.getContext("2d")!;
  const scene = document.createElement("canvas"), scctx = scene.getContext("2d")!;
  // The finders are not given the camera's video itself but a small drawing of the frame. Safari on iPhone can hand
  // them a camera video as an empty picture, while a drawing of it arrives like any other; it is also far less to work
  // through on the processor, where the full picture took longer than a frame lasts.
  const segIn = document.createElement("canvas"), segInCtx = segIn.getContext("2d")!;
  const faceIn = document.createElement("canvas"), faceInCtx = faceIn.getContext("2d")!;
  const shrink = (c: HTMLCanvasElement, cx: CanvasRenderingContext2D, w: number, h: number, side: number) => {
    const { width, height } = fitInside(w, h, side);
    if (c.width !== width || c.height !== height) { c.width = width; c.height = height; }
    cx.drawImage(video, 0, 0, width, height);
    return c;
  };
  let sceneOf = "";
  let maskPixels: ImageData | null = null, lastAlpha: Float32Array | null = null;
  let picture: HTMLImageElement | null = null, pictureSrc = "";

  let seg: ImageSegmenter | null = null, face: FaceLandmarker | null = null;
  let segAsked = false, faceAsked = false, stopped = false;
  const play = () => { if (!stopped && video.paused) void video.play().catch(() => {}); };
  /** Frames in a row where the person finder failed or saw nobody at all. */
  let blank = 0;
  /** Whether the person finder has found anyone since it started, and whether its not finding anyone has been said. */
  let everFound = false, toldLost = false;
  const segFailed = (e: unknown) => { console.warn("[call] background", e); if (!stopped) onError("background"); };
  const moveSegToCpu = () => {
    blank = 0;
    if (segOnCpu) {
      // Already on the processor and still nobody since the start: it isn't working here, so say it once.
      // (Someone who was found and then walked away is just not in the picture.)
      if (!everFound && !toldLost && !stopped) { toldLost = true; console.warn("[call] person finder never found anyone"); onError("background"); }
      return;
    }
    console.warn("[call] person finder gave nothing on the graphics card, moving to the processor");
    const old = seg; seg = null;
    segmenterOnCpu(old).then((s) => { seg = s; }, segFailed);
  };
  const need = () => {
    if (fx.bg !== "none" && !segAsked) { segAsked = true; segmenter().then((s) => { seg = s; }, segFailed); }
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
    let top = 0;
    for (let i = 0; i < values.length; i++) {
      if (values[i] > top) top = values[i];
      // A firmer edge than the raw values, and half of the last frame mixed in so the edge doesn't flicker.
      let a = (values[i] - 0.3) / 0.4;
      a = a < 0 ? 0 : a > 1 ? 1 : a;
      if (prev) a = a * 0.6 + prev[i] * 0.4;
      cur[i] = a;
      px[i * 4 + 3] = a * 255;
    }
    lastAlpha = cur;
    mctx.putImageData(maskPixels, 0, 0);
    // Nobody anywhere in the picture, or not a number at all: what a broken graphics card path looks like.
    return top > 0.05;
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
    if (stopped || busy || now < restUntil) return;
    // Safari pauses the video when the page was away (another app, the lock screen): start it again.
    if (video.paused) play();
    if (video.readyState < 2 || !video.videoWidth) return;
    busy = true;
    try {
      const w = video.videoWidth, h = video.videoHeight;
      if (out.width !== w || out.height !== h) { out.width = w; out.height = h; }
      if (fx.bg === "none") ctx.drawImage(video, 0, 0, w, h);
      else {
        let found = false;
        if (seg) {
          try {
            seg.segmentForVideo(shrink(segIn, segInCtx, w, h, SEG_SIDE), now, (r) => {
              const m = r.confidenceMasks?.[0];
              if (m) { const any = paintMask(m.getAsFloat32Array(), m.width, m.height); found = true; if (any) everFound = true; blank = any ? 0 : blank + 1; }
              else blank++;
            });
          } catch (e) { blank++; if (blank === 1) console.warn("[call] segmenting failed", e); }
          // About two seconds of nothing: the processor is slower but gets it right everywhere.
          if (blank >= FPS * 2) moveSegToCpu();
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
          const pts = face.detectForVideo(shrink(faceIn, faceInCtx, w, h, FACE_SIDE), now).faceLandmarks?.[0];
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
      holder.remove();
    },
  };
}
