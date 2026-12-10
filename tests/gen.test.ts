// Run with: npx tsx --test tests/gen.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeElement, type BoardElement, type ConnectorElement, type GenElement, type ImageElement } from "../src/lib/board/types";
import { canFeed, flowLink, freeSpot, genBusy, genHeight, genInputs, genLayout, genPrompt, nodeAfter, shownPicture, spotBefore } from "../src/lib/board/gen";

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
