// Building blocks of the super-admin stats pages (/admin). No hooks, so server pages can use them directly.
import Link from "next/link";
import { fmt, pct } from "@/lib/adminFormat";
import { change } from "@/lib/adminRange";

export type Row = { label: string; v: number; extra?: string; href?: string };

export function Section({ id, title, note, children, actions }: { id?: string; title: string; note?: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-28 space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          {note && <p className="text-sm text-slate-500">{note}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** A headline number. With `prev`, also the change from the period before ("+25% vs previous 30 days"). */
export function Tile({ label, value, note, prev, now, href }: {
  label: string; value: string; note?: string; prev?: number; now?: number; href?: string;
}) {
  const c = prev !== undefined && now !== undefined ? change(now, prev) : null;
  const delta = prev !== undefined && now !== undefined ? pct(c, now) : "";
  const body = (
    <>
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">{value}</span>
        {delta && (
          <span className={`text-xs font-medium tabular-nums ${c === null || c >= 0 ? "text-brand-700" : "text-rose-600"}`}
            title={`${fmt(prev ?? 0)} in the period before`}>
            {c === null ? "" : c >= 0 ? "▲ " : "▼ "}{delta}
          </span>
        )}
      </div>
      {note && <div className="mt-0.5 text-xs text-slate-500">{note}</div>}
    </>
  );
  return href
    ? <Link href={href} className="card block p-4 transition hover:ring-2 hover:ring-brand-500/40">{body}</Link>
    : <div className="card p-4">{body}</div>;
}

/** Labelled horizontal bars for a breakdown, with the value written beside each. Rows with an address open it. */
export function Bars({ title, rows, format = fmt, empty = "Nothing yet." }: { title: string; rows: Row[]; format?: (v: number) => string; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  const total = rows.reduce((a, r) => a + r.v, 0);
  return (
    <div className="card p-4">
      <div className="mb-2 text-sm font-medium">{title}</div>
      {rows.length === 0 ? <p className="text-sm text-slate-500">{empty}</p> : (
        <ul className="space-y-0.5">
          {rows.map((r) => {
            const share = total ? Math.round((r.v / total) * 100) : 0;
            const inner = (
              <>
                <span className="truncate text-slate-600">{r.label}</span>
                <span className="h-2.5 rounded-full bg-slate-100"><span className="block h-full rounded-full bg-brand-600 group-hover:bg-brand-500" style={{ width: `${(r.v / max) * 100}%` }} /></span>
                <span className="tabular-nums">{format(r.v)}{r.extra && <span className="ml-1 text-xs text-slate-500">· {r.extra}</span>}</span>
              </>
            );
            const cls = "group grid grid-cols-[minmax(6rem,10rem)_1fr_auto] items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-slate-50";
            const tip = `${r.label}: ${format(r.v)}${format === fmt ? ` (${share}% of ${fmt(total)})` : ""}${r.extra ? `, ${r.extra}` : ""}`;
            return <li key={r.label} title={tip}>{r.href ? <Link href={r.href} className={cls}>{inner}</Link> : <div className={cls}>{inner}</div>}</li>;
          })}
        </ul>
      )}
    </div>
  );
}

export function Card({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`card overflow-x-auto p-4 ${className}`}>
      {title && <div className="mb-2 text-sm font-medium">{title}</div>}
      {children}
    </div>
  );
}

/** A plain table for short lists on the drill-down pages. */
export function SimpleTable({ head, rows, empty = "Nothing yet.", right = [] }: {
  head: string[]; rows: React.ReactNode[][]; empty?: string; right?: number[];
}) {
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-slate-500">
        <tr>{head.map((h, i) => <th key={i} className={`py-1 pr-3 font-medium ${right.includes(i) ? "text-right" : ""}`}>{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={`py-1.5 pr-3 ${right.includes(j) ? "text-right tabular-nums" : ""}`}>{c}</td>)}</tr>)}
      </tbody>
    </table>
  );
}

/**
 * A year of days as a grid of squares, a week per column (GitHub-style). Darker is more. Hover a square for the day and its value.
 * `points` are days (YYYY-MM-DD) with a value; days not listed are 0.
 */
export function ActivityGrid({ points, unit, weeks = 53 }: { points: { t: string; v: number }[]; unit: string; weeks?: number }) {
  const by = new Map(points.map((p) => [p.t, p.v]));
  const max = Math.max(1, ...points.map((p) => p.v));
  const today = new Date();
  const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  // The grid ends with the current week; columns start on Monday.
  const lastMonday = end - ((new Date(end).getUTCDay() + 6) % 7) * 86400_000;
  const start = lastMonday - (weeks - 1) * 7 * 86400_000;
  const steps = ["bg-slate-100", "bg-brand-100", "bg-brand-500/60", "bg-brand-600", "bg-brand-700"];
  const cols: { t: string; v: number; future: boolean }[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col = [];
    for (let d = 0; d < 7; d++) {
      const t = start + (w * 7 + d) * 86400_000;
      const iso = new Date(t).toISOString().slice(0, 10);
      col.push({ t: iso, v: by.get(iso) ?? 0, future: t > end });
    }
    cols.push(col);
  }
  const total = points.reduce((a, p) => a + p.v, 0), activeDays = points.filter((p) => p.v > 0).length;
  return (
    <div>
      <div className="flex gap-[3px] overflow-x-auto pb-1" role="img" aria-label={`${activeDays} active days in the last year`}>
        {cols.map((col, i) => (
          <div key={i} className="flex flex-col gap-[3px]">
            {col.map((c) => (
              <span key={c.t} title={c.future ? undefined : `${c.t}: ${fmt(c.v)} ${unit}`}
                className={`size-[11px] shrink-0 rounded-[2px] ${c.future ? "opacity-0" : c.v ? steps[Math.min(4, Math.ceil((c.v / max) * 4))] : steps[0]}`} />
            ))}
          </div>
        ))}
      </div>
      <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
        <span>{fmt(activeDays)} active days{unit !== "active" ? ` · ${fmt(total)} ${unit} in all` : ""}</span>
        <span className="flex items-center gap-1">Less {steps.map((s) => <span key={s} className={`size-[10px] rounded-[2px] ${s}`} />)} More</span>
      </div>
    </div>
  );
}
