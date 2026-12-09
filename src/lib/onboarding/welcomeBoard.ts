import { makeElement, newId, type BoardElement, type CardElement, type ConnectorElement } from "../board/types";
import { templateElements, templateInfo, type TemplateId } from "../board/templates";
import { fill, type OnboardingCopy } from "./copy";

/** What a person can say they design on the welcome page, and the template their first board starts with. */
export const FOCUSES = ["architecture", "interior", "product", "graphic", "other"] as const;
export type Focus = (typeof FOCUSES)[number];

export const FOCUS_TEMPLATE: Record<Focus, TemplateId> = {
  architecture: "arch-brief",
  interior: "materials",
  product: "brainstorm-grid",
  graphic: "mindmap",
  other: "kickoff",
};

export const isFocus = (v: unknown): v is Focus => typeof v === "string" && (FOCUSES as readonly string[]).includes(v);

/** The "Start here" frame's id starts with this, so the board can open on it the first time. */
export const START_FRAME_PREFIX = "start-here-";

const NOTE_COLORS = ["#fde68a", "#fbcfe8", "#bfdbfe", "#bbf7d0", "#ddd6fe", "#fed7aa"];
const FRAME_W = 700;
/** Space between the Start here frame and the template next to it. */
const GAP = 140;

/**
 * The sample first board: a "Start here" frame with six notes on the basics and a few task cards to tick off, and the
 * template that fits what the person designs to its right.
 */
export function welcomeBoardElements(focus: Focus, copy: OnboardingCopy, product: string): BoardElement[] {
  const t = copy.board;
  const els: BoardElement[] = [];
  let z = 1;
  const add = <T extends BoardElement>(e: T): T => { els.push(e); return e; };

  const notesTop = 170, noteW = 300, noteH = 190, rowGap = 20;
  const tasksTop = notesTop + 3 * (noteH + rowGap) + 20;
  const cardH = 90;
  const templateTop = tasksTop + 40 + 2 * (cardH + 16) + 14;
  const frameH = templateTop + 110 + 40;

  add(makeElement("frame", 0, 0, { id: START_FRAME_PREFIX + newId(), width: FRAME_W, height: frameH, text: t.frame, fill: "#ffffff", z: 0 }));
  add(makeElement("text", 40, 36, { width: FRAME_W - 80, height: 54, text: fill(t.heading, { product }), fontSize: 40, stroke: "#0f172a", align: "left", z: z++ }));
  add(makeElement("text", 40, 100, { width: FRAME_W - 80, height: 56, text: t.sub, fontSize: 18, stroke: "#475569", align: "left", z: z++ }));
  t.notes.forEach((text, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    add(makeElement("sticky", 40 + col * (noteW + 20), notesTop + row * (noteH + rowGap), {
      width: noteW, height: noteH, text, fill: NOTE_COLORS[i % NOTE_COLORS.length], fontSize: 18, z: z++,
    }));
  });
  add(makeElement("text", 40, tasksTop, { width: FRAME_W - 80, height: 34, text: t.tasksTitle, fontSize: 24, stroke: "#0f172a", align: "left", z: z++ }));
  t.tasks.forEach((text, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    add(makeElement("card", 40 + col * (noteW + 20), tasksTop + 44 + row * (cardH + 16), {
      width: noteW, height: cardH, text, status: "todo", stroke: "#0f8573", z: z++,
    }) as CardElement);
  });

  const templateId = FOCUS_TEMPLATE[focus];
  const tpl = templateElements(templateId);
  const pointer = add(makeElement("sticky", 40, templateTop, {
    width: FRAME_W - 80, height: 110, fill: "#e2e8f0", fontSize: 18, z: z++,
    text: fill(t.templateNote, { template: `“${templateInfo(templateId)?.name ?? templateId}”` }),
  }));

  const shapes = tpl.filter((e) => e.type !== "connector");
  if (shapes.length) {
    const minX = Math.min(...shapes.map((e) => e.x)), minY = Math.min(...shapes.map((e) => e.y));
    const dx = FRAME_W + GAP - minX, dy = -minY;
    const base = z + 10;
    for (const e of tpl) {
      if (e.type === "connector") {
        const k = e as ConnectorElement;
        add({ ...k, z: base + k.z, from: { ...k.from, x: k.from.x + dx, y: k.from.y + dy }, to: { ...k.to, x: k.to.x + dx, y: k.to.y + dy } });
      } else add({ ...e, x: e.x + dx, y: e.y + dy, z: e.type === "frame" ? e.z : base + e.z } as BoardElement);
    }
    // An arrow from the note to the template, so it's clear where to look.
    const c = makeElement("connector", 0, 0) as ConnectorElement;
    add({
      ...c, z: z++, stroke: "#64748b", weight: 3, pattern: "dashed", arrowEnd: true, arrowStart: false, style: "curved",
      from: { id: pointer.id, x: pointer.x + pointer.width, y: pointer.y + pointer.height / 2, side: "r" },
      to: { x: FRAME_W + GAP - 24, y: pointer.y + pointer.height / 2 },
    } as ConnectorElement);
  }
  return els;
}
