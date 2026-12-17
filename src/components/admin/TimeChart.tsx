"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { fmt, niceTicks } from "@/lib/adminFormat";
import { bucketLabel, isoDay, nextBucket, shortDay, type Bucket } from "@/lib/adminRange";
import type { Metric } from "@/lib/adminStats";
import { Delta } from "./ui";

const H = 260, PAD_L = 36, PAD_R = 8, PAD_B = 24, PAD_T = 12;

/**
 * The stats page's main chart: one metric at a time over the range, as an area, a point per day, week or month. Hover or use the
 * arrow keys for a point's value (and the same point of the period before); click a week or month to zoom into it. "Compare"
 * draws the period before as a dashed line; "Table" lists the numbers.
 */
export function TimeChart({ metrics, bucket, initial = "signups" }: { metrics: Metric[]; bucket: Bucket; initial?: string }) {
  const router = useRouter();
  const [key, setKey] = useState(initial);
  const [compare, setCompare] = useState(true);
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
  }, [asTable]);

  const pts = m.points;
  const ticks = useMemo(() => niceTicks(Math.max(...pts.map((p) => Math.max(p.v, compare ? p.prev ?? 0 : 0)), 0)), [pts, compare]);
  const top = ticks[ticks.length - 1] || 1;
  const plotW = w - PAD_L - PAD_R, plotH = H - PAD_B - PAD_T;
  // Up to 60 points read best as columns (the period before as a pale column behind each); more as an area.
  const bars = pts.length <= 60;
  const slot = plotW / Math.max(1, pts.length);
  const x = (i: number) => (bars ? PAD_L + slot * (i + 0.5) : PAD_L + (pts.length < 2 ? plotW / 2 : (i / (pts.length - 1)) * plotW));
  const bw = Math.max(2, Math.min(28, slot * 0.62));
  const y = (v: number) => PAD_T + plotH - (v / top) * plotH;
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const area = pts.length ? `${line} L${x(pts.length - 1)},${y(0)} L${x(0)},${y(0)} Z` : "";
  const prevLine = compare
    ? pts.map((p, i) => (p.prev === null ? null : `${x(i).toFixed(1)},${y(p.prev).toFixed(1)}`)).filter(Boolean).map((s, i) => `${i ? "L" : "M"}${s}`).join(" ")
    : "";
  const labelEvery = Math.max(1, Math.ceil(pts.length / Math.max(2, Math.floor(plotW / 80))));
  const zoomable = bucket !== "day";

  const indexAt = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !pts.length) return null;
    const f = (clientX - r.left - PAD_L) / plotW;
    const i = bars ? Math.floor(f * pts.length) : Math.round(f * (pts.length - 1));
    return Math.min(pts.length - 1, Math.max(0, i));
  };
  const zoom = (i: number) => {
    if (!zoomable) return;
    const from = new Date(`${pts[i].t}T00:00:00Z`);
    const last = isoDay(new Date(nextBucket(from, bucket).getTime() - 86400_000));
    const today = isoDay(new Date());
    router.push(`/admin?from=${pts[i].t}&to=${last > today ? today : last}`, { scroll: false });
  };
  const h = hover !== null ? pts[hover] : null;

  return (
    <section className="card min-w-0 overflow-hidden">
      <div className="flex gap-1.5 overflow-x-auto border-b border-slate-100 px-4 py-3 sm:flex-wrap" role="tablist" aria-label="Metric">
        {metrics.map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={x.key === m.key} onClick={() => { setKey(x.key); setHover(null); }}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${x.key === m.key ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
            {x.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3 px-5 pt-4">
        <div>
          <div className="text-sm text-slate-500">{m.label}{m.key === "active" ? " (different people)" : ""}</div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-3xl font-semibold tracking-tight tabular-nums">{fmt(m.total)}</span>
            <Delta now={m.total} prev={m.prevTotal} invert={m.key === "errors"} />
            <span className="text-xs text-slate-400">vs {fmt(m.prevTotal)} the period before</span>
          </div>
        </div>
        <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 text-xs">
          <button type="button" aria-pressed={compare} onClick={() => setCompare((c) => !c)}
            className={`rounded-md px-2.5 py-1 ${compare ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-500"}`}>Compare</button>
          <button type="button" aria-pressed={asTable} onClick={() => setAsTable((t) => !t)}
            className={`rounded-md px-2.5 py-1 ${asTable ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-500"}`}>Table</button>
        </div>
      </div>

      {asTable ? (
        <div className="max-h-[260px] overflow-y-auto px-5 pb-4 pt-3">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white text-left text-xs text-slate-500"><tr><th className="py-1 font-medium">{bucket === "day" ? "Day" : bucket === "week" ? "Week" : "Month"}</th><th className="text-right font-medium">{m.label}</th><th className="text-right font-medium">Period before</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {[...pts].reverse().map((p) => (
                <tr key={p.t}><td className="py-1.5">{bucketLabel(p.t, bucket)}</td><td className="text-right tabular-nums">{fmt(p.v)}</td><td className="text-right tabular-nums text-slate-400">{p.prev === null ? "–" : fmt(p.prev)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={box} className={`relative mx-2 mb-2 mt-1 min-w-0 overflow-hidden select-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${zoomable ? "cursor-zoom-in" : ""}`} tabIndex={0}
          aria-label={`${m.label}, ${fmt(m.total)} ${m.unit}. Use the arrow keys to read each ${bucket}.`}
          onMouseMove={(e) => setHover(indexAt(e.clientX))} onMouseLeave={() => setHover(null)}
          onClick={(e) => { const i = indexAt(e.clientX); if (i !== null) zoom(i); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              const d = e.key === "ArrowRight" ? 1 : -1;
              setHover((i) => Math.min(pts.length - 1, Math.max(0, (i ?? (d > 0 ? -1 : pts.length)) + d)));
            } else if (e.key === "Enter" && hover !== null) zoom(hover);
            else if (e.key === "Escape") setHover(null);
          }}>
          <svg width={w} height={H} className="block">
            <defs>
              <linearGradient id="admin-area" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--color-brand-500)" stopOpacity="0.25" />
                <stop offset="100%" stopColor="var(--color-brand-500)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD_L} x2={w - PAD_R} y1={y(t)} y2={y(t)} className="stroke-slate-100" strokeWidth={1} />
                <text x={PAD_L - 8} y={y(t) + 4} textAnchor="end" fontSize={11} className="fill-slate-400 tabular-nums">{fmt(t)}</text>
              </g>
            ))}
            {bars ? (
              <>
                {hover !== null && <rect x={x(hover) - slot / 2} y={PAD_T} width={slot} height={plotH} className="fill-slate-100" rx={4} />}
                {compare && pts.map((p, i) => p.prev ? (
                  <rect key={`p${p.t}`} x={x(i) - bw / 2 - Math.min(4, bw * 0.2)} y={y(p.prev)} width={bw} height={y(0) - y(p.prev)} rx={Math.min(4, bw / 2)} className="fill-slate-200" />
                ) : null)}
                {pts.map((p, i) => p.v ? (
                  <rect key={p.t} x={x(i) - bw / 2 + (compare ? Math.min(4, bw * 0.2) : 0)} y={y(p.v)} width={bw} height={Math.max(2, y(0) - y(p.v))} rx={Math.min(4, bw / 2)}
                    className={hover === null || hover === i ? "fill-brand-600" : "fill-brand-500/70"} />
                ) : null)}
                <line x1={PAD_L} x2={w - PAD_R} y1={y(0)} y2={y(0)} className="stroke-slate-200" strokeWidth={1} />
              </>
            ) : (
              <>
                {prevLine && <path d={prevLine} fill="none" strokeWidth={1.5} strokeDasharray="4 4" className="stroke-slate-400" />}
                <path d={area} fill="url(#admin-area)" />
                <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-brand-600" />
              </>
            )}
            {h && !bars && (
              <>
                <line x1={x(hover!)} x2={x(hover!)} y1={PAD_T} y2={y(0)} className="stroke-slate-300" strokeWidth={1} />
                {h.prev !== null && compare && <circle cx={x(hover!)} cy={y(h.prev)} r={3.5} className="fill-white stroke-slate-400" strokeWidth={1.5} />}
                <circle cx={x(hover!)} cy={y(h.v)} r={4.5} className="fill-white stroke-brand-600" strokeWidth={2} />
              </>
            )}
            {pts.map((p, i) => {
              const last = i === pts.length - 1;
              if (!(i % labelEvery === 0 || last) || (!last && pts.length - 1 - i < labelEvery / 2)) return null;
              const d = new Date(`${p.t}T00:00:00Z`);
              return (
                <text key={p.t} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : last ? "end" : "middle"} fontSize={11} className="fill-slate-400">
                  {bucket === "month" ? d.toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" }) : shortDay(d, false)}
                </text>
              );
            })}
          </svg>
          {h && (
            <div className="pointer-events-none absolute top-2 z-10 min-w-44 admin-tip rounded-lg bg-slate-900 px-3 py-2 text-xs text-white shadow-lg"
              style={x(hover!) > w / 2 ? { right: w - x(hover!) + 12 } : { left: x(hover!) + 12 }}>
              <div className="text-slate-300">{bucketLabel(h.t, bucket)}</div>
              <div className="mt-1 flex justify-between gap-4"><span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-brand-500" />{m.label}</span><span className="font-semibold tabular-nums">{fmt(h.v)}</span></div>
              {h.prev !== null && compare && (
                <div className="flex justify-between gap-4 text-slate-300"><span className="flex items-center gap-1.5">{bars ? <span className="size-2 rounded-full bg-slate-400" /> : <span className="w-2 border-t border-dashed border-slate-300" />}Period before</span><span className="tabular-nums">{fmt(h.prev)}</span></div>
              )}
              {zoomable && <div className="mt-1 text-slate-400">Click to zoom in</div>}
            </div>
          )}
        </div>
      )}
      {compare && !asTable && (
        <div className="flex gap-4 px-5 pb-4 text-xs text-slate-500">
          {bars ? (
            <>
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-brand-600" />This period</span>
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-slate-200" />Period before</span>
            </>
          ) : (
            <>
              <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-brand-600" />This period</span>
              <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-slate-400" />Period before</span>
            </>
          )}
        </div>
      )}
    </section>
  );
}
