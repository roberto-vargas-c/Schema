import type { OnboardingCopy } from "./copy";

type StepKey = keyof OnboardingCopy["tips"]["steps"];

/**
 * The board tips, in order. Each points at the first of its targets that is on screen (elements marked with
 * data-tour="…"), and uses that target's words: on a phone the chat button sits under the "More" button, so the chat
 * tip points there instead.
 */
export const TIP_STEPS: { id: string; targets: { tour: string; copy: StepKey }[] }[] = [
  { id: "toolbar", targets: [{ tour: "toolbar", copy: "toolbar" }] },
  { id: "templates", targets: [{ tour: "templates", copy: "templates" }] },
  { id: "plugins", targets: [{ tour: "plugins", copy: "plugins" }] },
  { id: "chat", targets: [{ tour: "chat", copy: "chat" }, { tour: "more", copy: "chatPhone" }] },
  { id: "share", targets: [{ tour: "share", copy: "share" }] },
];

export type Rect = { left: number; top: number; width: number; height: number };
export type Side = "right" | "left" | "below" | "above" | "center";
export type Placement = { left: number; top: number; side: Side; /** Where the arrow meets the tip, along its edge (px). */ arrow: number };

const GAP = 14, MARGIN = 12;

/**
 * Where a tip of size `tip` goes next to the `anchor` it points at, inside a `view` of that size: beside things on the
 * left edge (the desktop toolbar), else under things in the top half and over things in the bottom half (the phone
 * toolbar), whichever fits first. Without an anchor, or when nothing fits, the tip sits in the middle.
 */
export function placeTip(anchor: Rect | null, tip: { width: number; height: number }, view: { width: number; height: number }): Placement {
  const center: Placement = { left: Math.max(MARGIN, (view.width - tip.width) / 2), top: Math.max(MARGIN, (view.height - tip.height) / 2), side: "center", arrow: 0 };
  if (!anchor) return center;
  const a = { ...anchor, right: anchor.left + anchor.width, bottom: anchor.top + anchor.height, cx: anchor.left + anchor.width / 2, cy: anchor.top + anchor.height / 2 };
  const fits: Record<Exclude<Side, "center">, boolean> = {
    right: a.right + GAP + tip.width + MARGIN <= view.width,
    left: a.left - GAP - tip.width - MARGIN >= 0,
    below: a.bottom + GAP + tip.height + MARGIN <= view.height,
    above: a.top - GAP - tip.height - MARGIN >= 0,
  };
  const order: Exclude<Side, "center">[] = a.right < view.width * 0.3 && a.height > a.width * 0.6
    ? ["right", "below", "above", "left"]
    : a.cy < view.height / 2 ? ["below", "above", "left", "right"] : ["above", "below", "left", "right"];
  const side = order.find((s) => fits[s]);
  if (!side) return center;
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  if (side === "right" || side === "left") {
    // Level with the anchor's middle, or, for a tall anchor (the toolbar), with the top of what is on screen of it.
    const mid = a.height > view.height * 0.5 ? Math.max(a.top, 0) + 80 : a.cy;
    const top = clamp(mid - tip.height / 2, MARGIN, view.height - tip.height - MARGIN);
    const left = side === "right" ? a.right + GAP : a.left - GAP - tip.width;
    return { left, top, side, arrow: clamp(mid - top, 16, tip.height - 16) };
  }
  const left = clamp(a.cx - tip.width / 2, MARGIN, view.width - tip.width - MARGIN);
  const top = side === "below" ? a.bottom + GAP : a.top - GAP - tip.height;
  return { left, top, side, arrow: clamp(a.cx - left, 16, tip.width - 16) };
}
