/**
 * Backgrounds for video calls, drawn in code (no picture files): each fills a canvas of any size, for the
 * camera picture and for the small previews in the picker.
 */

export const SCENES = ["blueprint", "concrete", "studio", "tracing", "dusk"] as const;
export type SceneId = (typeof SCENES)[number];

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** The same "random" numbers every time, so a scene doesn't shimmer when it is drawn again. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function blueprint(c: Ctx, w: number, h: number) {
  const g = c.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#1b4f93"); g.addColorStop(1, "#133a70");
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  const step = w / 32;
  for (let i = 0; i * step <= w; i++) {
    c.strokeStyle = i % 4 === 0 ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.08)";
    c.lineWidth = Math.max(1, w / 900);
    c.beginPath(); c.moveTo(i * step, 0); c.lineTo(i * step, h); c.stroke();
  }
  for (let j = 0; j * step <= h; j++) {
    c.strokeStyle = j % 4 === 0 ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.08)";
    c.beginPath(); c.moveTo(0, j * step); c.lineTo(w, j * step); c.stroke();
  }
  // A small plan in the corner: two rooms, a door swing and a dimension line.
  c.strokeStyle = "rgba(255,255,255,0.75)"; c.lineWidth = Math.max(1.5, w / 320);
  const x = step * 2, y = step * 2, a = step * 8, b = step * 5;
  c.strokeRect(x, y, a, b);
  c.beginPath(); c.moveTo(x + a * 0.55, y); c.lineTo(x + a * 0.55, y + b * 0.6); c.stroke();
  c.lineWidth = Math.max(1, w / 640);
  c.beginPath(); c.moveTo(x + a * 0.55, y + b); c.arc(x + a * 0.55, y + b * 0.6, b * 0.4, Math.PI / 2, 0, true); c.stroke();
  c.beginPath(); c.moveTo(x, y + b + step); c.lineTo(x + a, y + b + step); c.stroke();
  for (const px of [x, x + a]) { c.beginPath(); c.moveTo(px, y + b + step * 0.6); c.lineTo(px, y + b + step * 1.4); c.stroke(); }
}

function concrete(c: Ctx, w: number, h: number) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#b9bbbd"); g.addColorStop(1, "#8f9294");
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  const r = seeded(7);
  for (let i = 0; i < 900; i++) {
    c.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)";
    const s = (0.004 + r() * 0.02) * w;
    c.fillRect(r() * w, r() * h, s, s * (0.3 + r()));
  }
  // Formwork panels and their tie holes.
  const pw = w / 4, ph = h / 2;
  c.strokeStyle = "rgba(0,0,0,0.16)"; c.lineWidth = Math.max(1, w / 500);
  for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(i * pw, 0); c.lineTo(i * pw, h); c.stroke(); }
  c.beginPath(); c.moveTo(0, ph); c.lineTo(w, ph); c.stroke();
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) for (const [fx, fy] of [[0.2, 0.25], [0.8, 0.25], [0.2, 0.75], [0.8, 0.75]]) {
    const cx = (i + fx) * pw, cy = (j + fy) * ph, rad = w / 110;
    c.fillStyle = "rgba(0,0,0,0.28)"; c.beginPath(); c.arc(cx, cy, rad, 0, Math.PI * 2); c.fill();
    c.fillStyle = "rgba(255,255,255,0.18)"; c.beginPath(); c.arc(cx, cy + rad * 0.5, rad * 0.8, 0, Math.PI); c.fill();
  }
}

function studio(c: Ctx, w: number, h: number) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#efe6d8"); g.addColorStop(0.7, "#e2d5c0"); g.addColorStop(0.7, "#b08d68"); g.addColorStop(1, "#8f6d4c");
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  // Light from a window falling across the wall.
  c.fillStyle = "rgba(255,250,235,0.55)";
  c.beginPath(); c.moveTo(w * 0.08, h * 0.1); c.lineTo(w * 0.34, h * 0.04); c.lineTo(w * 0.42, h * 0.56); c.lineTo(w * 0.16, h * 0.62); c.closePath(); c.fill();
  c.strokeStyle = "#e2d5c0"; c.lineWidth = w / 120;
  c.beginPath(); c.moveTo(w * 0.21, h * 0.07); c.lineTo(w * 0.29, h * 0.59); c.moveTo(w * 0.12, h * 0.35); c.lineTo(w * 0.38, h * 0.3); c.stroke();
  // A shelf with models and rolls of drawings.
  c.fillStyle = "#6f5137"; c.fillRect(w * 0.58, h * 0.36, w * 0.36, h * 0.025);
  c.fillStyle = "#f8f5ef"; c.fillRect(w * 0.62, h * 0.24, w * 0.09, h * 0.12);
  c.fillStyle = "#d9d2c5"; c.fillRect(w * 0.66, h * 0.19, w * 0.05, h * 0.05);
  c.fillStyle = "#c96f4a"; c.fillRect(w * 0.75, h * 0.28, w * 0.035, h * 0.08);
  c.fillStyle = "#3f6f73"; c.fillRect(w * 0.79, h * 0.25, w * 0.03, h * 0.11);
  c.fillStyle = "#f3ead7";
  for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(w * (0.86 + i * 0.025), h * 0.335, w * 0.012, 0, Math.PI * 2); c.fill(); }
}

function tracing(c: Ctx, w: number, h: number) {
  c.fillStyle = "#f3e7b8"; c.fillRect(0, 0, w, h);
  const g = c.createRadialGradient(w * 0.5, h * 0.4, w * 0.1, w * 0.5, h * 0.5, w * 0.8);
  g.addColorStop(0, "rgba(255,255,255,0.35)"); g.addColorStop(1, "rgba(160,120,30,0.18)");
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  const step = w / 24;
  c.fillStyle = "rgba(90,70,20,0.35)";
  for (let x = step / 2; x < w; x += step) for (let y = step / 2; y < h; y += step) { c.beginPath(); c.arc(x, y, Math.max(1, w / 500), 0, Math.PI * 2); c.fill(); }
  // A few loose pencil lines.
  const r = seeded(21);
  c.strokeStyle = "rgba(60,50,30,0.35)"; c.lineWidth = Math.max(1, w / 500); c.lineCap = "round";
  for (let i = 0; i < 5; i++) {
    const x = r() * w * 0.7, y = r() * h;
    c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + w * 0.1, y - h * 0.1 * r(), x + w * 0.2, y + h * 0.1 * r(), x + w * 0.3, y - h * 0.05); c.stroke();
  }
}

function dusk(c: Ctx, w: number, h: number) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#2b2f77"); g.addColorStop(0.45, "#b5477a"); g.addColorStop(0.75, "#f59e5b"); g.addColorStop(1, "#fbd38d");
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  // A skyline.
  const r = seeded(3);
  c.fillStyle = "rgba(24,22,48,0.85)";
  for (let x = 0; x < w;) {
    const bw = (0.04 + r() * 0.07) * w, bh = (0.12 + r() * 0.3) * h;
    c.fillRect(x, h - bh, bw + 1, bh);
    x += bw;
  }
  c.fillStyle = "rgba(255,225,150,0.7)";
  const r2 = seeded(9);
  for (let i = 0; i < 70; i++) c.fillRect(r2() * w, h - r2() * h * 0.16, w / 240, w / 200);
}

const DRAW: Record<SceneId, (c: Ctx, w: number, h: number) => void> = { blueprint, concrete, studio, tracing, dusk };

export const isScene = (id: string): id is SceneId => (SCENES as readonly string[]).includes(id);

export function drawScene(c: Ctx, id: SceneId, w: number, h: number) {
  c.save();
  DRAW[id](c, w, h);
  c.restore();
}
