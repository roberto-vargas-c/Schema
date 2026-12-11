// Number, size and time formats for the super-admin stats pages (/admin). Pure, so server and browser share them.

export const fmt = (v: number) => v.toLocaleString("en-US");
export const dec = (v: number) => (v >= 10 ? Math.round(v).toLocaleString("en-US") : v.toFixed(1));

export function bytes(b: number) {
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return `${b >= 10 || i === 0 ? Math.round(b) : b.toFixed(1)} ${u[i]}`;
}

/** "just now", "5 min ago", "3 h ago", "12 d ago", then the date. */
export function ago(d: Date | string | null | undefined, now: number = Date.now()) {
  if (!d) return "never";
  const t = typeof d === "string" ? new Date(d) : d;
  const s = (now - t.getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return t.toISOString().slice(0, 10);
}

/** A change from a previous period: "+25%", "−10%", "new" or "" when there is nothing to say. */
export function pct(c: number | null, now: number) {
  if (c === null) return now > 0 ? "new" : "";
  const p = Math.round(c * 100);
  return p === 0 ? "±0%" : p > 0 ? `+${p}%` : `−${Math.abs(p)}%`;
}

/** Up to about 4 round gridline values from 0 to at least `max`. */
export function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 3;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const out: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

/** Turns rows into CSV text (quoted where needed). */
export function toCsv(head: string[], rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    let s = v == null ? "" : String(v);
    // A cell starting with = + - or @ would run as a formula in a spreadsheet.
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\n");
}
