// Building blocks of the super-admin stats pages (/admin). No hooks, so server pages can use them directly.
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { fmt, pct } from "@/lib/adminFormat";
import { change } from "@/lib/adminRange";

export type Row = { label: string; v: number; extra?: string; href?: string };

/** A white panel with a title, an optional line under it and an optional link or control on the right. */
export function Panel({ title, note, action, children, className = "", flush = false }: {
  title?: string; note?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; flush?: boolean;
}) {
  return (
    <section className={`card flex min-w-0 flex-col ${className}`}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 px-5 pt-4">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold text-slate-900">{title}</h2>}
            {note && <p className="mt-0.5 text-xs text-slate-500">{note}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={flush ? "mt-3 min-w-0 flex-1" : "min-w-0 flex-1 px-5 pb-5 pt-3"}>{children}</div>
    </section>
  );
}

/** "View all" style link in a panel's corner. */
export function PanelLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-brand-700 hover:underline">{children}<ChevronRight size={12} /></Link>;
}

/** The change from the period before as a small pill: green up, red down, grey when there is nothing to compare. */
export function Delta({ now, prev, invert = false }: { now: number; prev: number; invert?: boolean }) {
  const c = change(now, prev);
  const text = pct(c, now);
  if (!text) return null;
  const good = c === null || (invert ? c <= 0 : c >= 0);
  const tone = c === null || c === 0 ? "bg-slate-100 text-slate-600" : good ? "bg-brand-50 text-brand-700" : "bg-rose-50 text-rose-600";
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${tone}`} title={`${fmt(prev)} in the period before`}>
      {c !== null && c !== 0 ? (c > 0 ? "↑ " : "↓ ") : ""}{text}
    </span>
  );
}

/** A small chart with no axes, for the trend under a headline number: columns for up to 60 points, an area beyond. */
export function Sparkline({ values, height = 40, className = "" }: { values: number[]; height?: number; className?: string }) {
  const W = 200, H = height, max = Math.max(1, ...values);
  if (values.length < 2) return <div style={{ height }} />;
  if (values.length <= 60) {
    const slot = W / values.length, bw = Math.max(1, slot * 0.6);
    return (
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={`block w-full px-4 sm:px-5 ${className}`} style={{ height }} aria-hidden>
        {values.map((v, i) => {
          const h = v ? Math.max(2, (v / max) * (H - 2)) : 1;
          return <rect key={i} x={i * slot + (slot - bw) / 2} y={H - h} width={bw} height={h} rx={Math.min(1.5, bw / 2)} className={v ? "fill-brand-500" : "fill-slate-200"} />;
        })}
      </svg>
    );
  }
  const pts = values.map((v, i) => [(i / (values.length - 1)) * W, H - 2 - (v / max) * (H - 4)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const id = `spark-${values.length}-${values.reduce((a, b) => a * 31 + b, 7) % 100000}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={`block w-full ${className}`} style={{ height }} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--color-brand-500)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--color-brand-500)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke="var(--color-brand-600)" strokeWidth={1.75} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

/** A headline number with its change from the period before and, optionally, its trend. */
export function Kpi({ label, value, now, prev, trend, foot, href, invert }: {
  label: string; value: string; now?: number; prev?: number; trend?: number[]; foot?: React.ReactNode; href?: string; invert?: boolean;
}) {
  const body = (
    <>
      <div className="truncate px-4 pt-4 text-sm text-slate-500 sm:px-5">{label}</div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 pt-1 sm:px-5">
        <span className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value}</span>
        {now !== undefined && prev !== undefined && <Delta now={now} prev={prev} invert={invert} />}
      </div>
      {trend ? <Sparkline values={trend} className="mb-3 mt-3" height={36} /> : <div className="h-3" />}
      {foot && <div className="mt-auto border-t border-slate-100 px-4 py-2 text-xs text-slate-500 sm:px-5">{foot}</div>}
    </>
  );
  const cls = "card flex flex-col overflow-hidden";
  return href ? <Link href={href} className={`${cls} transition hover:border-brand-500/50`}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** A small headline number for a row of figures. */
export function Stat({ label, value, note }: { label: string; value: string; note?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-xs text-slate-500">{label}</div>
      <div className="text-xl font-semibold tabular-nums">{value}</div>
      {note && <div className="truncate text-xs text-slate-500">{note}</div>}
    </div>
  );
}

/** Label and value pairs, one a line. */
export function DefList({ rows }: { rows: [React.ReactNode, React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-slate-100 text-sm">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0">
          <dt className="text-slate-500">{k}</dt><dd className="text-right font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Horizontal bars for a breakdown, the value beside each; `of` turns values into shares of it. Rows with an address open it. */
export function Bars({ rows, format = fmt, empty = "Nothing yet.", of, max: maxOf }: {
  rows: Row[]; format?: (v: number) => string; empty?: string; of?: number; max?: number;
}) {
  if (!rows.length || rows.every((r) => r.v === 0) && !of) return <p className="py-2 text-sm text-slate-400">{empty}</p>;
  const max = maxOf ?? (of || Math.max(1, ...rows.map((r) => r.v)));
  const total = rows.reduce((a, r) => a + r.v, 0);
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const share = of ? Math.round((r.v / Math.max(1, of)) * 100) : total ? Math.round((r.v / total) * 100) : 0;
        const inner = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate text-slate-700">{r.label}</span>
              <span className="shrink-0 tabular-nums">
                <span className="font-medium">{of ? `${share}%` : format(r.v)}</span>
                {(r.extra || of) && <span className="ml-1.5 text-xs text-slate-400">{of ? `${fmt(r.v)} of ${fmt(of)}` : r.extra}</span>}
              </span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-brand-500 group-hover:bg-brand-600" style={{ width: `${Math.min(100, (r.v / max) * 100)}%` }} />
            </div>
          </>
        );
        const tip = `${r.label}: ${format(r.v)}${!of && format === fmt && total ? ` (${share}% of ${fmt(total)})` : ""}${r.extra ? `, ${r.extra}` : ""}`;
        return <li key={r.label} title={tip}>{r.href ? <Link href={r.href} className="group block">{inner}</Link> : <div className="group">{inner}</div>}</li>;
      })}
    </ul>
  );
}

/** A person's avatar, name and a second line, linking to their page. */
export function PersonLine({ id, name, color, avatar, sub, right }: {
  id: string; name: string; color: string; avatar?: string | null; sub?: React.ReactNode; right?: React.ReactNode;
}) {
  return (
    <Link href={`/admin/people/${id}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-slate-50">
      <Avatar name={name} color={color} src={avatar} size={30} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{name}</div>
        {sub && <div className="truncate text-xs text-slate-500">{sub}</div>}
      </div>
      {right && <div className="shrink-0 text-right text-xs text-slate-500">{right}</div>}
    </Link>
  );
}

/** A plain table for short lists. */
export function SimpleTable({ head, rows, empty = "Nothing yet.", right = [] }: {
  head: string[]; rows: React.ReactNode[][]; empty?: string; right?: number[];
}) {
  if (!rows.length) return <p className="py-2 text-sm text-slate-400">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-slate-500">
          <tr>{head.map((h, i) => <th key={i} className={`whitespace-nowrap pb-2 pr-4 font-medium last:pr-0 ${right.includes(i) ? "text-right" : ""}`}>{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={`py-2 pr-4 last:pr-0 ${right.includes(j) ? "text-right tabular-nums" : ""}`}>{c}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

/** A note under a group of panels. */
export const Footnote = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-slate-400">{children}</p>;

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
      <div className="grid grid-flow-col grid-rows-7 gap-[3px] pb-1" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}
        role="img" aria-label={`${activeDays} active days in the last year`}>
        {cols.flat().map((c) => (
          <span key={c.t} title={c.future ? undefined : `${c.t}: ${fmt(c.v)} ${unit}`}
            className={`aspect-square max-h-4 rounded-[3px] ${c.future ? "opacity-0" : c.v ? steps[Math.min(4, Math.ceil((c.v / max) * 4))] : steps[0]}`} />
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
        <span>{fmt(activeDays)} active days{unit !== "active" ? ` · ${fmt(total)} ${unit} in all` : ""}</span>
        <span className="flex items-center gap-1">Less {steps.map((s) => <span key={s} className={`size-[10px] rounded-[2px] ${s}`} />)} More</span>
      </div>
    </div>
  );
}
