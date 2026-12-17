/**
 * A call card: an item on the board that is a call anyone on the board can join (see callGroup.ts for who is in it).
 * It is a link card (an "embed" element) with `call` set; its name is the card's `title`. The card shows who is in the
 * call right now and has the buttons to join it (with or without the camera) or leave it.
 */

export const CALL_CARD_SIZE = { width: 300, height: 136 };
export const CALL_CARD_ACCENT = "#059669";

export type CallCardPerson = { key: string; name: string; color: string; avatar?: string | null };
/** What a call card is told to draw, and what its buttons do. */
export type CallRoom = { people: CallCardPerson[]; /** I'm in this card's call. */ mine: boolean; join: (video: boolean) => void; leave: () => void };

type Box = { x: number; y: number; width: number; height: number };
export type CallCardLayout = {
  icon: Box; title: Box; sub: Box;
  /** The buttons along the bottom, right to left: leave when I'm in the call, otherwise join and join with video. */
  join: Box | null; video: Box | null; leave: Box | null;
  /** Where each face shown sits, and how many people are left for the "+N" after them. */
  faces: Box[]; more: number; moreAt: Box | null;
};

const PAD = 14, ICON = 40, FOOT = 34, FACE = 30, STEP = 22, GAP = 6;

/** Where everything on a call card of this size sits, with `people` in the call. */
export function callCardLayout(width: number, height: number, people: number, mine: boolean): CallCardLayout {
  const textX = PAD + ICON + 12, textW = Math.max(0, width - textX - PAD);
  const footY = Math.max(PAD + ICON + 8, height - PAD - FOOT);
  const right = width - PAD;
  let leave: Box | null = null, join: Box | null = null, video: Box | null = null, left = right;
  if (mine) {
    const w = Math.min(92, Math.max(0, right - PAD));
    leave = { x: right - w, y: footY, width: w, height: FOOT };
    left = leave.x;
  } else {
    const vw = 40, jw = Math.min(84, Math.max(0, right - PAD - vw - GAP));
    video = { x: right - vw, y: footY, width: vw, height: FOOT };
    join = { x: video.x - GAP - jw, y: footY, width: jw, height: FOOT };
    left = join.x;
  }
  // Faces overlap a little, from the left edge up to the buttons; the last place turns into "+N" when they don't all fit.
  const room = left - 10 - PAD;
  const fits = room < FACE ? 0 : Math.floor((room - FACE) / STEP) + 1;
  const shown = people <= fits ? people : Math.max(0, fits - 1);
  const at = (i: number): Box => ({ x: PAD + i * STEP, y: footY + (FOOT - FACE) / 2, width: FACE, height: FACE });
  const more = people - shown;
  return {
    icon: { x: PAD, y: PAD, width: ICON, height: ICON },
    title: { x: textX, y: PAD + 1, width: textW, height: 20 },
    sub: { x: textX, y: PAD + 23, width: textW, height: 16 },
    join, video, leave,
    faces: Array.from({ length: shown }, (_, i) => at(i)),
    more, moreAt: more > 0 && fits > 0 ? at(shown) : null,
  };
}
