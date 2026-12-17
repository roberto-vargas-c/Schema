// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { looksLikeWidgetCode, widgetsIn, WIDGET_RULES } from "../src/lib/board/widgetRules";
import { stepLabel } from "../src/lib/board/chatTools";

test("the widgets a tool made or changed are read from what it says", () => {
  const key = "0123456789abcdef0123456789abcdef";
  assert.deepEqual(widgetsIn(`Added a widget (id el_a-1, file ${key}) called “Area” to “Brief” at (10, 20): https://x/board/1`), [{ id: "el_a-1", key }]);
  assert.deepEqual(widgetsIn(`Changed a widget (id b2, file ${key}) called “Area” on “Brief”.`), [{ id: "b2", key }]);
  assert.deepEqual(widgetsIn("Added a table with 4 rows to “Brief” at (1240, -60)"), []);
  // A title can't pass for a file: the key is 32 hex digits, written by the server before the title.
  assert.deepEqual(widgetsIn("Added a widget (id a, file nope) called “widget (id x, file zz)”"), []);
});

test("a widget's code is a page, not a description or a fenced block", () => {
  assert.ok(looksLikeWidgetCode("<!doctype html><html><body><div>1</div></body></html>"));
  assert.ok(!looksLikeWidgetCode("A calculator with two fields and a total."));
  assert.ok(!looksLikeWidgetCode("```html\n<div>1</div>\n```"));
});

test("the rules keep a widget inside its sandbox, and the chat names the step", () => {
  assert.match(WIDGET_RULES, /No external scripts/);
  assert.match(WIDGET_RULES, /localStorage/);
  assert.equal(stepLabel("add_widget"), "Building a widget…");
});
