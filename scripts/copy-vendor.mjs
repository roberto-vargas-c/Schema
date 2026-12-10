// Copies what the 3D model viewer loads at run time into /public/vendor, so the browser gets it from this site and not a CDN:
// the Rhino reader (rhino3dm, for .3dm), the IFC reader's WebAssembly (web-ifc) and the Draco decoder (compressed glTF).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
// Not every package lets its package.json be resolved, so the folders are found from node_modules itself.
const pkg = (name) => path.join(path.dirname(require.resolve("pdfjs-dist/package.json")), "..", name);
const copy = (from, dir, files) => {
  const to = path.join("public", "vendor", dir);
  mkdirSync(to, { recursive: true });
  for (const f of files) copyFileSync(path.join(from, f), path.join(to, f));
};

copy(pkg("rhino3dm"), "rhino3dm", ["rhino3dm.js", "rhino3dm.wasm"]);
copy(pkg("web-ifc"), "web-ifc", ["web-ifc.wasm"]);
copy(path.join(pkg("three"), "examples", "jsm", "libs", "draco", "gltf"), "draco", ["draco_decoder.js", "draco_decoder.wasm", "draco_wasm_wrapper.js"]);
