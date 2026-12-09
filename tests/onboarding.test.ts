// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { ONBOARDING_COPY, fill, onboardingCopy } from "../src/lib/onboarding/copy";
import { asOnboarding, firstOnboarding } from "../src/lib/onboarding/state";
import { TIP_STEPS, placeTip } from "../src/lib/onboarding/tips";
import { FOCUSES, FOCUS_TEMPLATE, START_FRAME_PREFIX, isFocus, welcomeBoardElements } from "../src/lib/onboarding/welcomeBoard";
import type { ConnectorElement } from "../src/lib/board/types";
import { templateInfo } from "../src/lib/board/templates";

const copy = onboardingCopy();

test("fill puts values in and leaves unknown placeholders", () => {
  assert.equal(fill("Step {n} of {total}", { n: 1, total: 2 }), "Step 1 of 2");
  assert.equal(fill("Hi {name}", {}), "Hi {name}");
});

test("languages without a translation fall back to English", () => {
  assert.equal(onboardingCopy("de-DE"), ONBOARDING_COPY.en);
  assert.equal(onboardingCopy(null), ONBOARDING_COPY.en);
});

test("new accounts start on the welcome page unless they signed up on their way somewhere", () => {
  assert.equal(firstOnboarding("/w"), "welcome");
  assert.equal(firstOnboarding("/invite/abc"), "tips");
  assert.equal(firstOnboarding("/board/xyz?share=1"), "tips");
  assert.equal(firstOnboarding("/w", false), "tips");
  // Old accounts (and anything unexpected) count as done.
  assert.equal(asOnboarding("done"), "done");
  assert.equal(asOnboarding(null), "done");
  assert.equal(asOnboarding("tips"), "tips");
});

test("every focus has a name and a template, and the welcome board is well formed", () => {
  for (const f of FOCUSES) {
    assert.ok(copy.focus[f].name, f);
    const els = welcomeBoardElements(f, copy, "Schema");
    const ids = new Set(els.map((e) => e.id));
    assert.equal(ids.size, els.length, "ids are unique");
    const start = els.find((e) => e.id.startsWith(START_FRAME_PREFIX));
    assert.ok(start && start.type === "frame", "has a Start here frame");
    assert.equal(els.filter((e) => e.type === "sticky" && e.x < start.width).length, copy.board.notes.length + 1);
    assert.equal(els.filter((e) => e.type === "card").length >= copy.board.tasks.length, true);
    // The template sits to the right of the frame, not on top of it.
    const outside = els.filter((e) => e.type !== "connector" && e.x >= start.x + start.width);
    assert.ok(outside.length > 0, `${f}: template elements are placed`);
    for (const e of els) if (e.type !== "connector" && e !== start && e.x < start.width) {
      assert.ok(e.x + e.width <= start.x + start.width && e.y + e.height <= start.y + start.height, `${f}: ${e.type} fits in the frame`);
    }
    // Connectors attached to an element point at one that is on the board.
    for (const c of els.filter((e): e is ConnectorElement => e.type === "connector")) {
      for (const end of [c.from, c.to]) if (end.id) assert.ok(ids.has(end.id), `${f}: connector end attached to a known element`);
    }
    const name = templateInfo(FOCUS_TEMPLATE[f])!.name;
    assert.ok(els.some((e) => e.type === "sticky" && (e as { text?: string }).text?.includes(name)), `${f}: a note points at “${name}”`);
  }
  assert.equal(isFocus("interior"), true);
  assert.equal(isFocus("music"), false);
});

test("tips sit beside the left toolbar, under the top bar and over the phone toolbar", () => {
  const view = { width: 1280, height: 800 }, tip = { width: 320, height: 160 };
  const toolbar = placeTip({ left: 12, top: 68, width: 52, height: 660 }, tip, view);
  assert.equal(toolbar.side, "right");
  assert.ok(toolbar.left >= 64 && toolbar.top >= 12 && toolbar.top + tip.height <= view.height - 12);
  const chat = placeTip({ left: 1100, top: 14, width: 32, height: 32 }, tip, view);
  assert.equal(chat.side, "below");
  assert.ok(chat.left + tip.width <= view.width - 12, "kept on screen");
  const phone = { width: 390, height: 844 };
  const bar = placeTip({ left: 12, top: 780, width: 366, height: 52 }, { width: 366, height: 170 }, phone);
  assert.equal(bar.side, "above");
  assert.ok(bar.top + 170 <= 780);
  assert.equal(placeTip(null, tip, view).side, "center");
});

test("every tip target has words", () => {
  for (const s of TIP_STEPS) for (const t of s.targets) assert.ok(copy.tips.steps[t.copy].title, t.copy);
});
