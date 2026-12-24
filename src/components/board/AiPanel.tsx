"use client";

import { cellLine } from "@/lib/board/table";
import { shownCells } from "@/lib/board/tableFormulas";
import { useState } from "react";
import { Sparkles, X, LayoutGrid, FileText, Lightbulb, Workflow, Network, Presentation } from "lucide-react";
import { itemColor } from "@/lib/board/itemStyle";
import { AiChat } from "./AiChat";
import type { BoardElement } from "@/lib/board/types";
import { tr, trj, trn } from "@/lib/i18n";

/** A board item for an AI request: its text, with its type and color so the chat can sort and group by them. */
export type AiItem = { id: string; text: string; type?: string; color?: string };
type Node = { id: string; label: string; kind: "start_end" | "step" | "decision" | "data"; parent: string };
export type AiResults = {
  cluster: { clusters: { title: string; ids: string[] }[] };
  summarize: { title: string; points: string[]; next_steps: string[] };
  ideas: { ideas: string[] };
  diagram: { nodes: Node[]; edges: { from: string; to: string; label: string }[] };
  ask: { question: string; answer: string; sources: string[] };
};

/** Board items whose text the AI can work with. */
export function textItems(els: BoardElement[]): AiItem[] {
  return els
    .filter((e) => e.type !== "connector" && e.type !== "frame" && e.type !== "image" && !e.privateOwner)
    .map((e) => ({ id: e.id, type: e.type, color: itemColor(e) || undefined, text: (e.type === "table" ? shownCells((e as unknown as { cells: string[][] }).cells).map((r) => r.map(cellLine).join(" | ")).join("\n") : e.text ?? "").trim() }))
    .filter((i) => i.text);
}

export function AiPanel({
  enabled, boardId, q, selected, all, pdf, web, mcpServers, mcpHref, onCluster, onSummary, onIdeas, onDiagram, onAnswer, onPlaced, onWidgets, onDeck, onClose,
}: {
  /** The PDF that is selected, if one is: Summarize reads it (and Create a presentation uses it). */
  pdf?: { name: string; busy: boolean; onSummarize: () => void };
  /** Opens "Create a presentation with AI". */
  onDeck: () => void;
  enabled: boolean; boardId: string; q: string; selected: BoardElement[]; all: BoardElement[];
  /** The workspace's MCP servers Ask can use, and the page that manages them (null for guests). */
  mcpServers: string[]; mcpHref: string | null;
  /** The chat can search the web. */
  web?: boolean;
  onAnswer: (r: AiResults["ask"]) => void;
  /** The chat put something on the board at this point. */
  onPlaced: (at: { x: number; y: number }) => void;
  onWidgets?: (widgets: { id: string; key: string }[]) => void;
  onCluster: (r: AiResults["cluster"]) => void; onSummary: (r: AiResults["summarize"]) => void;
  onIdeas: (r: AiResults["ideas"]) => void; onDiagram: (r: AiResults["diagram"], kind: "flowchart" | "mindmap") => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [topic, setTopic] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<"flowchart" | "mindmap">("flowchart");
  const [tab, setTab] = useState<"chat" | "tools">("chat");
  const sel = textItems(selected);

  const call = async <K extends keyof AiResults>(action: K, payload: Record<string, unknown>, done: (r: AiResults[K]) => void) => {
    setBusy(action); setError(null);
    try {
      const res = await fetch(`/api/boards/${boardId}/ai${q}`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ...payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data.error && tr(data.error)) ?? tr("Something went wrong"));
      done(data as AiResults[K]);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Something went wrong"));
    } finally {
      setBusy(null);
    }
  };
  const working = (k: string, label: string) => (busy === k ? tr("Thinking…") : label);

  return (
    <aside className={`m-panel absolute right-3 top-16 z-20 flex max-h-[calc(100%-5rem)] ${tab === "chat" ? "h-[calc(100%-5rem)] w-96" : "w-80"} max-w-[calc(100vw-24px)] flex-col rounded-xl border border-slate-200 bg-white shadow-xl`}>
      <div className="flex items-center gap-2 border-b border-slate-100 p-2 pl-3">
        <h2 className="flex items-center gap-2 font-semibold"><Sparkles size={16} className="text-violet-600" /> AI</h2>
        <div className="ml-1 flex flex-1 gap-0.5 rounded-lg bg-slate-100 p-0.5 text-sm" role="tablist">
          {([["chat", tr("Chat")], ["tools", tr("Tools")]] as const).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`flex-1 rounded-md py-1 ${tab === k ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}>{label}</button>
          ))}
        </div>
        <button className="btn-ghost p-1" onClick={onClose} aria-label={tr("Close")}><X size={16} /></button>
      </div>
      {!enabled ? (
        <p className="p-4 text-sm text-slate-600">{trj("AI isn't set up on this server yet. An admin needs to add an Anthropic API key ({key}).", { key: <code>ANTHROPIC_API_KEY</code> })}</p>
      ) : tab === "chat" ? (
        <AiChat boardId={boardId} q={q} selected={selected} all={all} web={!!web} mcpServers={mcpServers} mcpHref={mcpHref} onAnswer={onAnswer} onPlaced={onPlaced} onWidgets={onWidgets} />
      ) : (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 text-sm">
          <section className="space-y-2">
            <div className="text-xs font-medium uppercase tracking-wide text-slate-400">
              {trn(sel.length, "Selection · {n} item with text", "Selection · {n} items with text")}
            </div>
            {pdf && (
              <div className="space-y-2 rounded-lg bg-violet-50 p-2">
                <p className="text-slate-700">{tr("“{name}” is selected. Claude can read the PDF and write a summary next to it.", { name: pdf.name })}</p>
                <button className="btn-outline w-full bg-white" disabled={!!busy || pdf.busy} onClick={pdf.onSummarize}>
                  <FileText size={15} /> {pdf.busy ? tr("Reading the PDF…") : tr("Summarize the PDF")}
                </button>
              </div>
            )}
            {sel.length === 0 && !pdf && <p className="text-slate-500">{tr("Select sticky notes or other items on the board to group or summarize them.")}</p>}
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-outline justify-start" disabled={!!busy || sel.length < 2}
                title={tr("Sort the selected notes into themes, each in its own frame")}
                onClick={() => call("cluster", { items: sel }, onCluster)}>
                <LayoutGrid size={15} /> {working("cluster", tr("Group by theme"))}
              </button>
              <button className="btn-outline justify-start" disabled={!!busy || sel.length < 1}
                title={tr("Write a summary of the selection next to it")}
                onClick={() => call("summarize", { items: sel }, onSummary)}>
                <FileText size={15} /> {working("summarize", tr("Summarize"))}
              </button>
            </div>
          </section>

          <section className="space-y-2 border-t border-slate-100 pt-3">
            <div className="text-xs font-medium uppercase tracking-wide text-slate-400">{tr("Presentation")}</div>
            <p className="text-slate-500">{pdf ? tr("Turn the selected PDF into slides you can edit and present.") : tr("Summarize the board, or what you selected, into slides you can edit and present.")}</p>
            <button className="btn-outline w-full" disabled={!!busy} onClick={onDeck}><Presentation size={15} /> {tr("Create a presentation…")}</button>
          </section>

          <section className="space-y-2 border-t border-slate-100 pt-3">
            <div className="text-xs font-medium uppercase tracking-wide text-slate-400">{tr("Ideas")}</div>
            <input className="input py-1.5" value={topic} onChange={(e) => setTopic(e.target.value)}
              placeholder={sel.length === 1 ? tr("More like “{v0}”", { v0: sel[0].text.slice(0, 40) }) : tr("e.g. Ways to bring daylight into the basement")} />
            <button className="btn-outline w-full" disabled={!!busy || (!topic.trim() && sel.length !== 1)}
              onClick={() => call("ideas", { topic: topic.trim() || sel[0].text, items: (sel.length ? sel : textItems(all)).slice(0, 300) }, onIdeas)}>
              <Lightbulb size={15} /> {working("ideas", tr("Add idea notes"))}
            </button>
          </section>

          <section className="space-y-2 border-t border-slate-100 pt-3">
            <div className="text-xs font-medium uppercase tracking-wide text-slate-400">{tr("Diagram from text")}</div>
            <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5">
              {([["flowchart", tr("Flowchart"), Workflow], ["mindmap", tr("Mind map"), Network]] as const).map(([k, label, Icon]) => (
                <button key={k} className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1 ${kind === k ? "bg-white shadow-sm" : "text-slate-600"}`}
                  onClick={() => setKind(k)}><Icon size={14} /> {label}</button>
              ))}
            </div>
            <textarea className="input min-h-24 resize-y py-1.5" value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder={kind === "flowchart" ? tr("e.g. Building permit process: prepare drawings, submit, city review, corrections if rejected, permit issued") : tr("e.g. Brief for a family house: rooms, materials, budget, site constraints")} />
            <button className="btn-primary w-full" disabled={!!busy || description.trim().length < 3}
              onClick={() => call("diagram", { description, kind }, (r) => onDiagram(r, kind))}>
              <Sparkles size={15} /> {working("diagram", kind === "flowchart" ? tr("Create flowchart") : tr("Create mind map"))}
            </button>
          </section>

          {error && <p className="rounded-md bg-rose-50 px-3 py-2 text-rose-700">{error}</p>}
          <p className="text-xs text-slate-400">{tr("The text of the items you use is sent to Anthropic's Claude. Results are added to the board, and Undo removes them.")}</p>
        </div>
      )}
    </aside>
  );
}
