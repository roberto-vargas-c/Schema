// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { pastedDoc, pastedTextItems, readPastedText } from "../src/lib/board/pasteText";
import type { DocElement, TableElement } from "../src/lib/board/types";

const at = { x: 1000, y: 500 };

test("nothing to ask about when there is no text", () => {
  assert.equal(readPastedText("", ""), null);
  assert.equal(readPastedText("  \n ", ""), null);
});

test("one line can be a sticky note, text or a document", () => {
  const p = readPastedText("Call the engineer")!;
  assert.deepEqual(p.kinds, ["sticky", "text", "doc"]);
  assert.equal(p.suggested, "sticky");
  const [note] = pastedTextItems(p, "sticky", at).elements;
  assert.equal(note.type, "sticky");
  assert.equal(note.text, "Call the engineer");
  assert.equal(note.x + note.width / 2, at.x);
});

test("several lines can also be a note each, a table or task cards", () => {
  const p = readPastedText("Kitchen\nBath\r\nHall")!;
  assert.deepEqual(p.kinds, ["sticky", "stickies", "text", "doc", "table", "cards"]);
  assert.equal(p.suggested, "stickies");
  assert.deepEqual(pastedTextItems(p, "stickies", at).elements.map((e) => e.text), ["Kitchen", "Bath", "Hall"]);
  assert.deepEqual(pastedTextItems(p, "cards", at).elements.map((e) => [e.type, e.text]), [["card", "Kitchen"], ["card", "Bath"], ["card", "Hall"]]);
  assert.equal(pastedTextItems(p, "sticky", at).elements[0].text, "Kitchen\nBath\nHall");
  const t = pastedTextItems(p, "table", at).elements[0] as TableElement;
  assert.deepEqual(t.cells, [["Kitchen"], ["Bath"], ["Hall"]]);
  assert.equal(t.header, false);
});

test("cells copied from a spreadsheet are offered as a table first", () => {
  const p = readPastedText("Room\tArea\nHall\t12\nKitchen\t18")!;
  assert.equal(p.tabular, true);
  assert.equal(p.suggested, "table");
  const t = pastedTextItems(p, "table", at).elements[0] as TableElement;
  assert.deepEqual(t.cells, [["Room", "Area"], ["Hall", "12"], ["Kitchen", "18"]]);
  assert.equal(t.header, true);
});

test("a Markdown table and comma separated lines read as columns; sentences with commas don't", () => {
  assert.deepEqual(readPastedText("| Room | Area |\n|---|---|\n| Hall | 12 |")!.cells, [["Room", "Area"], ["Hall", "12"]]);
  assert.deepEqual(readPastedText("Room,Area\nHall,12")!.cells, [["Room", "Area"], ["Hall", "12"]]);
  const prose = readPastedText("First, we met.\nThen, we left.")!;
  assert.equal(prose.tabular, false);
  assert.deepEqual(prose.cells, [["First, we met."], ["Then, we left."]]);
});

test("a long text is offered as a document first", () => {
  const p = readPastedText(`Brief\n\n${"The site slopes to the south and the client wants a garden. ".repeat(12)}`)!;
  assert.equal(p.suggested, "doc");
});

test("a document takes a short first line as its title, with headings, lists and paragraphs", () => {
  const d = pastedDoc("Site visit\n\nThe roof\nleaks.\n\n## To do\n- Call the roofer\n- Send photos");
  assert.equal(d.title, "Site visit");
  assert.deepEqual(d.body, [
    { n: "heading", a: { level: 1 }, c: [{ t: [{ insert: "Site visit" }] }] },
    { n: "paragraph", c: [{ t: [{ insert: "The roof leaks." }] }] },
    { n: "heading", a: { level: 2 }, c: [{ t: [{ insert: "To do" }] }] },
    { n: "bulletList", c: [
      { n: "listItem", c: [{ n: "paragraph", c: [{ t: [{ insert: "Call the roofer" }] }] }] },
      { n: "listItem", c: [{ n: "paragraph", c: [{ t: [{ insert: "Send photos" }] }] }] },
    ] },
  ]);
  const { elements, docs } = pastedTextItems(readPastedText("Site visit\nThe roof leaks.")!, "doc", at);
  assert.equal((elements[0] as DocElement).title, "Site visit");
  assert.equal(elements[0].text, "The roof leaks.");
  assert.equal(docs[elements[0].id].length, 2);
});

test("a document from one long line keeps all of it in the body", () => {
  const line = "A long sentence that goes on. ".repeat(5).trim();
  const d = pastedDoc(line);
  assert.ok(d.title.endsWith("…"));
  assert.deepEqual(d.body[1], { n: "paragraph", c: [{ t: [{ insert: line }] }] });
});

test("text lands as one block, wider and smaller when it is long", () => {
  const short = pastedTextItems(readPastedText("North facade")!, "text", at).elements[0];
  assert.equal(short.type, "text");
  assert.equal(short.fontSize, 24);
  const long = pastedTextItems(readPastedText("word ".repeat(100))!, "text", at).elements[0];
  assert.equal(long.width, 460);
  assert.ok(long.height > 100);
});
