// Copies into /public what the browser loads as files: the pdf.js worker (PDF plan import) and MediaPipe's
// WebAssembly runtime (backgrounds and masks in video calls, and cutting objects out of pictures; its models are in
// public/mediapipe already), with the library itself for the cut-out worker (public/mediapipe/cutout-worker.js).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const src = path.join(path.dirname(require.resolve("pdfjs-dist/package.json")), "build", "pdf.worker.min.mjs");
mkdirSync("public", { recursive: true });
copyFileSync(src, path.join("public", "pdf.worker.min.mjs"));

const vision = path.join(path.dirname(require.resolve("@mediapipe/tasks-vision")), "wasm");
mkdirSync(path.join("public", "mediapipe", "wasm"), { recursive: true });
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) copyFileSync(path.join(vision, f), path.join("public", "mediapipe", "wasm", f));
// The cut-out worker is a classic worker, so it loads the library as a script (named .js so it is served as one).
copyFileSync(path.join(vision, "..", "vision_bundle.cjs"), path.join("public", "mediapipe", "vision_bundle.js"));
