// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { TEMPLATES, TEMPLATE_GROUPS, templateElements, templateMatches, type TemplateId } from "../src/lib/board/templates";
import type { BoardElement } from "../src/lib/board/types";

const startup = TEMPLATES.filter((t) => t.categories[0] === "startup");

/** The bounding box of everything a template adds. */
function bounds(els: BoardElement[]) {
  const xs = els.flatMap((e) => [e.x, e.x + e.width]), ys = els.flatMap((e) => [e.y, e.y + e.height]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

test("every template has a unique id, known categories and builds", () => {
  const ids = TEMPLATES.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  const cats = new Set(TEMPLATE_GROUPS.flatMap((g) => g.items.map((c) => c.id)));
  for (const t of TEMPLATES) {
    for (const c of t.categories) assert.ok(cats.has(c), `${t.id}: unknown category ${c}`);
    const els = templateElements(t.id as TemplateId);
    if (t.id !== "blank") assert.ok(els.length > 0, `${t.id} is empty`);
    assert.equal(new Set(els.map((e) => e.id)).size, els.length, `${t.id}: duplicate element ids`);
    for (const e of els) assert.ok(Number.isFinite(e.x + e.y + e.width + e.height), `${t.id}: bad geometry`);
  }
});

test("there is a start-up category with the business, marketing, sales and numbers templates", () => {
  const ids = startup.map((t) => t.id);
  for (const id of ["startup-overview", "business-model", "lean-canvas", "value-proposition", "pitch-deck", "go-to-market", "marketing-plan",
    "sales-pipeline", "pricing", "competitors", "okrs", "product-roadmap", "launch-checklist", "kpi-dashboard",
    "business-journey", "purpose-stakeholders", "offering-value", "experiments", "pestel-swot"]) assert.ok(ids.includes(id as TemplateId), id);
  assert.ok(templateMatches(TEMPLATES.find((t) => t.id === "sales-pipeline")!, "leads"));
  assert.ok(templateMatches(TEMPLATES.find((t) => t.id === "business-model")!, "start-up"));
});

test("start-up templates run down the board, not across, and stay inside their frame", () => {
  for (const t of startup) {
    const els = templateElements(t.id);
    const box = bounds(els);
    const w = box.maxX - box.minX, h = box.maxY - box.minY;
    assert.ok(w <= 2100, `${t.id} is ${w} wide`);
    assert.ok(h >= w, `${t.id} is wider (${w}) than tall (${h})`);
    if (t.id === "pitch-deck") continue; // slides are frames of their own, with no frame around them
    const outer = els.find((e) => e.type === "frame" && e.x === 0 && e.y === 0)!;
    assert.ok(outer, `${t.id} has no outer frame`);
    for (const e of els) {
      if (e.type === "connector") continue;
      assert.ok(e.x >= outer.x && e.y >= outer.y && e.x + e.width <= outer.x + outer.width + 1 && e.y + e.height <= outer.y + outer.height + 1,
        `${t.id}: ${e.type} “${(e as { text?: string }).text ?? ""}” at ${e.x},${e.y} ${e.width}×${e.height} leaves the frame`);
    }
  }
});

test("the pitch deck is ten slide frames in reading order", () => {
  const frames = templateElements("pitch-deck").filter((e) => e.type === "frame");
  assert.equal(frames.length, 10);
  for (const f of frames) assert.equal(f.width * 9, f.height * 16);
});
