"use client";

import { useState, useTransition } from "react";
import { Globe, Plus, Sigma } from "lucide-react";
import { addMcpServer } from "@/app/actions/mcp";
import { tr } from "@/lib/i18n";

/**
 * Public MCP servers that work without an account, so the board chat can do more in one click. Each is checked when added,
 * like any other server. Addresses from each provider's docs, December 2026.
 */
const SUGGESTED = [
  {
    name: "Web search", by: "Exa", url: "https://mcp.exa.ai/mcp", icon: Globe,
    blurb: "Search the web and read pages: products, suppliers, regulations, precedents.",
  },
  {
    name: "Wolfram", by: "Wolfram", url: "https://agenttools.wolfram.com/mcp", icon: Sigma,
    blurb: "Calculations, unit conversions and data: areas, loads, sun angles, climate.",
  },
];

export function SuggestedServers({ wid, have }: { wid: string; have: string[] }) {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const left = SUGGESTED.filter((s) => !have.includes(s.url));
  if (!left.length) return null;
  const add = (s: (typeof SUGGESTED)[number]) => {
    setMsg(null); setBusy(s.url);
    start(async () => {
      const fd = new FormData();
      fd.set("name", s.name); fd.set("url", s.url);
      try {
        const r = await addMcpServer(wid, undefined, fd);
        setMsg(r?.error ? { ok: false, text: tr(r.error) } : { ok: true, text: r?.ok ? tr(r.ok) : tr("Added {name}.", { name: s.name }) });
      } catch (e) {
        setMsg({ ok: false, text: e instanceof Error ? e.message : tr("Couldn't add it.") });
      } finally {
        setBusy(null);
      }
    });
  };
  return (
    <section className="space-y-2">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-400">{tr("Suggested, no account needed")}</div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {left.map((s) => (
          <li key={s.url} className="card flex items-start gap-3 p-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><s.icon size={18} /></span>
            <div className="min-w-0 flex-1">
              <div className="font-medium">{tr(s.name)} <span className="text-xs font-normal text-slate-500">{tr("by {by}", { by: s.by })}</span></div>
              <p className="text-sm text-slate-600">{tr(s.blurb)}</p>
            </div>
            <button type="button" className="btn-outline shrink-0 px-2.5 py-1 text-sm" disabled={pending} onClick={() => add(s)}>
              <Plus size={14} /> {busy === s.url ? tr("Adding…") : tr("Add")}
            </button>
          </li>
        ))}
      </ul>
      {msg && <p className={`rounded-md px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{msg.text}</p>}
    </section>
  );
}
