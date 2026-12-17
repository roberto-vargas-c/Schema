/**
 * The glide of a soothing cursor (PeerCursors.tsx). A person's position arrives in steps, about 25 a second, so the dot
 * can't simply be put where they are. It follows through two soft stages, one chasing the other: the first rounds off
 * the steps, the second rounds off the first, so the dot starts, turns and stops without a jerk, about a tenth of a
 * second behind the hand. The result doesn't depend on the screen's frame rate.
 */
export type Pt = { x: number; y: number };
export type Glide = { mid: Pt; pos: Pt };

/** How quickly each stage closes on what it follows, in milliseconds. */
export const GLIDE_TAU = 55;

export const glideAt = (p: Pt): Glide => ({ mid: { ...p }, pos: { ...p } });

/** Where the glide is `dt` milliseconds later, heading for `target`. */
export function glideStep(g: Glide, target: Pt, dt: number): Glide {
  const k = 1 - Math.exp(-Math.max(0, dt) / GLIDE_TAU);
  const mid = { x: g.mid.x + (target.x - g.mid.x) * k, y: g.mid.y + (target.y - g.mid.y) * k };
  const pos = { x: g.pos.x + (mid.x - g.pos.x) * k, y: g.pos.y + (mid.y - g.pos.y) * k };
  return { mid, pos };
}

/** True once the glide is within `eps` of its target, so the animation can stop. */
export const glideSettled = (g: Glide, target: Pt, eps: number) =>
  Math.abs(target.x - g.pos.x) < eps && Math.abs(target.y - g.pos.y) < eps && Math.abs(target.x - g.mid.x) < eps && Math.abs(target.y - g.mid.y) < eps;
