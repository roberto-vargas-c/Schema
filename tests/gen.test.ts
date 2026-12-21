// Run with: npx tsx --test tests/gen.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeElement, type BoardElement, type ConnectorElement, type GenElement, type ImageElement } from "../src/lib/board/types";
import { connectorPath, connectorTarget } from "../src/components/board/geometry";
import { flowWires, isFlowWire, pluggedIn, canFeed, flowLink, freeSpot, genBusy, genHeight, genInputs, genLayout, genPrompt, nodeAfter, shownPicture, spotBefore } from "../src/lib/board/gen";
import { REFS_MAX, refGroups, sheetGrid } from "../src/lib/board/render";

const picture = (x: number, y: number, src = "/api/assets/a") => Object.assign(makeElement("image", x, y, { width: 300, height: 200 }), { src }) as ImageElement;
const note = (text: string, x = 0, y = 0) => makeElement("sticky", x, y, { text });
const node = (x = 1000, y = 0, extra: Partial<GenElement> = {}) => makeElement("gen", x, y, extra as Partial<BoardElement>) as GenElement;

test("the first joined picture is the one to work from, the rest are references, notes are the brief", () => {
  const g = node(), a = picture(0, 0, "/a"), b = picture(0, 300, "/b"), n = note("timber facade");
  const els = [g, a, b, n, flowLink(a, g, undefined, 1), flowLink(b, g, undefined, 2), flowLink(n, g, undefined, 3)];
  const inp = genInputs(g, els);
  assert.equal(inp.base?.id, a.id);
  assert.deepEqual(inp.references.map((e) => e.id), [b.id]);
  assert.deepEqual(inp.notes, ["timber facade"]);
  assert.equal(genPrompt({ ...g, text: " at dusk " }, inp.notes), "timber facade. at dusk");
});

test("a connector marked Image takes over; all marked Reference leaves no picture to work from", () => {
  const g = node(), a = picture(0, 0, "/a"), b = picture(0, 300, "/b");
  let els: BoardElement[] = [g, a, b, flowLink(a, g, undefined, 1), flowLink(b, g, "image", 2)];
  assert.equal(genInputs(g, els).base?.id, b.id);
  assert.deepEqual(genInputs(g, els).references.map((e) => e.id), [a.id]);
  els = [g, a, b, flowLink(a, g, "reference", 1), flowLink(b, g, "reference", 2)];
  assert.equal(genInputs(g, els).base, undefined);
  assert.equal(genInputs(g, els).references.length, 2);
});

test("hand-drawn arrows count by their direction; outgoing lines, empty notes and animated pictures don't feed", () => {
  const g = node(), a = picture(0, 0), next = node(2000), empty = note(""), gif = Object.assign(picture(0, 600, "/g"), { animated: true });
  const back = Object.assign(flowLink(g, a), { arrowStart: true, arrowEnd: false }) as ConnectorElement; // drawn from the node, arrow at the node
  const els = [g, a, next, empty, gif, back, flowLink(g, next), flowLink(empty, g), flowLink(gif, g)];
  const inp = genInputs(g, els);
  assert.deepEqual(inp.inputs.map((i) => [i.el.id, i.use]), [[a.id, "image"]]);
  // the next node has nothing to take from a node with no pictures yet
  assert.equal(genInputs(next, els).inputs.length, 0);
});

test("a node feeds the next one with the picture it shows", () => {
  const g = node(0, 0, { pictures: [{ src: "/1", w: 800, h: 600 }, { src: "/2", w: 800, h: 600 }], shown: 1 });
  const next = node(1000);
  const inp = genInputs(next, [g, next, flowLink(g, next)]);
  assert.equal(inp.base?.id, g.id);
  assert.equal(shownPicture(g)?.src, "/2");
  assert.equal(shownPicture({ ...g, shown: 9 })?.src, "/2");
});

test("a video brings a frame and a link card its preview picture or its title", () => {
  const g = node();
  const video = Object.assign(makeElement("video", 0, 0), { src: "/v" });
  const link = Object.assign(makeElement("embed", 0, 300), { url: "https://x", title: "Villa Savoye", image: "/p" });
  const plain = Object.assign(makeElement("embed", 0, 600), { url: "https://y", title: "Brick precedent" });
  const inp = genInputs(g, [g, video, link, plain, flowLink(video, g, undefined, 1), flowLink(link, g, undefined, 2), flowLink(plain, g, undefined, 3)]);
  assert.equal(inp.base?.id, video.id);
  assert.deepEqual(inp.references.map((e) => e.id), [link.id]);
  assert.deepEqual(inp.notes, ["Brick precedent"]);
  assert.ok(canFeed(video) && canFeed(note("")) && !canFeed(makeElement("frame", 0, 0)));
});

test("the layout scales with the node and shows thumbnails only with more than one picture", () => {
  const one = genLayout({ width: 360, height: 400, pictures: [{ src: "/1", w: 4, h: 3 }] });
  assert.equal(one.thumbs.length, 0);
  assert.equal(one.main.height, 400 - 48);
  const pics = Array.from({ length: 6 }, (_, i) => ({ src: `/${i}`, w: 4, h: 3 }));
  const six = genLayout({ width: 720, height: 1200, pictures: pics });
  assert.equal(six.thumbs.length, 6);
  assert.equal(six.u, 2);
  assert.ok(six.thumbs[4].y > six.thumbs[0].y && six.thumbs[4].x === six.thumbs[0].x);
  assert.ok(six.thumbs[5].y + six.thumbs[5].height <= six.footY);
  // sized so the shown picture fits whole
  const h = genHeight(360, pics, 0);
  assert.ok(Math.abs(genLayout({ width: 360, height: h, pictures: pics }).main.height - 270) <= 1);
});

test("new nodes land right of their source on empty space, new inputs left of the node", () => {
  const a = picture(0, 0);
  const first = nodeAfter(a, [a], 240, 520);
  assert.ok(first.node.x > a.x + a.width);
  assert.equal(first.link.from.id, a.id);
  assert.equal(first.link.to.id, first.node.id);
  const second = nodeAfter(a, [a, first.node], 240, 520);
  assert.ok(second.node.y >= first.node.y + first.node.height, "the second one sits below the first");
  const spot = spotBefore(first.node, { width: 150, height: 150 }, [a, first.node]);
  assert.ok(spot.x + spot.width < first.node.x);
  assert.deepEqual(freeSpot({ x: 5000, y: 0, width: 10, height: 10 }, [a], 4), { x: 5000, y: 0, width: 10, height: 10 });
});

test("a run that never ended stops showing after a while", () => {
  const g = node(0, 0, { busy: { by: "Ana", at: 1000 } });
  assert.equal(genBusy(g, 60_000), true);
  assert.equal(genBusy(g, 1000 + 5 * 60_000), false);
});

test("lines into a node are wires that say what they bring", () => {
  const g = makeElement("gen", 600, 0) as GenElement;
  const a = picture(0, 0), b = picture(0, 900);
  const n = makeElement("sticky", 0, 300, { text: "a timber pavilion" });
  const blank = makeElement("sticky", 0, 600);
  const out = makeElement("sticky", 1200, 0, { text: "after" });
  const links = [flowLink(a, g, undefined, 1), flowLink(b, g, undefined, 2), flowLink(n, g, undefined, 3), flowLink(blank, g, undefined, 4)];
  const away = flowLink(g, out, undefined, 5); // leaves the node: an ordinary connector
  const loose = Object.assign(flowLink(a, g, undefined, 6), { from: { x: 0, y: 0 } }) as ConnectorElement; // starts on nothing
  const wires = flowWires([g, a, b, n, blank, out, ...links, away, loose]);
  assert.deepEqual(links.map((k) => wires.get(k.id)?.feed), ["image", "reference", "words", "empty"]);
  assert.equal(wires.get(links[0].id)?.node.id, g.id);
  assert.equal(wires.has(away.id), false);
  assert.equal(wires.has(loose.id), false);
  assert.equal(flowWires([a, n, flowLink(a, n)]).size, 0);
});

test("a wire into a node is a smooth curve whatever style it was drawn with, and a node takes a line dropped anywhere on it", () => {
  const g = makeElement("gen", 600, 0, { width: 360, height: 300 }) as GenElement;
  const a = picture(0, 0);
  const byId = new Map<string, BoardElement>([[g.id, g], [a.id, a]]);
  const elbow = Object.assign(flowLink(a, g), { style: "elbow" as const });
  assert.equal(connectorPath(elbow, byId).bezier, true);
  assert.equal(connectorPath(Object.assign(flowLink(g, a), { style: "elbow" as const }), byId).bezier, false);
  assert.equal(isFlowWire(Object.assign(flowLink(g, a), { arrowStart: true, arrowEnd: false }), g, a), true);
  assert.equal(connectorTarget([a, g], { x: 780, y: 150 }, 1).id, g.id);
  assert.equal(connectorTarget([a, g], { x: a.x + a.width / 2, y: a.y + a.height / 2 }, 1).id, undefined);
});

test("wires into one node plug in side by side, in the order they come from", () => {
  const g = makeElement("gen", 600, 0, { width: 360, height: 300 }) as GenElement;
  const top = picture(0, 0), mid = picture(0, 400), low = picture(0, 800);
  const links = [flowLink(low, g, undefined, 1), flowLink(top, g, undefined, 2), flowLink(mid, g, undefined, 3)];
  const els = [g, top, mid, low, ...links];
  const wires = flowWires(els), byId = new Map(els.map((e) => [e.id, e]));
  const ends = links.map((k) => pluggedIn(connectorPath(k, byId).points, wires.get(k.id)!)[7]);
  assert.ok(ends[1] < ends[2] && ends[2] < ends[0]);
  assert.equal(ends[2], g.y + g.height / 2);
  const one = flowLink(top, g);
  const pts = connectorPath(one, byId).points;
  assert.deepEqual(pluggedIn(pts, flowWires([g, top, one]).get(one.id)!), pts);
});

test("up to 20 references go in: past what a model reads, the last ones share one picture", () => {
  assert.equal(REFS_MAX, 20);
  assert.deepEqual(refGroups(0, 4), []);
  assert.deepEqual(refGroups(3, 4), [[0], [1], [2]]);
  assert.deepEqual(refGroups(4, 4), [[0], [1], [2], [3]]);
  // a model that reads one reference gets all of them as one sheet
  assert.deepEqual(refGroups(3, 1), [[0, 1, 2]]);
  const twenty = refGroups(20, 4);
  assert.equal(twenty.length, 4);
  assert.deepEqual(twenty.slice(0, 3), [[0], [1], [2]]);
  assert.deepEqual(twenty[3], Array.from({ length: 17 }, (_, i) => i + 3));
  // the ones past 20 are left out
  assert.equal(refGroups(30, 4).flat().length, 20);
  assert.deepEqual(sheetGrid(1), { cols: 1, rows: 1 });
  assert.deepEqual(sheetGrid(5), { cols: 3, rows: 2 });
  assert.deepEqual(sheetGrid(20), { cols: 5, rows: 4 });
});

test("a model's size sets what a picture costs, and one it doesn't make falls back to its own", async () => {
  const { RENDER_MODELS, costOf, modelFor, sizeOf } = await import("../src/lib/board/render");
  for (const m of RENDER_MODELS) assert.ok(m.sizes.some((s) => s.id === m.size), m.id);
  const klein = modelFor("edit", "flux-2-klein"), gpt = modelFor("render", "gpt-image-2-low");
  assert.equal(gpt.id, "gpt-image-2-low");
  assert.equal(modelFor("edit", "gpt-image-2-low").id, "gpt-image-2-low");
  assert.equal(sizeOf(klein, undefined).id, "2k");
  assert.equal(sizeOf(klein, "4k").id, "2k");
  assert.equal(sizeOf(modelFor("render", "seedream-4.5"), "1k").id, "2k");
  assert.deepEqual(costOf("magnific", "render", true, "flux-2-klein", "1k"), { credits: 10 });
  assert.deepEqual(costOf("magnific", "edit", false, "flux-2-klein"), { credits: 25 });
  assert.deepEqual(costOf("magnific", "edit", false, "gpt-image-2-low"), { credits: 15 });
  assert.deepEqual(costOf("magnific", "render", false, "gpt-image-2-low", "4k"), { credits: 45 });
  assert.deepEqual(costOf("magnific", "render", false, "flux-2-pro", "1k"), { credits: 50 });
  assert.deepEqual(costOf("magnific", "variation", false, "mystic", "4k"), { credits: 100 });
  // the cheapest picture there is: Klein at 1K, then GPT Image 2 at low quality
  const least = RENDER_MODELS.map((m) => [m.id, Math.min(...m.sizes.map((s) => s.credits))] as const).sort((a, b) => a[1] - b[1]).slice(0, 2).map((x) => x[0]);
  assert.deepEqual(least, ["flux-2-klein", "gpt-image-2-low"]);
});
