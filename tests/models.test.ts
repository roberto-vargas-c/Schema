// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { MODEL_ACCEPT, MODEL_FORMATS, MODEL_MAX_BYTES, MODEL_TYPES, SUPER_ADMIN_MODEL_MAX_BYTES, gltfIsSelfContained, modelCaption, modelFormatOf, readModelView, unreadableModel } from "../src/lib/board/models";
import { MESSAGES } from "../src/lib/i18n/messages";
import { BUCKET_MAX_BYTES, UPLOAD_MAX_BYTES, uploadLimit } from "../src/lib/media";

test("model files are recognised by their name, whatever its case", () => {
  assert.equal(modelFormatOf("Tower study.3dm"), "3dm");
  assert.equal(modelFormatOf("SITE.GLB"), "glb");
  assert.equal(modelFormatOf("building.v2.ifc"), "ifc");
  for (const ext of ["obj", "stl", "fbx", "3ds", "gltf", "dae", "ply", "3mf"]) assert.equal(modelFormatOf(`a.${ext}`), ext);
  assert.equal(modelFormatOf("plan.pdf"), null);
  assert.equal(modelFormatOf("house.skp"), null);
  assert.equal(modelFormatOf("3dm"), null);
});

test("the file picker offers every format the board reads", () => {
  assert.deepEqual(MODEL_ACCEPT.split(",").sort(), Object.keys(MODEL_FORMATS).map((e) => `.${e}`).sort());
});

test("every model type is one the upload route keeps as sent", () => {
  for (const t of MODEL_TYPES) assert.match(t, /^[a-z]+\/[a-z0-9.+-]+$/);
});

test("formats no browser reads say what to export instead, in every language", () => {
  for (const name of ["house.skp", "tower.rvt", "plan.dwg", "scene.blend", "part.step", "a.usdz"]) {
    const why = unreadableModel(name);
    assert.ok(why, name);
    assert.ok(why! in MESSAGES, `no translation for: ${why}`);
  }
  assert.equal(unreadableModel("photo.jpg"), null);
  assert.equal(unreadableModel("model.glb"), null);
});

test("models may be larger than other files only where there is object storage", () => {
  const type = MODEL_FORMATS["3dm"].mime;
  assert.equal(uploadLimit(type, true), MODEL_MAX_BYTES);
  assert.equal(uploadLimit(type, false), UPLOAD_MAX_BYTES);
  assert.equal(uploadLimit("video/mp4", true), UPLOAD_MAX_BYTES);
  assert.equal(uploadLimit("application/octet-stream", true), UPLOAD_MAX_BYTES);
});

test("a super admin's models may be up to 100 MB, and nothing else of theirs is larger", () => {
  const type = MODEL_FORMATS.ifc.mime;
  assert.equal(SUPER_ADMIN_MODEL_MAX_BYTES, 100 * 1024 * 1024);
  assert.equal(uploadLimit(type, true, false, true), SUPER_ADMIN_MODEL_MAX_BYTES);
  assert.equal(uploadLimit(type, true, false, false), MODEL_MAX_BYTES);
  assert.equal(uploadLimit(type, false, false, true), UPLOAD_MAX_BYTES);
  assert.equal(uploadLimit("video/mp4", true, false, true), UPLOAD_MAX_BYTES);
  assert.equal(uploadLimit("image/png", true, true, true), BUCKET_MAX_BYTES);
});

test("a .gltf that points at other files is told apart from one that holds everything", () => {
  assert.equal(gltfIsSelfContained({ buffers: [{ uri: "data:application/octet-stream;base64,AAAA" }] }), true);
  assert.equal(gltfIsSelfContained({ buffers: [{ uri: "scene.bin" }] }), false);
  assert.equal(gltfIsSelfContained({ buffers: [{ uri: "data:;base64,AA" }], images: [{ uri: "wood.jpg" }] }), false);
  assert.equal(gltfIsSelfContained({ buffers: [{}], images: [{ bufferView: 0 }] }), true);
  assert.equal(gltfIsSelfContained(null), false);
});

test("a saved view is only used when it is well formed", () => {
  assert.deepEqual(readModelView({ position: [1, 2, 3], target: [0, 0, 0], hidden: ["l1", 4], up: "z" }), { position: [1, 2, 3], target: [0, 0, 0], hidden: ["l1"], up: "z" });
  assert.deepEqual(readModelView({ position: [1, 2, 3], target: [0, 0, 0], up: "x" }), { position: [1, 2, 3], target: [0, 0, 0] });
  assert.deepEqual(readModelView({ position: [1, 2, 3], target: [0, 0, 0], parallel: 12.5, shading: "ghosted" }), { position: [1, 2, 3], target: [0, 0, 0], parallel: 12.5, shading: "ghosted" });
  assert.deepEqual(readModelView({ position: [1, 2, 3], target: [0, 0, 0], parallel: -1, shading: "sparkly" }), { position: [1, 2, 3], target: [0, 0, 0] });
  assert.equal(readModelView({ position: [1, 2], target: [0, 0, 0] }), null);
  assert.equal(readModelView({ position: [1, 2, NaN], target: [0, 0, 0] }), null);
  assert.equal(readModelView("view"), null);
});

test("captions name the format and the size", () => {
  assert.equal(modelCaption("3dm", 12.4 * 1024 * 1024), "Rhino 3DM · 12.4 MB");
  assert.equal(modelCaption("glb", 2048), "GLB · 2 KB");
  assert.equal(modelCaption("ifc", undefined), "IFC");
});
