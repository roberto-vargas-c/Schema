// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  averageHex, bestTile, centerSquare, cleanFound, cropAround, cutoutColumns, cutoutItems, flowGroups, hintsFor, mapLimited, maskUsable, materialSwatch, nextMaterialCode, shapeMask, sourcePicture, stockPictures, stockSearches,
} from "../src/lib/board/extract";
import { makeElement, type BoardElement, type EmbedElement, type ImageElement } from "../src/lib/board/types";

/** A w × h picture as RGBA bytes, each pixel from `at(x, y)`. */
function picture(w: number, h: number, at: (x: number, y: number) => [number, number, number]) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([...at(x, y), 255], (y * w + x) * 4);
  return px;
}

test("the model's answer is made safe to use", () => {
  const f = cleanFound({
    materials: [
      { name: "  Oak   flooring ", finish: "Oiled", box: [100, 600, 500, 900] },
      { name: "Oak flooring", finish: "oiled", box: [0, 0, 500, 500] }, // the same material again
      { name: "Concrete", finish: "", box: [900, 0, 1200, 400] }, // runs off the picture
      { name: "Brass", finish: "", box: [10, 10, 15, 400] }, // too thin to crop
      { name: "", finish: "x", box: [0, 0, 500, 500] },
      { name: "No box", finish: "" },
    ],
    objects: [
      { name: "Sofa", box: [500, 500, 0, 0], point: [100, 100] }, // corners the other way round
      { name: "Lamp", box: [600, 100, 700, 300], point: [10, 10] }, // point off the lamp
      { name: "Vase", box: [0, 0, 5, 5], point: [2, 2] },
      "nonsense",
    ],
  });
  assert.deepEqual(f.materials.map((m) => m.name), ["Oak flooring", "Concrete"]);
  const near = (a: object, b: object) => assert.deepEqual(Object.values(a).map((v) => Math.round(v * 1e6) / 1e6), Object.values(b));
  near(f.materials[0].box, { x: 0.1, y: 0.6, width: 0.4, height: 0.3 });
  assert.ok(Math.abs(f.materials[1].box.x + f.materials[1].box.width - 1) < 1e-9);
  assert.deepEqual(f.objects.map((o) => o.name), ["Sofa", "Lamp"]);
  assert.deepEqual(f.objects[0].box, { x: 0, y: 0, width: 0.5, height: 0.5 });
  assert.deepEqual(f.objects[0].point, { x: 0.1, y: 0.1 });
  near(f.objects[1].point, { x: 0.65, y: 0.2 });
  // a library match is kept only when the library has it; a missing search phrase is made from the name
  const lib = cleanFound({ materials: [
    { name: "Oak", finish: "", box: [0, 0, 500, 500], library: "oak", search: "light oak wood floor texture" },
    { name: "Unobtainium", finish: "", box: [0, 0, 500, 500], library: "made-up", search: "" },
  ], objects: [{ name: "Sofa", box: [0, 0, 500, 500], point: [250, 250] }] }, new Set(["oak"]));
  assert.deepEqual(lib.materials.map((m) => [m.library, m.search]), [["oak", "light oak wood floor texture"], [undefined, "Unobtainium texture"]]);
  assert.equal(lib.objects[0].search, "Sofa isolated on white");
  assert.deepEqual(cleanFound(null), { materials: [], objects: [] });
  assert.deepEqual(cleanFound({ materials: "x", objects: 3 }), { materials: [], objects: [] });
});

test("no more materials or objects than the panel shows", () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ name: `Thing ${i}`, finish: "", box: [0, 0, 500, 500], point: [250, 250] }));
  const f = cleanFound({ materials: many, objects: many });
  assert.equal(f.materials.length, 8);
  assert.equal(f.objects.length, 12);
});

test("a material's tile avoids the next surface", () => {
  // a striped "wood" floor on the left 60%, a flat grey wall on the right, a black skirting line between them
  const W = 200, H = 100;
  const px = picture(W, H, (x, y) => (x < 118 ? (y % 6 < 3 ? [150, 100, 60] : [140, 92, 54]) : x < 122 ? [10, 10, 10] : [200, 200, 205]));
  // the model's box for the wood runs over onto the wall
  const t = bestTile(px, W, H, { x: 0.2, y: 0.1, width: 0.6, height: 0.8 });
  assert.ok(t.x >= 40 && t.x + t.side <= 118, `tile ${JSON.stringify(t)} stays on the wood`);
  assert.ok(t.side >= 48, "and is not needlessly small");
  // a box that is all one material keeps its full square, in the middle
  const whole = bestTile(px, W, H, { x: 0.05, y: 0.1, width: 0.5, height: 0.8 });
  assert.equal(whole.side, 80);
  assert.equal(whole.y, 10);
  // a box at the picture's edge stays inside it
  const edge = bestTile(px, W, H, { x: 0.9, y: 0.9, width: 0.2, height: 0.2 });
  assert.ok(edge.x + edge.side <= W && edge.y + edge.side <= H);
});

test("a stock texture is used by its middle", () => {
  assert.deepEqual(centerSquare(1200, 800), { x: 200, y: 0, side: 800 });
  assert.deepEqual(centerSquare(600, 900), { x: 0, y: 150, side: 600 });
});

test("a tile's average color", () => {
  assert.equal(averageHex(picture(4, 4, (x) => (x < 2 ? [100, 100, 100] : [200, 200, 200]))), "#969696");
  assert.equal(averageHex(new Uint8ClampedArray(16)), "#94a3b8"); // nothing to see
});

test("the crop and hints for a cutout", () => {
  const o = { name: "Lamp", box: { x: 0.5, y: 0.5, width: 0.2, height: 0.4 }, point: { x: 0.6, y: 0.6 }, search: "" };
  const crop = cropAround(o.box, 1000, 500);
  assert.deepEqual(crop, { x: 470, y: 220, width: 260, height: 260 });
  // an object against the picture's edge gets no margin there
  assert.deepEqual(cropAround({ x: 0, y: 0.8, width: 0.5, height: 0.2 }, 1000, 500, 0.1), { x: 0, y: 390, width: 550, height: 110 });
  const h = hintsFor(o, crop, 1000, 500);
  assert.equal(h.loop.length, 49);
  assert.ok(Math.hypot(h.loop[0].x - h.loop[48].x, h.loop[0].y - h.loop[48].y) < 1e-9); // closed
  assert.ok(h.loop.every((p) => p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1));
  assert.ok(Math.abs(h.point.x - 0.5) < 1e-9 && Math.abs(h.point.y - 80 / 260) < 1e-9);
});

test("a mask is cleaned up: soft edges, specks dropped", () => {
  const W = 40, H = 30;
  const m = new Float32Array(W * H);
  for (let y = 5; y < 25; y++) for (let x = 10; x < 30; x++) m[y * W + x] = 0.95; // the object
  for (let y = 5; y < 25; y++) m[y * W + 30] = 0.5; // its unsure edge
  m[2 * W + 2] = 0.9; m[2 * W + 3] = 0.9; // a speck far from it
  for (let x = 0; x < W; x++) m[28 * W + x] = 0.2; // faint noise
  const s = shapeMask(m, W, H);
  assert.equal(s.alpha[10 * W + 15], 255);
  assert.equal(s.alpha[10 * W + 30], 128); // half sure: half see-through
  assert.equal(s.alpha[2 * W + 2], 0);
  assert.equal(s.alpha[28 * W + 5], 0);
  assert.deepEqual(s.box, { x: 10, y: 5, width: 21, height: 20 });
  assert.ok(maskUsable(s));
  // nothing found, and everything "found", are both no cutout
  assert.equal(maskUsable(shapeMask(new Float32Array(W * H), W, H)), false);
  assert.equal(maskUsable(shapeMask(new Float32Array(W * H).fill(1), W, H)), false);
});

test("a material from a picture is a material board swatch", () => {
  const board: BoardElement[] = [makeElement("rect", 0, 0, { meta: { material: { code: "M01", name: "Oak", color: "#b58f5c" } } })];
  const code = nextMaterialCode(board);
  assert.equal(code, "M02");
  assert.equal(nextMaterialCode(board, ["M02"]), "M03");
  const [swatch, caption] = materialSwatch({ code, name: "Wool boucle", finish: "Cream", color: "#d8cfc0" }, "/api/assets/a1", 220, { of: "pic1" });
  assert.equal(swatch.type, "image");
  assert.equal((swatch as ImageElement).src, "/api/assets/a1");
  assert.equal(swatch.width, 220);
  assert.deepEqual(swatch.meta, { material: { code: "M02", name: "Wool boucle", finish: "Cream", color: "#d8cfc0" }, sampleOf: "pic1" });
  assert.equal(caption.text, "M02 · Wool boucle\nCream");
  assert.equal(caption.groupId, swatch.groupId);
  // one that shows a stock photo keeps whose it is
  const stock = { id: 7, title: "Oak", preview: "https://img.example/7.jpg", author: "A. Maker", page: "https://example.com/7" };
  assert.deepEqual(materialSwatch({ code: "M04", name: "Oak", color: "#b58f5c" }, "/api/assets/a2", 220, { stock })[0].meta?.stock, { id: 7, author: "A. Maker", page: "https://example.com/7" });
  // without a picture it is a chip of the material's color, as before
  assert.equal(materialSwatch({ code: "M03", name: "Paint", color: "#ffffff" }, "")[0].type, "rect");
});

test("a cutout keeps its name and where it came from", () => {
  const pic = makeElement("image", 0, 0, { width: 800, height: 450 });
  const [cut, name] = cutoutItems("Corner sofa", "/api/assets/c1", 300, 150, { of: pic.id });
  assert.equal(cut.type, "image");
  assert.deepEqual([cut.width, cut.height], [300, 150]);
  assert.deepEqual(cut.meta, { cutout: { name: "Corner sofa", of: pic.id } });
  assert.equal(name.text, "Corner sofa");
  assert.equal(name.groupId, cut.groupId);
  assert.ok(name.y >= cut.height);
  assert.equal(sourcePicture(cut, [pic, cut, name])?.id, pic.id);
  assert.equal(sourcePicture(name, [pic, cut, name])?.id, pic.id);
  assert.equal(sourcePicture(cut, [cut, name]), null); // the picture was deleted
  assert.equal(sourcePicture(pic, [pic]), null);
});

test("groups are set out in rows that wrap", () => {
  const g = (w: number, h: number) => [makeElement("rect", 0, 0, { width: w, height: h }), makeElement("text", 0, h + 10, { width: w, height: 20 })];
  const els = flowGroups([g(100, 100), g(100, 60), g(100, 100)], 1000, 500, 250, 20);
  assert.deepEqual(els.filter((e) => e.type === "rect").map((e) => [e.x, e.y]), [[1000, 500], [1120, 500], [1000, 650]]);
  assert.deepEqual([els[1].x, els[1].y], [1000, 610]);
});

test("a stock search that finds nothing is asked again with fewer words", () => {
  assert.deepEqual(stockSearches("exposed dark rubble stone wall texture"), ["exposed dark rubble stone wall texture", "rubble stone wall texture", "stone wall texture"]);
  assert.deepEqual(stockSearches("light oak  wood floor texture"), ["light oak wood floor texture", "oak wood floor texture", "wood floor texture"]);
  assert.deepEqual(stockSearches("beige fabric corner sofa isolated on white"), ["beige fabric corner sofa isolated on white", "fabric corner sofa isolated on white", "corner sofa isolated on white", "corner sofa"]);
  // already short: asked once
  assert.deepEqual(stockSearches("oak texture"), ["oak texture"]);
  assert.deepEqual(stockSearches("Table lamp"), ["Table lamp"]);
  assert.deepEqual(stockSearches("texture"), ["texture"]);
});

test("only the stock pictures that can be shown are kept", () => {
  const answer = { data: [
    { id: 7, title: "Oak", url: "https://example.com/7", image: { source: { url: "https://img.example/7.jpg" } }, author: { name: "A. Maker" } },
    { id: "8", image: { source: { url: "https://img.example/8.jpg" } }, url: "javascript:alert(1)" }, // the id as text, and a page that isn't one
    { id: 9, image: { source: { url: "http://img.example/9.jpg" } } },                              // http
    { id: 10, image: {} }, { title: "No id", image: { source: { url: "https://img.example/x.jpg" } } }, null,
  ] };
  assert.deepEqual(stockPictures(answer), [
    { id: 7, title: "Oak", preview: "https://img.example/7.jpg", author: "A. Maker", page: "https://example.com/7" },
    { id: 8, title: "", preview: "https://img.example/8.jpg", author: "", page: "" },
    { id: 9, title: "", preview: "https://img.example/9.jpg", author: "", page: "" }, // read as https
  ]);
  assert.deepEqual(stockPictures(answer, true).map((p) => p.preview), ["https://img.example/7.jpg", "https://img.example/8.jpg", "http://img.example/9.jpg"]);
  for (const bad of [null, {}, { data: "no" }, "text"]) assert.deepEqual(stockPictures(bad), []);
  // the preview is found where the live service puts it, whatever that is, and read as https
  const shapes = [
    { image: { type: "photo", source: { key: "large", size: "626x417", url: "//img.example/a.jpg" } } },
    { image: { type: "photo", source: { url: "http://img.example/a.jpg" } } },
    { image: { type: "photo", source: "https://img.example/a.jpg" } },
    { image: { type: "photo", source: { large: { url: "https://img.example/a.jpg" } } } },
    { image: "https://img.example/a.jpg" },
    { thumbnails: [{ width: 100, url: "https://img.example/a.jpg" }] },
    { preview: "https://img.example/a.jpg" },
  ];
  for (const shape of shapes) assert.deepEqual(stockPictures({ data: [{ id: 1, ...shape }] }).map((p) => p.preview), ["https://img.example/a.jpg"], JSON.stringify(shape));
  // never the author's picture or the page, and nothing that isn't an address
  assert.deepEqual(stockPictures({ data: [{ id: 1, url: "https://example.com/1", author: { avatar: "https://img.example/me.jpg" }, image: { type: "photo", source: { url: "javascript:alert(1)", size: "1x1" } } }] }), []);
  // asked without the library's filters, what they would have left out is left out here
  const img = { source: { url: "https://img.example/a.jpg" } };
  assert.deepEqual(stockPictures({ data: [
    { id: 1, image: { ...img, type: "vector" } },
    { id: 2, image: { ...img, type: "photo" }, licenses: [{ type: "premium" }] },
    { id: 3, image: { ...img, type: "photo" }, licenses: [{ type: "freemium", url: "https://example.com/l" }] },
    { id: 4, image: img, licenses: [] },
  ] }).map((p) => p.id), [3, 4]);
});

test("cutouts for a grid fit their square, stand on its bottom edge and wrap their name inside it", () => {
  const [wide, name] = cutoutItems("Round travertine coffee table", "/api/assets/c1", 300, 150, { cell: 100 });
  assert.deepEqual([wide.x, wide.y, wide.width, wide.height], [0, 50, 100, 50]);
  assert.deepEqual([name.x, name.width], [0, 100]);
  assert.ok(name.y >= 100);
  assert.ok(name.height > (name.fontSize ?? 0) * 2.6, "the long name gets more than one line");
  const [tall] = cutoutItems("Olive tree", "/api/assets/c2", 100, 400, { cell: 100 });
  assert.deepEqual([tall.x, tall.y, tall.width, tall.height], [37.5, 0, 25, 100]);
  // set out with flowGroups, every square starts on the grid and nothing reaches into the next one
  const groups = ["Pool table", "Modular velvet sofa", "Brown velvet lounge chair", "Olive tree in pot", "Vase"].map((n, i) => cutoutItems(n, "/a", 200 + i * 90, 300, { cell: 100 }));
  const els = flowGroups(groups, 0, 0, cutoutColumns(5) * 100 + 3 * 14 + 1, 14);
  for (const e of els) assert.ok(e.x >= 0 && e.x + e.width <= 456 + 1e-6);
  assert.deepEqual(els.filter((e) => e.type === "text").map((e) => e.x), [0, 114, 228, 342, 0]);
  assert.deepEqual([cutoutColumns(1), cutoutColumns(5), cutoutColumns(11), cutoutColumns(12)], [4, 4, 6, 6]);
});

test("an item found on the web gets a link under it that looks it up", () => {
  const find = { label: "Find online", query: "Red  side table" };
  const cut = cutoutItems("Red side table", "/api/assets/c1", 120, 200, { find });
  const link = cut[2] as EmbedElement;
  assert.equal(cut.length, 3);
  assert.equal(link.type, "embed");
  assert.equal(link.chip, true);
  assert.equal(link.url, "https://www.google.com/search?q=Red%20side%20table");
  assert.equal(link.groupId, cut[0].groupId);
  assert.ok(link.y >= cut[1].y + cut[1].height);
  const sw = materialSwatch({ code: "M01", name: "Oak", color: "#b58f5c" }, "/api/assets/a2", 110, { find });
  assert.equal(sw.length, 3);
  assert.deepEqual([sw[2].x, sw[2].width, sw[2].height], [0, 110, 15]);
  assert.ok(sw[2].y >= sw[1].y + sw[1].height);
  assert.equal(materialSwatch({ code: "M01", name: "Oak", color: "#b58f5c" }, "/api/assets/a2").length, 2);
});

test("mapLimited keeps the order, runs at most `limit` at once, and stops after a failure", async () => {
  let running = 0, most = 0;
  const out = await mapLimited([30, 5, 20, 1, 10], 2, async (ms, i) => {
    most = Math.max(most, ++running);
    await new Promise((r) => setTimeout(r, ms));
    running--;
    return `${i}:${ms}`;
  });
  assert.deepEqual(out, ["0:30", "1:5", "2:20", "3:1", "4:10"]);
  assert.equal(most, 2);
  assert.deepEqual(await mapLimited([], 4, async () => 1), []);
  const started: number[] = [];
  await assert.rejects(mapLimited([1, 2, 3, 4, 5, 6], 2, async (n) => { started.push(n); if (n === 2) throw new Error("no"); await new Promise((r) => setTimeout(r, 5)); return n; }), /no/);
  assert.ok(started.length < 6);
});
