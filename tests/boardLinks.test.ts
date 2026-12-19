// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  backlinkNeedle, boardLinkLabel, boardLinkPath, boardRefFromUrl, boardRefOf, framesToPick, linkedBoardIds,
} from "../src/lib/board/boardLinks";
import { buildPreview, PREVIEW_MAX_ELEMENTS } from "../src/lib/board/preview";
import { makeElement, type BoardElement } from "../src/lib/board/types";

const BOARD = "cmb4x2k9a0001abcd1234efgh";

test("a pasted board address on this site becomes a board link, with its frame", () => {
  assert.deepEqual(boardRefFromUrl(`https://schematrace.app/board/${BOARD}`), { id: BOARD });
  assert.deepEqual(boardRefFromUrl(`https://schematrace.app/board/${BOARD}/?at=mx1abc23def`), { id: BOARD, frame: "mx1abc23def" });
  assert.deepEqual(boardRefFromUrl(`http://localhost:3000/board/${BOARD}?share=tok`, "http://localhost:3000"), { id: BOARD });
  // another site, another page, a bad id, or a bad frame
  assert.equal(boardRefFromUrl(`https://example.com/board/${BOARD}`, "https://schematrace.app"), null);
  assert.equal(boardRefFromUrl(`http://localhost:4000/board/${BOARD}`, "http://localhost:3000"), null);
  assert.equal(boardRefFromUrl("https://schematrace.app/w/abc123456"), null);
  assert.equal(boardRefFromUrl("https://schematrace.app/board/<script>"), null);
  assert.deepEqual(boardRefFromUrl(`https://schematrace.app/board/${BOARD}?at=%3Cx%3E`), { id: BOARD });
  assert.equal(boardRefFromUrl("not a url"), null);
});

test("the address a link opens goes back to the same board and frame", () => {
  assert.equal(boardLinkPath({ id: BOARD }), `/board/${BOARD}`);
  const path = boardLinkPath({ id: BOARD, frame: "mx1abc23def" });
  assert.deepEqual(boardRefFromUrl(`https://schematrace.app${path}`), { id: BOARD, frame: "mx1abc23def" });
});

test("board links are found among the elements", () => {
  const link = makeElement("embed", 0, 0, { url: "", board: { id: BOARD } } as Partial<BoardElement>);
  const web = makeElement("embed", 0, 0, { url: "https://example.com" } as Partial<BoardElement>);
  const note = makeElement("sticky", 0, 0);
  assert.deepEqual(boardRefOf(link), { id: BOARD });
  assert.equal(boardRefOf(web), null);
  assert.equal(boardRefOf(note), null);
  assert.deepEqual(linkedBoardIds([link, web, note, { ...link, id: "other" } as BoardElement]), [BOARD]);
});

test("a board's preview keeps its board links, so the linked board can find it", () => {
  // A huge board where the link is tiny, among more items than a preview keeps.
  const big = Array.from({ length: PREVIEW_MAX_ELEMENTS + 20 }, (_, i) => makeElement("rect", (i % 20) * 1000, Math.floor(i / 20) * 1000, { width: 900, height: 900 }));
  const link = makeElement("embed", 5, 5, { width: 8, height: 6, url: "", board: { id: BOARD, frame: "mx1abc23def" } } as Partial<BoardElement>);
  const preview = buildPreview([...big, link]);
  assert.ok(preview.elements.length <= PREVIEW_MAX_ELEMENTS);
  const kept = preview.elements.find((e) => e.id === link.id);
  assert.ok(kept);
  assert.deepEqual(boardRefOf(kept), { id: BOARD, frame: "mx1abc23def" });
  assert.ok(JSON.stringify(preview).includes(backlinkNeedle(BOARD)));
  // a private link (face down for everyone else) is left out
  const hidden = buildPreview([{ ...link, privateOwner: "u1" } as BoardElement]);
  assert.ok(!JSON.stringify(hidden).includes(backlinkNeedle(BOARD)));
});

test("a card names the board, and the frame it opens on; a locked card names nothing", () => {
  assert.deepEqual(boardLinkLabel({ locked: true }, "Untitled"), { title: "", sub: null });
  assert.deepEqual(boardLinkLabel(undefined, "Untitled"), { title: "", sub: null });
  assert.deepEqual(boardLinkLabel({ title: " ", cover: null, version: 1 }, "Untitled"), { title: "Untitled", sub: null });
  assert.deepEqual(boardLinkLabel({ title: "Site plan", cover: null, version: 1, frame: { id: "f", title: "Phase 2", x: 0, y: 0, width: 1, height: 1 } }, "U"),
    { title: "Site plan", sub: "Phase 2" });
});

test("frames to pick are in reading order", () => {
  const a = makeElement("frame", 900, 0, { text: "B" }), b = makeElement("frame", 0, 0, { text: " A " }), c = makeElement("frame", 0, 800, { text: "" });
  assert.deepEqual(framesToPick([a, makeElement("sticky", 0, 0), c, b]).map((f) => f.title), ["A", "B", ""]);
});

test("a link card's preview keeps what its small drawing shows: a pill stays a pill, and a link with no site name keeps its host", () => {
  const link = { ...makeElement("embed", 0, 0), url: "https://www.example.com/some/page", title: "", chip: true } as BoardElement;
  const [kept] = buildPreview([link]).elements as unknown as { url: string; site?: string; chip?: boolean }[];
  assert.equal(kept.url, "");
  assert.equal(kept.site, "example.com");
  assert.equal(kept.chip, true);
});
