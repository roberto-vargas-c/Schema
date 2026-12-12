"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { RANGE_PRESETS, rangeQuery, type RangeKey } from "@/lib/adminRange";

/**
 * The time range of the stats page: preset buttons and a custom from–to. Changing it reloads the page's data for that range
 * (the address keeps it, so a range can be bookmarked or shared with yourself).
 */
export function RangePicker({ current, from, to }: { current: RangeKey; from: string; to: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [custom, setCustom] = useState(current === "custom");
  const [f, setF] = useState(from), [t, setT] = useState(to);
  const go = (q: string) => start(() => router.push(`/admin${q === "?" ? "" : q}`, { scroll: false }));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-sm">
      <div className="flex max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label="Time range">
        {RANGE_PRESETS.map((p) => (
          <button key={p.key} type="button" aria-pressed={current === p.key}
            className={`whitespace-nowrap rounded-md px-2.5 py-1 ${current === p.key ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}
            onClick={() => { setCustom(false); go(rangeQuery({ key: p.key })); }}>
            {p.label}
          </button>
        ))}
        <button type="button" aria-pressed={current === "custom"}
          className={`whitespace-nowrap rounded-md px-2.5 py-1 ${current === "custom" ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}
          onClick={() => setCustom((c) => !c)}>
          Custom
        </button>
      </div>
      {custom && (
        <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); if (f && t && f <= t) go(rangeQuery({ key: "custom", from: f, to: t })); }}>
          <input type="date" aria-label="From" className="input w-auto py-1" value={f} max={t || today} onChange={(e) => setF(e.target.value)} />
          <span className="text-slate-400">–</span>
          <input type="date" aria-label="To" className="input w-auto py-1" value={t} min={f} max={today} onChange={(e) => setT(e.target.value)} />
          <button className="btn-primary py-1" disabled={!f || !t || f > t}>Apply</button>
        </form>
      )}
      {pending && <Loader2 size={16} className="animate-spin text-slate-400" aria-label="Loading" />}
    </div>
  );
}
