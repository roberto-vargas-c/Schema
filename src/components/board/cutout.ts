"use client";

import { cropAround, hintsFor, maskUsable, shapeMask, type FoundObject } from "@/lib/board/extract";

/**
 * Cutting objects out of pictures, in this browser: no picture is sent anywhere for it and it costs nothing. The model
 * (MediaPipe's interactive segmenter) runs in workers, public/mediapipe/cutout-worker.js, a few at a time (see cutLanes); the
 * model is downloaded (29 MB, once; the browser keeps it) the first time something is cut out.
 */

/** Longest side, in pixels, of what the model looks at; it works at a fixed size inside, so more only costs memory. */
const MODEL_SIDE = 1024;
/** Longest side of a cutout as it goes on the board. */
const CUTOUT_SIDE = 1600;

type Answer = { id: number; mask?: Float32Array; width?: number; height?: number; error?: string };
type Job = { bitmap: ImageBitmap; hints: ReturnType<typeof hintsFor>; done: (a: Answer) => void };
/** A worker of the pool and the job it is on; each holds its own copy of the model and cuts one object at a time. */
type Lane = { worker: Worker; job: Job | null };

/**
 * How many objects are cut out at the same time: one object takes a processor core for some seconds whatever its size, so
 * several workers are what makes a picture full of objects quick. One core is left for the board, and devices short on memory
 * (each worker holds the model) get two at most.
 */
export function cutLanes() {
  if (typeof navigator === "undefined") return 1;
  const cores = navigator.hardwareConcurrency || 2;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return Math.max(1, Math.min(memory <= 4 ? 2 : 4, cores - 1));
}

const lanes: Lane[] = [];
const queue: Job[] = [];
/** True once the model is downloaded and kept by the browser, so every worker can load it without downloading it again. */
let warm = false;
let warming = false;
/** Downloads the model's parts here, once, before any worker starts: started together they would each download all of it. */
function warmUp() {
  if (warm || warming) return;
  warming = true;
  Promise.all([0, 1].map((i) => fetch(`/mediapipe/interactive_segmentation.task.${i}`).then((r) => r.arrayBuffer())))
    .catch(() => { /* the workers say what is wrong when they ask for it themselves */ })
    .finally(() => { warm = true; warming = false; pump(); });
}
let nextId = 1;

function drop(lane: Lane, error: string) {
  const i = lanes.indexOf(lane);
  if (i >= 0) lanes.splice(i, 1);
  lane.worker.terminate();
  lane.job?.done({ id: 0, error });
  lane.job = null;
  pump();
}

function newLane(): Lane {
  const lane: Lane = { worker: new Worker("/mediapipe/cutout-worker.js"), job: null };
  lane.worker.onmessage = (ev: MessageEvent<Answer>) => {
    const job = lane.job;
    lane.job = null;
    job?.done(ev.data);
    pump();
  };
  // the worker could not start or died: its job hears, and the next cutout starts a new one
  lane.worker.onerror = () => drop(lane, "worker");
  lanes.push(lane);
  return lane;
}

/** Hands waiting jobs to idle workers, starting workers up to cutLanes() once the model is downloaded. */
function pump() {
  if (!warm) return warmUp();
  while (queue.length) {
    const lane = lanes.find((l) => !l.job) ?? (lanes.length < cutLanes() ? newLane() : null);
    if (!lane) return;
    const job = queue.shift()!;
    lane.job = job;
    lane.worker.postMessage({ id: nextId++, bitmap: job.bitmap, ...job.hints }, [job.bitmap]);
  }
}

function ask(bitmap: ImageBitmap, hints: ReturnType<typeof hintsFor>): Promise<Answer> {
  return new Promise((done) => { queue.push({ bitmap, hints, done }); pump(); });
}

export type Cutout = {
  /** A see-through PNG of the object, trimmed to it; the plain crop of its box (a JPEG) when it could not be cut out. */
  blob: Blob;
  /** Its size in pixels of the picture it came from, so it can go on the board at the picture's scale. */
  width: number; height: number;
  /** False when the model found nothing usable and this is the uncut crop. */
  clean: boolean;
};

const canvasOf = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const blobOf = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("no picture"))), type, q));

/** The object's box cropped from the picture as it is, for when it can't be cut out. */
async function plainCrop(picture: HTMLCanvasElement, o: FoundObject): Promise<Cutout> {
  const W = picture.width, H = picture.height;
  const r = cropAround(o.box, W, H, 0);
  const k = Math.min(1, CUTOUT_SIDE / Math.max(r.width, r.height));
  const c = canvasOf(r.width * k, r.height * k);
  c.getContext("2d")!.drawImage(picture, r.x, r.y, r.width, r.height, 0, 0, c.width, c.height);
  return { blob: await blobOf(c, "image/jpeg", 0.9), width: r.width, height: r.height, clean: false };
}

/**
 * Cuts an object out of a picture (a canvas holding it at full size). The model sees the object's box with a margin, a loop
 * around the box and the point on the object; its mask is cleaned up (shapeMask) and laid over the crop at the picture's own
 * resolution. Falls back to the plain crop when the model fails or finds nothing.
 */
export async function cutOut(picture: HTMLCanvasElement, o: FoundObject): Promise<Cutout> {
  const W = picture.width, H = picture.height;
  const crop = cropAround(o.box, W, H);
  try {
    const k = Math.min(1, MODEL_SIDE / Math.max(crop.width, crop.height));
    const bitmap = await createImageBitmap(picture, crop.x, crop.y, crop.width, crop.height,
      { resizeWidth: Math.max(1, Math.round(crop.width * k)), resizeHeight: Math.max(1, Math.round(crop.height * k)), resizeQuality: "high" });
    const a = await ask(bitmap, hintsFor(o, crop, W, H));
    if (!a.mask || !a.width || !a.height) throw new Error(a.error ?? "no mask");
    const shaped = shapeMask(a.mask, a.width, a.height);
    if (!maskUsable(shaped) || !shaped.box) return plainCrop(picture, o);
    // The mask as a picture whose only content is its alpha, then the crop kept where the mask is solid.
    const m = canvasOf(a.width, a.height);
    const mg = m.getContext("2d")!;
    const md = mg.createImageData(a.width, a.height);
    for (let i = 0; i < shaped.alpha.length; i++) md.data[i * 4 + 3] = shaped.alpha[i];
    mg.putImageData(md, 0, 0);
    // trimmed to what is left of the object, in the picture's pixels
    const sx = crop.width / a.width, sy = crop.height / a.height;
    const b = shaped.box;
    const tw = b.width * sx, th = b.height * sy;
    const out = Math.min(1, CUTOUT_SIDE / Math.max(tw, th));
    const c = canvasOf(tw * out, th * out);
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(picture, crop.x + b.x * sx, crop.y + b.y * sy, tw, th, 0, 0, c.width, c.height);
    g.globalCompositeOperation = "destination-in";
    g.drawImage(m, b.x, b.y, b.width, b.height, 0, 0, c.width, c.height);
    return { blob: await blobOf(c, "image/png"), width: tw, height: th, clean: true };
  } catch (e) {
    console.warn("[cutout]", e);
    return plainCrop(picture, o);
  }
}
