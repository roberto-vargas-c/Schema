// Cuts objects out of pictures off the main thread (the Color swatches plug-in), with MediaPipe's interactive segmenter:
// it is given a crop of a picture, a loop drawn around an object and a point on it, and answers how sure it is, for every
// pixel, that the pixel belongs to the object. It runs here, in a worker, because one object takes seconds of processor
// time and the board must keep moving meanwhile. A classic worker: MediaPipe's loader needs importScripts.
//
// The model (interactive_segmentation.task, 29 MB, Apache 2.0, from
// storage.googleapis.com/mediapipe-models/interactive_segmenter_v2/magic_touch/int8/1/) is kept next to this file in two
// parts, .0 and .1 (split -b 16M), because Cloudflare serves no static file over 25 MB; they are joined here.
// vision_bundle.js (the package's vision_bundle.cjs) and wasm/ are copied from @mediapipe/tasks-vision on install (scripts/copy-pdf-worker.mjs).
self.exports = {};
self.module = { exports: self.exports };
importScripts("/mediapipe/vision_bundle.js");
const vision = self.module.exports;

const POSITIVE = 1, LASSO = 3; // vision.BrushMode
let segmenterP = null;
function segmenter() {
  return (segmenterP ??= (async () => {
    const [files, ...parts] = await Promise.all([
      vision.FilesetResolver.forVisionTasks("/mediapipe/wasm"),
      ...[0, 1].map(async (i) => {
        const res = await fetch(`/mediapipe/interactive_segmentation.task.${i}`);
        if (!res.ok) throw new Error(`model part ${i}: ${res.status}`);
        return new Uint8Array(await res.arrayBuffer());
      }),
    ]);
    const model = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { model.set(p, at); at += p.length; }
    return vision.InteractiveSegmenter.createFromModelBuffer(files, model);
  })().catch((e) => { segmenterP = null; throw e; }));
}

// One at a time, in the order asked: { id, bitmap, loop: [{x, y}], point: {x, y} } → { id, mask, width, height } or { id, error }.
let queue = Promise.resolve();
self.onmessage = (ev) => {
  const { id, bitmap, loop, point } = ev.data;
  queue = queue.then(async () => {
    try {
      const seg = await segmenter();
      seg.setImage(bitmap);
      const m = seg.segment([
        { brushMode: LASSO, point: loop, isCompleted: true },
        { brushMode: POSITIVE, point: [point], isCompleted: true },
      ]);
      const mask = m.getAsFloat32Array().slice();
      const width = m.width, height = m.height;
      m.close?.();
      self.postMessage({ id, mask, width, height }, [mask.buffer]);
    } catch (e) {
      self.postMessage({ id, error: String(e && e.message ? e.message : e) });
    } finally {
      bitmap.close?.();
    }
  });
};
