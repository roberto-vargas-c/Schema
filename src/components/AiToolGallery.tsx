"use client";

import { useEffect, useState } from "react";
import { Check, ChevronRight, Copy, ExternalLink, X } from "lucide-react";
import { MCP_CLIENT_GUIDES, type ClientStep, type McpClientGuide } from "@/lib/mcpServer/clients";
import { tr } from "@/lib/i18n";

/** Cards for the AI tools that can connect to Schema's MCP server; a card opens that tool's setup steps. */
export function AiToolGallery({ serverUrl }: { serverUrl: string }) {
  const [open, setOpen] = useState<McpClientGuide | null>(null);
  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {MCP_CLIENT_GUIDES.map((g) => (
          <li key={g.id}>
            <button type="button" onClick={() => setOpen(g)}
              className="group flex h-full w-full flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-brand-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
              <div className="flex items-center gap-3">
                <Mark g={g} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{g.name}</div>
                  <div className="truncate text-xs text-slate-500">{g.by}</div>
                </div>
                <ChevronRight size={16} className="shrink-0 text-slate-300 group-hover:text-brand-500" />
              </div>
              <p className="text-sm text-slate-600">{g.blurb}</p>
            </button>
          </li>
        ))}
      </ul>
      {open && <GuideDialog g={open} serverUrl={serverUrl} onClose={() => setOpen(null)} />}
    </>
  );
}

function Mark({ g, big }: { g: McpClientGuide; big?: boolean }) {
  return (
    <span aria-hidden style={{ background: g.color }}
      className={`flex shrink-0 items-center justify-center rounded-lg font-semibold text-white ${big ? "h-12 w-12 text-base" : "h-10 w-10 text-sm"}`}>
      {g.mark}
    </span>
  );
}

function GuideDialog({ g, serverUrl, onClose }: { g: McpClientGuide; serverUrl: string; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const fill = (s: string) => s.split("{url}").join(serverUrl);
  // Number the instructions; a code block belongs to the instruction before it.
  const groups: { text: string; code: { code: string; label?: string }[] }[] = [];
  g.steps.forEach((s: ClientStep) => {
    if (typeof s === "string") groups.push({ text: s, code: [] });
    else if (groups.length) groups[groups.length - 1].code.push(s);
    else groups.push({ text: "", code: [s] });
  });
  return (
    <div className="m-scrim fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="ai-tool-title" onClick={(e) => e.stopPropagation()}
        className="card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-b-none p-6 sm:rounded-b-xl">
        <div className="flex items-start gap-3">
          <Mark g={g} big />
          <div className="min-w-0 flex-1">
            <h2 id="ai-tool-title" className="text-lg font-semibold">{tr("Connect {name}", { name: g.name })}</h2>
            <p className="text-xs text-slate-500">{g.by}</p>
          </div>
          <button type="button" className="btn-ghost p-1" onClick={onClose} aria-label={tr("Close")}><X size={18} /></button>
        </div>
        <p className="mt-4 text-sm text-slate-700">{g.blurb}</p>
        <ol className="mt-4 space-y-3">
          {groups.map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">{i + 1}</span>
              <div className="min-w-0 flex-1 space-y-2 text-sm text-slate-700">
                {step.text && <p>{step.text}</p>}
                {step.code.map((c, j) => <CodeBlock key={j} code={fill(c.code)} label={c.label} />)}
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-xs text-slate-500">
          {tr("It acts as you, so it reaches the same boards you do. You can disconnect it below at any time.")}
        </p>
        {g.docs && (
          <a href={g.docs} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm text-brand-700 hover:underline">
            {tr("{name} help", { name: g.name })}{" "}<ExternalLink size={13} />
          </a>
        )}
      </div>
    </div>
  );
}

function CodeBlock({ code, label }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
  };
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-1 text-xs text-slate-500">
        <span className="font-mono">{label ?? ""}</span>
        <button type="button" className="flex items-center gap-1 hover:text-slate-800" onClick={copy}>
          {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? tr("Copied") : tr("Copy")}
        </button>
      </div>
      <pre className="overflow-x-auto px-3 py-2 font-mono text-xs text-slate-800"><code>{code}</code></pre>
    </div>
  );
}
