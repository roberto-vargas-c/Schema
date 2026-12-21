// Run with: npx tsx --test tests/folderRename.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { baseLength, folderViewOf, renamedFile } from "../src/lib/board/folder";

test("a new name keeps the file's extension when it is left off", () => {
  assert.equal(renamedFile("plan.pdf", "Site plan"), "Site plan.pdf");
  assert.equal(renamedFile("plan.pdf", "Site plan.pdf"), "Site plan.pdf");
  assert.equal(renamedFile("plan.pdf", "Plan v2.1"), "Plan v2.1.pdf");
  assert.equal(renamedFile("IMG_0042.JPG", "Facade"), "Facade.jpg");
});

test("a different known extension typed on purpose stays, and files without one get none", () => {
  assert.equal(renamedFile("notes.txt", "notes.md"), "notes.md");
  assert.equal(renamedFile("README", "Read me first"), "Read me first");
});

test("nothing typed keeps the old name, and the name is tidied", () => {
  assert.equal(renamedFile("plan.pdf", "   "), "plan.pdf");
  assert.equal(renamedFile("plan.pdf", ".."), "plan.pdf");
  assert.equal(renamedFile("plan.pdf", "  a/b\\c \n d  "), "a b c d.pdf");
  const long = renamedFile("plan.pdf", "x".repeat(300));
  assert.equal(long.length, 120);
  assert.ok(long.endsWith(".pdf"));
});

test("renaming starts with everything before the extension selected", () => {
  assert.equal(baseLength("plan.pdf"), 4);
  assert.equal(baseLength("README"), 6);
  assert.equal(baseLength(".env"), 4);
});

test("the folder's view is tiles unless a list was chosen", () => {
  assert.equal(folderViewOf("list"), "list");
  assert.equal(folderViewOf("grid"), "grid");
  assert.equal(folderViewOf(null), "grid");
  assert.equal(folderViewOf("table"), "grid");
});
