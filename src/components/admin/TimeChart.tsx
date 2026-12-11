"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { fmt, niceTicks, pct } from "@/lib/adminFormat";
import { bucketLabel, change, isoDay, nextBucket, shortDay, type Bucket } from "@/lib/adminRange";
import type { Metric } from "@/lib/adminStats";

const H = 220, PAD_L = 40, PAD_B = 22, PAD_T = 8;

/**
 * The stats page's main chart: one metric at a time over the range, a column per day, week or month. Hover or use the arrow keys
 * for a bucket's value (and the same bucket of the period before); click a week or month to zoom into it. "Compare" draws the
 * period before as a dashed line; "Table" lists the numbers.
 */
export function TimeChart({ metrics, bucket, initial = "signups" }: { metrics: Metric[]; bucket: Bucket; initial?: string }) {
  const router = useRouter();
  const [key, setKey] = useState(initial);
  const [compare, setCompare] = useState(false);
  const [asTable, setAsTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [w, setW] = useState(800);
  const box = useRef<HTMLDivElement>(null);
  const m = metrics.find((x) => x.key === key) ?? metrics[0];

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pts = m.points;
  const ticks = useMemo(() => niceTicks(Math.max(...pts.map((p) => Math.max(p.v, compare ? p.prev ?? 0 : 0)), 0)), [pts, compare]);
  const top = ticks[ticks.length - 1] || 1;
  const plotW = w - PAD_L, plotH = H - PAD_B - PAD_T;
  const slot = plotW / Math.max(1, pts.length);
  const gap = slot > 6 ? 2 : slot > 3 ? 1 : 0;
  const y = (v: number) => PAD_T + plotH - (v / top) * plotH;
  const cx = (i: number) => PAD_L + i * slot + slot / 2;
  const labelEvery = Math.max(1, Math.ceil(pts.length / Math.max(2, Math.floor(plotW / 70))));
  const zoomable = bucket !== "day";

  const zoom = (i: number) => {
    if (!zoomable) return;
    const from = new Date(`${pts[i].t}T00:00:00Z`);
    const last = new Date(nextBucket(from, bucket).getTime() - 86400_000);
    const today = isoDay(new Date());
    router.push(`/admin?from=${pts[i].t}&to=${isoDay(last) > today ? today : isoDay(last)}`, { scroll: false });
  };
  const pick = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const i = Math.floor((clientX - r.left - PAD_L) / slot);
    setHover(i >= 0 && i < pts.length ? i : null);
  };
  const c = change(m.total, m.prevTotal);
  const h = hover !== null ? pts[hover] : null;
  const prevPath = compare
    ? pts.map((p, i) => (p.prev === null ? null : `${cx(i)},${y(p.prev)}`)).filter(Boolean).map((s, i) => `${i ? "L" : "M"}${s}`).join(" ")
    : "";

  return (
    <div className="card p-4">
      <div className="-mx-1 mb-3 flex gap-1 overflow-x-auto pb-1" role="tablist" aria-label="Metric">
        {metrics.map((x) => {
          const xc = change(x.total, x.prevTotal);
          return (
            <button key={x.key} type="button" role="tab" aria-selected={x.key === m.key} onClick={() => { setKey(x.key); setHover(null); }}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-left ${x.key === m.key ? "border-brand-600 bg-brand-50" : "border-transparent hover:bg-slate-50"}`}>
              <div className="whitespace-nowrap text-xs text-slate-500">{x.label}</div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-lg font-semibold tabular-nums">{fmt(x.total)}</span>
                <span className={`text-xs tabular-nums ${xc === null || xc >= 0 ? "text-brand-700" : "text-rose-600"}`}>{pct(xc, x.total)}</span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="text-slate-600">
          <span className="font-medium text-slate-900">{fmt(m.total)}</span> {m.unit}
          {m.key === "active" ? " (different people across the range)" : ""}
          {" · "}{fmt(m.prevTotal)} in the period before{c !== null ? ` (${pct(c, m.total)})` : ""}
        </div>
        <div className="flex gap-3 text-xs">
          <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} /> Compare with the period before</label>
          <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" checked={asTable} onChange={(e) => setAsTable(e.target.checked)} /> Table</label>
        </div>
      </div>

      {asTable ? (
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white text-left text-xs text-slate-500"><tr><th className="py-1">{bucket === "day" ? "Day" : bucket === "week" ? "Week" : "Month"}</th><th className="text-right">{m.label}</th><th className="text-right">Period before</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {[...pts].reverse().map((p) => (
                <tr key={p.t}><td className="py-1">{bucketLabel(p.t, bucket)}</td><td className="text-right tabular-nums">{fmt(p.v)}</td><td className="text-right tabular-nums text-slate-500">{p.prev === null ? "–" : fmt(p.prev)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={box} className="relative select-none outline-none focus-visible:ring-2 focus-visible:ring-brand-500" tabIndex={0}
          aria-label={`${m.label}, ${fmt(m.total)} ${m.unit}. Use the arrow keys to read each ${bucket}.`}
          onMouseMove={(e) => pick(e.clientX)} onMouseLeave={() => setHover(null)}
          onClick={(e) => { pick(e.clientX); const r = box.current!.getBoundingClientRect(); const i = Math.floor((e.clientX - r.left - PAD_L) / slot); if (i >= 0 && i < pts.length) zoom(i); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              setHover((i) => Math.min(pts.length - 1, Math.max(0, (i ?? (e.key === "ArrowRight" ? -1 : pts.length)) + (e.key === "ArrowRight" ? 1 : -1))));
            } else if (e.key === "Enter" && hover !== null) zoom(hover);
            else if (e.key === "Escape") setHover(null);
          }}>
          <svg width={w} height={H} className={`block ${zoomable ? "cursor-zoom-in" : ""}`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD_L} x2={w} y1={y(t)} y2={y(t)} className="stroke-slate-200" strokeWidth={1} strokeDasharray={t ? "2 3" : undefined} />
                <text x={PAD_L - 6} y={y(t) + 4} textAnchor="end" fontSize={11} className="fill-slate-500 tabular-nums">{fmt(t)}</text>
              </g>
            ))}
            {pts.map((p, i) => {
              const hgt = p.v ? Math.max(2, (p.v / top) * plotH) : 0;
              return (
                <rect key={p.t} x={PAD_L + i * slot + gap / 2} y={y(0) - hgt} width={Math.max(1, slot - gap)} height={hgt} rx={Math.min(4, (slot - gap) / 2)}
                  className={hover === null || hover === i ? "fill-brand-600" : "fill-brand-600/45"} />
              );
            })}
            {prevPath && <path d={prevPath} fill="none" strokeWidth={2} strokeDasharray="5 4" className="stroke-slate-500" />}
            {h && <line x1={cx(hover!)} x2={cx(hover!)} y1={PAD_T} y2={y(0)} className="stroke-slate-400" strokeWidth={1} />}
            {pts.map((p, i) => (i % labelEvery === 0 || i === pts.length - 1) && (i === pts.length - 1 || pts.length - 1 - i >= labelEvery / 2) ? (
              <text key={p.t} x={i === pts.length - 1 ? w - 2 : cx(i)} y={H - 6} textAnchor={i === pts.length - 1 ? "end" : "middle"} fontSize={11} className="fill-slate-500">
                {bucket === "month" ? new Date(`${p.t}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" }) : shortDay(new Date(`${p.t}T00:00:00Z`), false)}
              </text>
            ) : null)}
          </svg>
          {h && (
            <div className="pointer-events-none absolute top-1 z-10 min-w-40 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
              style={cx(hover!) > w / 2 ? { right: w - cx(hover!) + 10 } : { left: cx(hover!) + 10 }}>
              <div className="font-medium">{bucketLabel(h.t, bucket)}</div>
              <div className="mt-1 flex justify-between gap-4"><span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-brand-600" />{m.label}</span><span className="font-semibold tabular-nums">{fmt(h.v)}</span></div>
              {h.prev !== null && (
                <div className="flex justify-between gap-4 text-slate-500"><span className="flex items-center gap-1.5"><span className="h-0 w-2 border-t-2 border-dashed border-slate-500" />Period before</span><span className="tabular-nums">{fmt(h.prev)}</span></div>
              )}
              {zoomable && <div className="mt-1 text-slate-400">Click to zoom in</div>}
            </div>
          )}
        </div>
      )}
      {compare && !asTable && (
        <div className="mt-2 flex gap-4 text-xs text-slate-500">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-brand-600" />This period</span>
          <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-slate-500" />Period before</span>
        </div>
      )}
    </div>
  );
}
