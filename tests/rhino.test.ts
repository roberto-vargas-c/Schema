// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { isChallenge, isLoopbackCallback, isVerifier } from "../src/lib/appRedirect";
import {
  boardMaterials, findRhino, materialsChange, modelItem, modelPatch, readLayersField, readMaterialsField, readRenderField, readViewField,
  rhinoKey, viewItems, viewPatch,
} from "../src/lib/board/rhino";
import { makeElement, type BoardElement, type ConnectorElement, type GenElement, type ImageElement, type ModelElement } from "../src/lib/board/types";

test("a desktop app is only sent back to this computer, at its own path", () => {
  assert.ok(isLoopbackCallback("http://127.0.0.1:51234/schema/callback", "/schema/callback"));
  for (const bad of [
    "https://127.0.0.1:51234/schema/callback", "http://localhost:51234/schema/callback", "http://127.0.0.1/schema/callback",
    "http://127.0.0.1.evil.example:51234/schema/callback", "http://evil.example/schema/callback", "http://127.0.0.1:51234/other",
    "http://user@127.0.0.1:51234/schema/callback", "http://127.0.0.1:51234/schema/callback?x=1", "nonsense", "",
  ]) assert.equal(isLoopbackCallback(bad, "/schema/callback"), false, bad);
});

test("a PKCE challenge is the hash of a verifier, both of the expected shape", () => {
  const verifier = "a".repeat(43);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  assert.ok(isVerifier(verifier) && isChallenge(challenge));
  assert.equal(isVerifier("short"), false);
  assert.equal(isChallenge("plain"), false);
  assert.equal(isChallenge(undefined), false);
});

test("keys are the plug-in's own shape or nothing", () => {
  assert.equal(rhinoKey("3f2a-9c:model:Tower A"), "3f2a-9c:model:Tower A");
  assert.equal(rhinoKey(""), null);
  assert.equal(rhinoKey("a<b>"), null);
  assert.equal(rhinoKey(12), null);
  assert.equal(rhinoKey("x".repeat(161)), null);
});

const model = { src: "/api/assets/a1", name: "Tower.3dm", size: 1234, key: "d1:model:Tower", doc: "Tower.3dm" };

test("a model comes as the board's own model item, shaped like its picture", () => {
  const el = modelItem({ ...model, poster: { src: "/api/assets/p1", width: 1600, height: 900 }, layers: ["Walls", "Roof"], view: { position: [1, 2, 3], target: [0, 0, 0], up: "z" } });
  assert.equal(el.type, "model");
  assert.equal(el.format, "3dm");
  assert.equal(el.width, 480);
  assert.equal(el.height, 270);
  assert.equal(el.poster, "/api/assets/p1");
  assert.deepEqual(el.layers, ["Walls", "Roof"]);
  assert.deepEqual(el.meta?.rhino, { key: "d1:model:Tower", kind: "model", doc: "Tower.3dm" });
  assert.equal(modelItem({ ...model, key: null }).meta, undefined);
  assert.equal(modelItem(model).height, 392);
});

test("sending a model again changes the one on the board and keeps its place", () => {
  const cur = { ...modelItem({ ...model, poster: { src: "/api/assets/p1", width: 1600, height: 900 } }), x: 700, y: 40, width: 800, text: "north wing", meta: { rhino: { key: model.key, kind: "model" as const }, shot: true } };
  assert.equal(findRhino([makeElement("rect", 0, 0), cur], model.key, "model"), cur);
  assert.equal(findRhino([cur], model.key, "view"), undefined);
  const patch = modelPatch(cur, { ...model, src: "/api/assets/a2", size: 99, poster: { src: "/api/assets/p2", width: 1000, height: 1000 } }) as Partial<ModelElement>;
  assert.equal(patch.src, "/api/assets/a2");
  assert.equal(patch.size, 99);
  assert.equal(patch.poster, "/api/assets/p2");
  assert.equal(patch.height, 800);
  assert.ok(!("x" in patch) && !("width" in patch) && !("text" in patch));
  assert.equal(patch.meta?.shot, true);
  // no new picture: the old one would show the old model
  const bare = modelPatch(cur, { ...model, src: "/api/assets/a3" }) as Partial<ModelElement>;
  assert.ok("poster" in bare && bare.poster === undefined);
  assert.ok(!("height" in bare));
});

test("views and layers sent with a model are read with care", () => {
  assert.deepEqual(readViewField(JSON.stringify({ position: [1, 2, 3], target: [4, 5, 6], up: "z", parallel: 12, extra: 1 })), { position: [1, 2, 3], target: [4, 5, 6], up: "z", parallel: 12 });
  assert.equal(readViewField("{"), null);
  assert.equal(readViewField(JSON.stringify({ position: [1, 2], target: [0, 0, 0] })), null);
  assert.equal(readViewField(null), null);
  assert.deepEqual(readLayersField(JSON.stringify(["Walls", 3, "", "Roof"])), ["Walls", "Roof"]);
  assert.deepEqual(readLayersField("nope"), []);
});

const view = { src: "/api/assets/v1", width: 1920, height: 1080, name: "Perspective", key: "d1:view:Perspective", doc: "Tower.3dm" };

test("a viewport picture comes alone, or with an AI image node already joined to it", () => {
  const [pic, ...rest] = viewItems(view) as [ImageElement, ...BoardElement[]];
  assert.equal(rest.length, 0);
  assert.equal(pic.type, "image");
  assert.equal(pic.height, 600);
  assert.equal(pic.width, 1067);
  assert.equal(pic.plan?.name, "Perspective");
  assert.equal(pic.meta?.rhino?.kind, "view");

  const render = readRenderField("  brick and  timber ", "photo-dusk");
  assert.deepEqual(render, { prompt: "brick and timber", style: "photo-dusk" });
  const [p, node, link] = viewItems(view, render) as [ImageElement, GenElement, ConnectorElement];
  assert.equal(node.type, "gen");
  assert.equal(node.text, "brick and timber");
  assert.equal(node.style, "photo-dusk");
  assert.ok(node.x > p.x + p.width);
  assert.equal(link.from.id, p.id);
  assert.equal(link.to.id, node.id);
  assert.equal(link.meta?.feeds, "image");
  assert.equal(readRenderField("", "not-a-style"), null);
  assert.deepEqual(readRenderField("", "interior"), { prompt: "", style: "interior" });
});

test("a render made in Rhino says so on the board", () => {
  const [pic] = viewItems({ ...view, key: null, made: { prompt: "dusk", style: "photo-dusk" } });
  assert.deepEqual(pic.meta?.render, { kind: "render", prompt: "dusk", style: "photo-dusk" });
  assert.equal(pic.meta?.rhino, undefined);
});

test("sending a view again replaces the picture where it is", () => {
  const [cur] = viewItems(view);
  const placed = { ...cur, x: 300, width: 1000, height: 563 };
  const patch = viewPatch(placed, { ...view, src: "/api/assets/v2", width: 1000, height: 1000 }) as Partial<ImageElement>;
  assert.equal(patch.src, "/api/assets/v2");
  assert.equal(patch.height, 1000);
  assert.ok(!("width" in patch) && !("x" in patch));
});

test("materials from Rhino are read with care", () => {
  const mats = readMaterialsField(JSON.stringify([
    { key: "m:1", name: " Oak  floor ", color: "#A1774D", finish: "Oiled", cost: 80 },
    { key: "m:1", name: "Twice", color: "#000000" },
    { key: "m:2", name: "", color: "#000000" },
    { key: "m:3", name: "No color", color: "brown" },
    { key: "<bad>", name: "Bad key", color: "#000000" },
    "nonsense",
    { key: "m:4", name: "Concrete", color: "#9ca3af", cost: -1 },
  ]));
  assert.deepEqual(mats, [
    { key: "m:1", name: "Oak floor", color: "#a1774d", finish: "Oiled", cost: 80 },
    { key: "m:4", name: "Concrete", color: "#9ca3af" },
  ]);
  assert.deepEqual(readMaterialsField("[" ), []);
  assert.equal(readMaterialsField(JSON.stringify(Array.from({ length: 80 }, (_, i) => ({ key: `k${i}`, name: `M${i}`, color: "#ffffff" })))).length, 60);
});

test("new materials come as swatches in a frame, with the next free codes", () => {
  const onBoard = [makeElement("rect", 0, 0, { meta: { material: { code: "M01", name: "Brick", color: "#aa5533" } } })];
  const mats = readMaterialsField(JSON.stringify([{ key: "d1:mat:a", name: "Oak", color: "#a1774d", finish: "Oiled" }, { key: "d1:mat:b", name: "Glass", color: "#ccddee" }]));
  const r = materialsChange(onBoard, mats, new Map([["d1:mat:a", "/api/assets/t1"]]), "Materials · Tower", "Tower.3dm");
  assert.equal(r.added, 2);
  assert.equal(r.update.length, 0);
  const [frame, ...els] = r.add;
  assert.equal(frame.type, "frame");
  assert.equal(frame.text, "Materials · Tower");
  const swatches = els.filter((e) => e.meta?.material);
  assert.deepEqual(swatches.map((e) => e.meta!.material!.code), ["M02", "M03"]);
  assert.equal(swatches[0].type, "image");
  assert.equal((swatches[0] as ImageElement).src, "/api/assets/t1");
  assert.equal(swatches[1].type, "rect");
  assert.equal(swatches[1].fill, "#ccddee");
  assert.deepEqual(swatches[0].meta!.rhino, { key: "d1:mat:a", kind: "material", doc: "Tower.3dm" });
  // everything sits inside the frame
  for (const e of els) assert.ok(e.x >= 0 && e.y >= 0 && e.x + e.width <= frame.width && e.y + e.height <= frame.height, `${e.type} at ${e.x},${e.y}`);
  // captions say the code and name
  assert.ok(els.some((e) => e.type === "text" && e.text === "M02 · Oak\nOiled"));
});

test("materials sent before are brought up to date where they are, keeping what people added", () => {
  const mats = readMaterialsField(JSON.stringify([{ key: "d1:mat:a", name: "Oak", color: "#a1774d" }]));
  const first = materialsChange([], mats, new Map(), "Materials", "");
  const placed = first.add.map((e) => (e.meta?.material ? { ...e, meta: { ...e.meta, material: { ...e.meta.material, supplier: "Holz AG", cost: 120 } } } : e));
  const again = materialsChange(placed, readMaterialsField(JSON.stringify([{ key: "d1:mat:a", name: "Smoked oak", color: "#5b4636" }])), new Map(), "Materials", "");
  assert.equal(again.added, 0);
  assert.equal(again.add.length, 0);
  const swatch = placed.find((e) => e.meta?.material)!;
  const sw = again.update.find((u) => u.id === swatch.id)!;
  assert.equal(sw.patch.fill, "#5b4636");
  assert.deepEqual(sw.patch.meta?.material, { code: "M01", name: "Smoked oak", color: "#5b4636", supplier: "Holz AG", cost: 120 });
  const caption = again.update.find((u) => u.id !== swatch.id)!;
  assert.equal(caption.patch.text, "M01 · Smoked oak\nHolz AG\n120 /m²");
});

test("the materials on a board are listed for Rhino with their pictures", () => {
  const pic = Object.assign(makeElement("image", 0, 0, { meta: { material: { code: "M02", name: "Oak", color: "#a1774d", finish: "Oiled" }, rhino: { key: "d1:mat:a", kind: "material" } } }), { src: "/api/assets/t1" });
  const bundled = Object.assign(makeElement("image", 0, 0, { meta: { material: { code: "M01", name: "Cork", color: "#a1774d", texture: "cork" } } }), { src: "/textures/cork.webp" });
  const plain = makeElement("rect", 0, 0, { meta: { material: { code: "M10", name: "Paint", color: "nope" } } });
  const tag = makeElement("rect", 0, 0, { meta: { materialTag: "M02" } });
  const twin = makeElement("rect", 0, 0, { meta: { material: { code: "M02", name: "Oak copy", color: "#000000" } } });
  const list = boardMaterials([pic, bundled, plain, tag, twin], (s) => `https://schema.example${s}`);
  assert.deepEqual(list.map((m) => m.code), ["M01", "M02", "M10"]);
  assert.equal(list[0].picture, "https://schema.example/textures/cork.webp");
  assert.equal(list[1].picture, "https://schema.example/api/assets/t1");
  assert.equal(list[1].rhinoKey, "d1:mat:a");
  assert.equal(list[1].finish, "Oiled");
  assert.equal(list[2].picture, undefined);
  assert.equal(list[2].color, "#cccccc");
});

test("the installers the profile page offers are there, in the plug-in's version", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { RHINO_DOWNLOADS, RHINO_PLUGIN_VERSION } = await import("../src/lib/rhinoPlugin");
  const csproj = fs.readFileSync(path.join(__dirname, "../rhino/SchemaRhino/SchemaRhino.csproj"), "utf8");
  assert.equal(/<Version>(.*?)<\/Version>/.exec(csproj)?.[1], RHINO_PLUGIN_VERSION);
  assert.deepEqual(RHINO_DOWNLOADS.map((d) => d.rhino), [8, 9]);
  for (const d of RHINO_DOWNLOADS) {
    const bytes = fs.readFileSync(path.join(__dirname, "../public", d.href));
    // a .yak is a zip
    assert.equal(bytes.subarray(0, 2).toString(), "PK", d.file);
    assert.ok(bytes.length > 10_000, d.file);
  }
});
