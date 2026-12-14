"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Download, Search } from "lucide-react";
import { fmt, toCsv } from "@/lib/adminFormat";

export type Column<T> = {
  key: string;
  label: string;
  /** What the column sorts by and exports. */
  value: (row: T) => string | number | null;
  render?: (row: T) => React.ReactNode;
  align?: "right";
  /** The first click sorts this way: numbers and dates usually biggest/newest first. */
  firstDesc?: boolean;
};

export type Filter<T> = { key: string; label: string; test: (row: T) => boolean };

/**
 * A table the stats page can search, filter, sort and page through in the browser, and export as CSV. A row opens `href(row)`.
 */
export function DataTable<T extends { id: string }>({ rows, columns, search, filters = [], href, initialSort, pageSize = 25, csvName, noun }: {
  rows: T[];
  columns: Column<T>[];
  search: (row: T) => string;
  filters?: Filter<T>[];
  href?: (row: T) => string;
  initialSort: { key: string; desc: boolean };
  pageSize?: number;
  csvName: string;
  noun: [string, string];
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState(initialSort);
  const [page, setPage] = useState(0);

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const f = filters.find((x) => x.key === filter);
    const col = columns.find((c) => c.key === sort.key) ?? columns[0];
    const out = rows.filter((r) => (!f || f.test(r)) && (!words.length || words.every((w) => search(r).toLowerCase().includes(w))));
    return out.sort((a, b) => {
      const x = col.value(a), y = col.value(b);
      if (x === y) return 0;
      if (x === null) return 1; // empty values last, whichever way
      if (y === null) return -1;
      const d = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return sort.desc ? -d : d;
    });
  }, [rows, q, filter, sort, columns, filters, search]);

  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const p = Math.min(page, pages - 1);
  const slice = shown.slice(p * pageSize, (p + 1) * pageSize);

  const download = () => {
    const csv = toCsv(columns.map((c) => c.label), shown.map((r) => columns.map((c) => c.value(r))));
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${csvName}-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="overflow-hidden rounded-b-xl">
      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        <label className="relative min-w-[12rem] flex-1">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input py-1.5 pl-8" placeholder={`Search ${noun[1]}`} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        </label>
        {filters.length > 0 && (
          <div className="flex flex-wrap gap-1 text-sm" role="group" aria-label="Filter">
            {[{ key: "all", label: "All" }, ...filters].map((f) => (
              <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => { setFilter(f.key); setPage(0); }}
                className={`rounded-full border px-2.5 py-0.5 ${filter === f.key ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                {f.label}
                <span className="ml-1 text-xs text-slate-400">{fmt(f.key === "all" ? rows.length : rows.filter((r) => (f as Filter<T>).test(r)).length)}</span>
              </button>
            ))}
          </div>
        )}
        <button type="button" className="btn-outline py-1 text-sm" onClick={download}><Download size={14} /> CSV</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={`whitespace-nowrap px-3 py-2 font-medium first:pl-5 last:pr-5 ${c.align === "right" ? "text-right" : ""}`}
                  aria-sort={sort.key === c.key ? (sort.desc ? "descending" : "ascending") : undefined}>
                  <button type="button" className="inline-flex items-center gap-0.5 hover:text-slate-900"
                    onClick={() => { setSort((s) => (s.key === c.key ? { key: c.key, desc: !s.desc } : { key: c.key, desc: !!c.firstDesc })); setPage(0); }}>
                    {c.label}
                    {sort.key === c.key && (sort.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {slice.map((r) => (
              <tr key={r.id} className={href ? "cursor-pointer hover:bg-slate-50" : ""} onClick={href ? () => router.push(href(r)) : undefined}
                tabIndex={href ? 0 : undefined} onKeyDown={href ? (e) => { if (e.key === "Enter") router.push(href(r)); } : undefined}>
                {columns.map((c) => (
                  <td key={c.key} className={`whitespace-nowrap px-3 py-2 first:pl-5 last:pr-5 ${c.align === "right" ? "text-right tabular-nums" : ""}`}>
                    {c.render ? c.render(r) : c.value(r) ?? "–"}
                  </td>
                ))}
              </tr>
            ))}
            {slice.length === 0 && <tr><td colSpan={columns.length} className="px-3 py-6 text-center text-slate-500">No {noun[1]} match.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between border-t border-slate-200 px-5 py-2.5 text-xs text-slate-500">
        <span>{fmt(shown.length)} {shown.length === 1 ? noun[0] : noun[1]}{shown.length !== rows.length ? ` of ${fmt(rows.length)}` : ""}</span>
        {pages > 1 && (
          <span className="flex items-center gap-2">
            <button type="button" className="btn-ghost px-2 py-0.5" disabled={p === 0} onClick={() => setPage(p - 1)}>Previous</button>
            Page {p + 1} of {pages}
            <button type="button" className="btn-ghost px-2 py-0.5" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>Next</button>
          </span>
        )}
      </div>
    </div>
  );
}
