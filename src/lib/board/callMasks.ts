/**
 * Masks for video calls: drawn over the camera picture so they sit on the face and follow it.
 *
 * A mask is drawn in "face units": the origin is the point between the eyes, x runs along the line from
 * one eye to the other, and 1 is the distance between the eyes. So a mask keeps its place and size as the
 * face moves closer, further away or tilts. Points come from MediaPipe's face mesh (478 points, each 0 to 1
 * across the picture).
 */

export const MASKS = ["glasses", "shades", "carnival", "cat", "moustache", "hardhat"] as const;
export type MaskId = (typeof MASKS)[number];
export const isMask = (id: unknown): id is MaskId => typeof id === "string" && (MASKS as readonly string[]).includes(id);

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Pt = { x: number; y: number };

// Face mesh points used here.
const EYE_A = [33, 133], EYE_B = [362, 263], FOREHEAD = 10, NOSE_TIP = 4, NOSE_BASE = 2, LIP_TOP = 0, CHEEK_A = 234, CHEEK_B = 454;

export type FaceFrame = { origin: Pt; angle: number; unit: number; local: (i: number) => Pt };

/** Where the face is in a picture of `w` by `h` pixels, or null when the points don't make a face. */
export function faceFrame(pts: Pt[], w: number, h: number): FaceFrame | null {
  if (pts.length < 468) return null;
  const px = (i: number) => ({ x: pts[i].x * w, y: pts[i].y * h });
  const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const a = mid(px(EYE_A[0]), px(EYE_A[1])), b = mid(px(EYE_B[0]), px(EYE_B[1]));
  const unit = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(unit > 4)) return null;
  const angle = Math.atan2(b.y - a.y, b.x - a.x), origin = mid(a, b);
  const cos = Math.cos(-angle), sin = Math.sin(-angle);
  const local = (i: number) => {
    const p = px(i), dx = p.x - origin.x, dy = p.y - origin.y;
    return { x: (dx * cos - dy * sin) / unit, y: (dx * sin + dy * cos) / unit };
  };
  return { origin, angle, unit, local };
}

function glasses(c: Ctx) {
  c.lineWidth = 0.075; c.strokeStyle = "#17171a"; c.lineCap = "round";
  for (const s of [-1, 1]) {
    c.beginPath(); c.arc(s * 0.5, 0.03, 0.34, 0, Math.PI * 2);
    c.fillStyle = "rgba(190,225,255,0.14)"; c.fill(); c.stroke();
    c.beginPath(); c.moveTo(s * 0.84, -0.03); c.lineTo(s * 1.2, -0.1); c.stroke();
  }
  c.beginPath(); c.moveTo(-0.17, -0.02); c.quadraticCurveTo(0, -0.14, 0.17, -0.02); c.stroke();
}

function shades(c: Ctx) {
  c.lineCap = "round"; c.lineJoin = "round";
  for (const s of [-1, 1]) {
    const g = c.createLinearGradient(0, -0.25, 0, 0.35);
    g.addColorStop(0, "#0b0b0d"); g.addColorStop(1, "#3a3f4a");
    c.beginPath();
    c.moveTo(s * 0.1, -0.2); c.lineTo(s * 0.9, -0.24);
    c.quadraticCurveTo(s * 0.97, 0.3, s * 0.55, 0.34);
    c.quadraticCurveTo(s * 0.14, 0.32, s * 0.1, -0.2);
    c.closePath();
    c.fillStyle = g; c.fill();
    c.lineWidth = 0.05; c.strokeStyle = "#0b0b0d"; c.stroke();
    // A glint on the lens.
    c.beginPath(); c.moveTo(s * 0.5 - 0.22, -0.1); c.lineTo(s * 0.5 - 0.08, -0.1); c.lineTo(s * 0.5 - 0.2, 0.12); c.lineTo(s * 0.5 - 0.3, 0.1); c.closePath();
    c.fillStyle = "rgba(255,255,255,0.16)"; c.fill();
    c.lineWidth = 0.06; c.beginPath(); c.moveTo(s * 0.9, -0.2); c.lineTo(s * 1.2, -0.14); c.stroke();
  }
  c.lineWidth = 0.07; c.beginPath(); c.moveTo(-0.12, -0.17); c.lineTo(0.12, -0.17); c.stroke();
}

function carnival(c: Ctx) {
  const g = c.createLinearGradient(-1, -0.5, 1, 0.5);
  g.addColorStop(0, "#b8860b"); g.addColorStop(0.5, "#f6dc7a"); g.addColorStop(1, "#c9971a");
  c.beginPath();
  c.moveTo(0, -0.42);
  c.bezierCurveTo(0.4, -0.62, 1.0, -0.6, 1.28, -0.5);
  c.bezierCurveTo(1.22, 0.1, 0.9, 0.5, 0.5, 0.46);
  c.bezierCurveTo(0.3, 0.44, 0.16, 0.36, 0, 0.6);
  c.bezierCurveTo(-0.16, 0.36, -0.3, 0.44, -0.5, 0.46);
  c.bezierCurveTo(-0.9, 0.5, -1.22, 0.1, -1.28, -0.5);
  c.bezierCurveTo(-1.0, -0.6, -0.4, -0.62, 0, -0.42);
  c.closePath();
  // Eye holes.
  for (const s of [-1, 1]) { c.moveTo(s * 0.5 + 0.27, 0.02); c.ellipse(s * 0.5, 0.02, 0.27, 0.15, 0, 0, Math.PI * 2); }
  c.fillStyle = g; c.fill("evenodd");
  c.lineWidth = 0.035; c.strokeStyle = "#7a5a06"; c.stroke();
  c.fillStyle = "#7c1d3f";
  for (let i = -4; i <= 4; i++) { if (i === 0) continue; c.beginPath(); c.arc(i * 0.26, -0.46 - Math.abs(i) * 0.012, 0.035, 0, Math.PI * 2); c.fill(); }
  c.beginPath(); c.moveTo(0, -0.34); c.lineTo(0.08, -0.22); c.lineTo(0, -0.1); c.lineTo(-0.08, -0.22); c.closePath(); c.fill();
}

function cat(c: Ctx, f: FaceFrame) {
  const top = f.local(FOREHEAD), nose = f.local(NOSE_TIP);
  for (const s of [-1, 1]) {
    c.beginPath(); c.moveTo(s * 0.45, top.y - 0.05); c.lineTo(s * 1.0, top.y - 0.95); c.lineTo(s * 1.2, top.y + 0.1); c.closePath();
    c.fillStyle = "#2d2a2e"; c.fill();
    c.beginPath(); c.moveTo(s * 0.68, top.y - 0.12); c.lineTo(s * 0.97, top.y - 0.68); c.lineTo(s * 1.08, top.y - 0.05); c.closePath();
    c.fillStyle = "#f4a6b7"; c.fill();
  }
  c.beginPath(); c.moveTo(nose.x - 0.13, nose.y - 0.07); c.lineTo(nose.x + 0.13, nose.y - 0.07); c.quadraticCurveTo(nose.x, nose.y + 0.16, nose.x - 0.13, nose.y - 0.07); c.closePath();
  c.fillStyle = "#e8778f"; c.fill();
  c.lineCap = "round";
  for (const [color, width] of [["rgba(255,255,255,0.9)", 0.045], ["#2d2a2e", 0.022]] as const) {
    c.strokeStyle = color; c.lineWidth = width;
    for (const s of [-1, 1]) for (const dy of [-0.14, 0.02, 0.18]) {
      c.beginPath(); c.moveTo(nose.x + s * 0.3, nose.y + 0.12 + dy * 0.3); c.lineTo(nose.x + s * 1.15, nose.y + 0.1 + dy); c.stroke();
    }
  }
}

function moustache(c: Ctx, f: FaceFrame) {
  const a = f.local(NOSE_BASE), b = f.local(LIP_TOP);
  const x = (a.x + b.x) / 2, y = a.y + (b.y - a.y) * 0.55;
  c.fillStyle = "#3a2416";
  for (const s of [-1, 1]) {
    c.beginPath();
    c.moveTo(x, y - 0.07);
    c.bezierCurveTo(x + s * 0.2, y - 0.2, x + s * 0.5, y - 0.1, x + s * 0.62, y + 0.02);
    c.bezierCurveTo(x + s * 0.72, y + 0.1, x + s * 0.82, y - 0.02, x + s * 0.8, y - 0.14);
    c.bezierCurveTo(x + s * 0.95, y + 0.08, x + s * 0.72, y + 0.26, x + s * 0.5, y + 0.14);
    c.bezierCurveTo(x + s * 0.3, y + 0.04, x + s * 0.14, y + 0.12, x, y + 0.06);
    c.closePath(); c.fill();
  }
}

function hardhat(c: Ctx, f: FaceFrame) {
  const top = f.local(FOREHEAD), a = f.local(CHEEK_A), b = f.local(CHEEK_B);
  const cx = (a.x + b.x) / 2, half = Math.abs(b.x - a.x) / 2, y = top.y + 0.12;
  const g = c.createLinearGradient(0, y - half * 1.1, 0, y);
  g.addColorStop(0, "#ffd43b"); g.addColorStop(1, "#f2a900");
  c.lineJoin = "round"; c.lineWidth = 0.04; c.strokeStyle = "#a87300";
  c.beginPath(); c.moveTo(cx - half * 1.08, y); c.bezierCurveTo(cx - half * 1.1, y - half * 1.5, cx + half * 1.1, y - half * 1.5, cx + half * 1.08, y); c.closePath();
  c.fillStyle = g; c.fill(); c.stroke();
  // The ridge over the top and the brim.
  c.beginPath(); c.moveTo(cx - half * 0.16, y); c.bezierCurveTo(cx - half * 0.2, y - half * 1.25, cx + half * 0.2, y - half * 1.25, cx + half * 0.16, y); c.closePath();
  c.fillStyle = "rgba(255,255,255,0.28)"; c.fill(); c.stroke();
  c.beginPath(); c.roundRect(cx - half * 1.32, y - 0.06, half * 2.64, 0.2, 0.1);
  c.fillStyle = "#f2a900"; c.fill(); c.stroke();
}

const DRAW: Record<MaskId, (c: Ctx, f: FaceFrame) => void> = { glasses, shades, carnival, cat, moustache, hardhat };

/** Draws mask `id` on the face whose mesh points are `pts`, in a picture of `w` by `h` pixels. */
export function drawMask(c: Ctx, id: MaskId, pts: Pt[], w: number, h: number) {
  const f = faceFrame(pts, w, h);
  if (!f) return;
  c.save();
  c.translate(f.origin.x, f.origin.y);
  c.rotate(f.angle);
  c.scale(f.unit, f.unit);
  DRAW[id](c, f);
  c.restore();
}
