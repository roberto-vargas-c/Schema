// Run with: npx tsx --test tests/pdfEdit.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, degrees } from "@cantoo/pdf-lib";
import {
  distanceToMark, hasPdfEdits, markAt, markBounds, markKey, markSegs, movePage, movedMark, orderKey, pageOrder, readPdfEdits, segsPath, thinPoints, toFileSpace,
  turnKey, turned, turnedSize, type PdfMark,
} from "../src/lib/board/pdfEdit";
import { canWrite, writePdfEdits, PdfNotEditable } from "../src/lib/board/pdfExport";
import { isPdfSheet, pdfFileKey, pdfPageShown } from "../src/lib/board/pdfPages";
import type { ImageElement } from "../src/lib/board/types";

const shape = (kind: "line" | "arrow", id: string, z: number): PdfMark => ({ id, kind, color: "#e5484d", size: 2, z, x1: 10, y1: 10, x2: 110, y2: 10 });
const line = (id: string, z: number) => shape("line", id, z);

test("the stored entries read back as each file's changes, markup in the order it was drawn", () => {
  const a = line("a", 2), b = line("b", 1);
  const entries: [string, unknown][] = [
    [markKey("f1", 3, "a"), a], [markKey("f1", 3, "b"), b], [markKey("f1", 3, "bad"), { kind: "pen", pts: "no" }],
    [turnKey("f1", 2), 90], [turnKey("f1", 4), 45], [orderKey("f1"), [2, 1]], [orderKey("f2"), "no"], [markKey("f2", 1, "c"), line("c", 1)],
  ];
  const read = readPdfEdits(entries);
  assert.deepEqual(read.get("f1"), { order: [2, 1], turns: { 2: 90 }, marks: { 3: [b, a] } });
  assert.deepEqual(read.get("f2"), { turns: {}, marks: { 1: [line("c", 1)] } });
  // A page nobody touched keeps its list, so the board doesn't draw it again.
  const again = readPdfEdits([...entries, [markKey("f2", 1, "d"), line("d", 5)]], read);
  assert.equal(again.get("f1")!.marks[3], read.get("f1")!.marks[3]);
  assert.notEqual(again.get("f2")!.marks[1], read.get("f2")!.marks[1]);
});

test("a file with nothing changed counts as unchanged", () => {
  assert.equal(hasPdfEdits(undefined), false);
  assert.equal(hasPdfEdits({ turns: {}, marks: { 1: [] } }), false);
  assert.equal(hasPdfEdits({ turns: { 1: 90 }, marks: {} }), true);
  assert.equal(hasPdfEdits({ order: [1], turns: {}, marks: {} }), true);
});

test("the page order is repaired when it no longer fits the file", () => {
  assert.deepEqual(pageOrder(3), [1, 2, 3]);
  assert.deepEqual(pageOrder(3, [3, 1]), [3, 1]);
  assert.deepEqual(pageOrder(3, [3, 3, 9, 0, 2]), [3, 2]);
  assert.deepEqual(pageOrder(3, [7]), [1, 2, 3]);
  assert.deepEqual(movePage([1, 2, 3], 0, 1), [2, 1, 3]);
  assert.deepEqual(movePage([1, 2, 3], 2, -1), [3, 1, 2]);
});

test("turning goes round in quarter turns and swaps a page's sides", () => {
  assert.equal(turned(0, -90), 270);
  assert.equal(turned(270, 90), 0);
  assert.deepEqual(turnedSize({ w: 400, h: 600 }, 90), { w: 600, h: 400 });
  assert.deepEqual(turnedSize({ w: 400, h: 600 }, 180), { w: 400, h: 600 });
});

test("markup is found by its ink, the topmost first", () => {
  const under = line("under", 1), over = line("over", 2);
  assert.equal(markAt([under, over], 50, 11, 3)?.id, "over");
  assert.equal(markAt([under, over], 50, 40, 3), undefined);
  const rect: PdfMark = { id: "r", kind: "rect", color: "#000000", size: 2, z: 1, x1: 0, y1: 0, x2: 100, y2: 100 };
  assert.equal(distanceToMark(rect, 50, 0), 0);
  assert.ok(distanceToMark(rect, 50, 50) > 40, "the middle of an outline is empty");
  const text: PdfMark = { id: "t", kind: "text", color: "#000000", size: 10, z: 1, x: 0, y: 0, text: "one\ntwo" };
  assert.equal(distanceToMark(text, 5, 20), 0);
  assert.deepEqual(markBounds(text), { x: 0, y: 0, w: 15, h: 24 });
});

test("moving markup moves every point of it", () => {
  const pen: PdfMark = { id: "p", kind: "pen", color: "#000000", size: 2, z: 1, pts: [0, 0, 10, 5] };
  assert.deepEqual(movedMark(pen, 3, 4).pts, [3, 4, 13, 9]);
  assert.deepEqual(movedMark(line("a", 1), 1, 2), { ...line("a", 1), x1: 11, y1: 12, x2: 111, y2: 12 });
});

test("a drawn line keeps its ends and drops crowded points", () => {
  assert.deepEqual(thinPoints([0, 0, 0.2, 0, 0.4, 0, 5, 0, 5.1, 0, 9, 0], 1), [0, 0, 5, 0, 9, 0]);
  assert.deepEqual(thinPoints([1, 2], 1), [1, 2]);
});

test("shapes become path data, an arrow with a filled head", () => {
  assert.equal(segsPath(markSegs(line("a", 1)).stroke), "M 10 10 L 110 10");
  const arrow = markSegs(shape("arrow", "a", 1));
  assert.ok(arrow.fill && segsPath(arrow.fill).startsWith("M 110 10"));
  assert.equal(segsPath([["M", 1, 2], ["L", 3, 4]], (x, y) => [y, x]), "M 2 1 L 4 3");
});

test("a point on the page lands in the file's own coordinates whichever way the file turns the page", () => {
  const box = { x0: 10, y0: 20, x1: 410, y1: 620 };
  assert.deepEqual(toFileSpace({ ...box, rotate: 0 })(0, 0), [10, 620]);
  assert.deepEqual(toFileSpace({ ...box, rotate: 90 })(0, 0), [10, 20]);
  assert.deepEqual(toFileSpace({ ...box, rotate: 180 })(0, 0), [410, 20]);
  assert.deepEqual(toFileSpace({ ...box, rotate: 270 })(0, 0), [410, 620]);
  assert.deepEqual(toFileSpace({ ...box, rotate: -90 })(5, 7), [403, 615]);
});

async function sample(pages: number) {
  const d = await PDFDocument.create();
  d.setTitle("Sample");
  for (let i = 0; i < pages; i++) d.addPage([400 + i, 600]).drawText(`Page ${i + 1}`, { x: 30, y: 550, size: 24 });
  if (pages > 1) d.getPage(1).setRotation(degrees(90));
  return d.save();
}

test("the downloaded PDF has the pages in their new order, turned, with deleted pages gone", async () => {
  const out = await PDFDocument.load(await writePdfEdits(await sample(4), { order: [4, 2, 1], turns: { 2: 90, 1: 270 }, marks: {} }));
  assert.deepEqual(out.getPages().map((p) => p.getWidth()), [403, 401, 400]);
  assert.deepEqual(out.getPages().map((p) => p.getRotation().angle), [0, 180, 270]);
  assert.equal(out.getTitle(), "Sample");
});

test("markup is drawn into the page, and a file with only markup keeps its pages as they are", async () => {
  const src = await sample(2);
  const marks: PdfMark[] = [
    line("a", 1), { id: "p", kind: "pen", hl: true, color: "#facc15", size: 12, z: 2, pts: [10, 50, 60, 50, 120, 52] },
    { id: "t", kind: "text", color: "#2563eb", size: 14, z: 3, x: 20, y: 80, text: "Check this\nwall — détail" },
    { id: "e", kind: "ellipse", color: "#16a34a", size: 2, z: 4, x1: 20, y1: 160, x2: 120, y2: 200 },
  ];
  const bytes = await writePdfEdits(src, { turns: {}, marks: { 1: marks, 2: [shape("arrow", "b", 1)] } });
  const out = await PDFDocument.load(bytes);
  assert.equal(out.getPageCount(), 2);
  assert.equal(out.getPage(1).getRotation().angle, 90);
  assert.ok(bytes.length > src.length, "the markup was added");
  // Nothing changed: the same pages come back.
  const same = await PDFDocument.load(await writePdfEdits(src, { turns: {}, marks: {} }));
  assert.equal(same.getPageCount(), 2);
});

test("text the built-in font can't write is drawn as a picture instead", async () => {
  assert.equal(canWrite(null, "Wände – 3 m €"), true);
  assert.equal(canWrite(null, "日本語"), false);
  let asked = 0;
  const mark: PdfMark = { id: "t", kind: "text", color: "#000000", size: 14, z: 1, x: 20, y: 80, text: "日本語" };
  await writePdfEdits(await sample(1), { turns: {}, marks: { 1: [mark] } }, async () => { asked++; return null; });
  assert.equal(asked, 1);
});

test("a file that can't be read says so", async () => {
  await assert.rejects(writePdfEdits(new Uint8Array([1, 2, 3]), { turns: {}, marks: {} }), PdfNotEditable);
});

test("which board pictures are PDF pages, and which file and page they show", () => {
  const base = { id: "i", type: "image", x: 0, y: 0, width: 300, height: 450, src: "/api/assets/aa11/p1.png" } as unknown as ImageElement;
  const sheet = { ...base, plan: { name: "Plan", page: 2, paperWidthPt: 400, source: "/api/assets/abc123?name=Plan.pdf" } } as ImageElement;
  assert.equal(isPdfSheet(sheet), true);
  assert.equal(isPdfSheet({ ...sheet, locked: true } as ImageElement), false, "an imported plan sheet is measured, not opened");
  assert.equal(isPdfSheet(base), false);
  assert.equal(pdfFileKey("/api/assets/abc123?name=Plan.pdf"), "abc123");
  assert.deepEqual(pdfPageShown(sheet), { file: "abc123", page: 2, widthPt: 400 });
  const doc = { ...base, plan: { name: "Set", source: "/api/assets/abc123", page: 1, paperWidthPt: 400, pages: [{ w: 400, h: 600 }, { w: 400, h: 600 }] } } as ImageElement;
  assert.deepEqual(pdfPageShown(doc), { file: "abc123", page: 1, widthPt: 400 });
  assert.equal(isPdfSheet(doc), false);
  assert.equal(pdfPageShown(base), undefined);
});
