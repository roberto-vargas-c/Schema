// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mapMiroBoard, miroShape } from "../src/lib/board/miro";
import type { DocElement, ShapeElement, StickerElement, TableElement } from "../src/lib/board/types";

const bare = (id: string, type: string, x = 0, y = 0, width = 480, height = 240) => ({ id, type, position: { x, y }, geometry: { width, height } });

test("an item Miro doesn't share the content of comes over as the closest item here, same place and size", () => {
  const r = mapMiroBoard([bare("t", "table"), bare("d", "doc_format", 600), bare("u", "usm", 1200), bare("c", "code", 1800), bare("m", "mockup", 2400)], []);
  assert.deepEqual(r.elements.map((e) => e.type), ["table", "doc", "table", "doc", "shape"]);
  assert.deepEqual(r.standIns, { table: 1, doc_format: 1, usm: 1, code: 1, mockup: 1 });
  assert.deepEqual(r.placeholders, {});
  assert.deepEqual(r.skipped, {});
  const [table, doc, , , mock] = r.elements;
  assert.deepEqual([table.x, table.y, table.width, table.height], [0, 0, 480, 240]);
  assert.deepEqual([(table as TableElement).cells.length, (table as TableElement).cells[0].length], [5, 3]);
  assert.ok((table as TableElement).cells.flat().every((c) => c === ""));
  assert.equal(doc.x, 600);
  assert.equal((doc as DocElement).title, "Doc");
  assert.equal((mock as ShapeElement).shape, "header-box");
});

test("a kanban comes over as a frame of column frames", () => {
  const r = mapMiroBoard([bare("k", "kanban", 0, 0, 900, 600)], []);
  assert.deepEqual(r.elements.map((e) => [e.type, e.text]), [["frame", "Kanban"], ["frame", "To do"], ["frame", "In progress"], ["frame", "Done"]]);
  const [outer, ...cols] = r.elements;
  for (const c of cols) assert.ok(c.x >= outer.x && c.y >= outer.y && c.x + c.width <= outer.x + outer.width + 0.01 && c.y + c.height <= outer.y + outer.height + 0.01);
  assert.deepEqual(r.standIns, { kanban: 1 });
});

test("emoji and stamps come over as stickers, with Miro's emoji when it gives one", () => {
  const r = mapMiroBoard([{ ...bare("e", "emoji", 0, 0, 80, 80), data: { content: "🎉" } }, bare("s", "stamp", 200, 0, 60, 60)], []);
  assert.deepEqual(r.elements.map((e) => e.type), ["sticker", "sticker"]);
  assert.equal((r.elements[0] as StickerElement).emoji, "🎉");
  assert.ok((r.elements[1] as StickerElement).emoji);
  assert.deepEqual(r.standIns, { stamp: 1 });
});

test("a table Miro lists only the cells of is put back together", () => {
  const cell = (id: string, x: number, y: number, content: string) => ({ id, type: "table_text", parent: { id: "t" }, position: { x, y }, geometry: { width: 100, height: 40 }, data: { content } });
  const r = mapMiroBoard([
    bare("t", "table", 0, 0, 200, 80),
    cell("a", 50, 20, "Room"), cell("b", 150, 20, "Area"), cell("c", 50, 60, "Kitchen"), cell("d", 151, 61, "12 m²"),
  ], []);
  assert.equal(r.elements.length, 1);
  assert.deepEqual((r.elements[0] as TableElement).cells, [["Room", "Area"], ["Kitchen", "12 m²"]]);
  assert.deepEqual(r.standIns, {});
});

test("something nothing here resembles still gets a labelled box; code with text keeps its even letters", () => {
  const r = mapMiroBoard([bare("x", "unsupported"), { ...bare("c", "code", 600), data: { content: "let a = 1" } }], []);
  assert.deepEqual(r.placeholders, { unsupported: 1 });
  assert.equal(r.elements[0].type, "rect");
  assert.deepEqual([r.elements[1].type, r.elements[1].font], ["text", "mono"]);
});

test("a shape name we don't know becomes the closest shape", () => {
  assert.deepEqual(miroShape("flow_chart_decision"), ["diamond"]);
  assert.deepEqual(miroShape("flow_chart_multidocument"), ["shape", "documents"]);
  assert.deepEqual(miroShape("up_arrow"), ["shape", "arrow"]);
  assert.deepEqual(miroShape("flow_chart_collate"), ["shape", "collate"]);
  assert.deepEqual(miroShape("left_bracket"), ["shape", "annotation"]);
  assert.deepEqual(miroShape("oval_callout"), ["shape", "callout"]);
  assert.deepEqual(miroShape("heart"), ["rect"]);
  const [el] = mapMiroBoard([{ ...bare("s", "shape"), data: { shape: "flow_chart_punched_tape" } }], []).elements;
  assert.equal((el as ShapeElement).shape, "punched-tape");
});
