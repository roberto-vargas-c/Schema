"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Cable, Check, Copy, LayoutDashboard, RotateCcw, Sparkles } from "lucide-react";
import type { BoardElement } from "@/lib/board/types";
import { textItems, type AiItem, type AiResults } from "./AiPanel";
import { tr, trn } from "@/lib/i18n";

type Turn = { role: "user" | "assistant"; text: string; sources?: string[]; added?: boolean };

const MAX_TURNS = 40;
const ITEM_CHARS = 60_000;
const key = (boardId: string) => `schema-ai-chat:${boardId}`;

/** The board's text for one message: the selection if there is one, else the whole board, kept under the request limit. */
function context(selected: BoardElement[], all: BoardElement[]): { items: AiItem[]; scope: "selection" | "board" } {
  const sel = textItems(selected);
  const scope = sel.length ? "selection" : "board";
  const items: AiItem[] = [];
  let n = 0;
  for (const i of sel.length ? sel : textItems(all)) {
    if (items.length >= 300 || n + i.text.length > ITEM_CHARS) break;
    items.push(i); n += i.text.length;
  }
  return { items, scope };
}

/**
 * A conversation with Claude in the AI panel. Claude sees the selection (or the whole board) with each message and can use
 * the workspace's MCP servers; any reply can be put on the board. The chat is kept for this browser tab.
 */
export function AiChat({ boardId, q, selected, all, mcpServers, mcpHref, onAnswer }: {
  boardId: string; q: string; selected: BoardElement[]; all: BoardElement[];
  mcpServers: string[]; mcpHref: string | null;
  onAnswer: (r: AiResults["ask"]) => void;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const sel = textItems(selected).length;

  useEffect(() => {
    try { const saved = sessionStorage.getItem(key(boardId)); if (saved) setTurns(JSON.parse(saved)); } catch {}
  }, [boardId]);
  useEffect(() => {
    try { sessionStorage.setItem(key(boardId), JSON.stringify(turns)); } catch {}
    end.current?.scrollIntoView({ block: "end" });
  }, [boardId, turns, busy]);

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    const next: Turn[] = [...turns, { role: "user", text: text.trim() }];
    setTurns(next); setDraft(""); setBusy(true); setError(null);
    // Keep the newest turns, starting with a message from the person.
    let sent = next.slice(-MAX_TURNS);
    if (sent[0].role === "assistant") sent = sent.slice(1);
    try {
      const res = await fetch(`/api/boards/${boardId}/ai${q}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "chat", turns: sent.map(({ role, text }) => ({ role, text })), ...context(selected, all) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data.error && tr(data.error)) ?? tr("Something went wrong"));
      setTurns([...next, { role: "assistant", text: data.reply, sources: data.sources }]);
    } catch (e) {
      // Take the message back out so it can be sent again.
      setTurns(turns); setDraft(text);
      setError(e instanceof Error ? e.message : tr("Something went wrong"));
    } finally {
      setBusy(false);
    }
  };

  const addToBoard = (i: number) => {
    const t = turns[i];
    const asked = turns[i - 1]?.text ?? "";
    onAnswer({ question: asked.length > 120 ? `${asked.slice(0, 117)}…` : asked, answer: t.text, sources: t.sources ?? [] });
    setTurns(turns.map((x, j) => (j === i ? { ...x, added: true } : x)));
  };
  const copy = (i: number) => {
    navigator.clipboard.writeText(turns[i].text).then(() => { setCopied(i); setTimeout(() => setCopied(null), 1500); }).catch(() => {});
  };

  const examples = mcpServers.length
    ? [tr("What does {v0} say about this?", { v0: mcpServers[0] }), tr("Summarize the board and list open questions"), tr("Which items need a decision?")]
    : [tr("Summarize the board and list open questions"), tr("What's missing from this brief?"), tr("Which items need a decision?")];

  return (
    <div className="flex min-h-0 flex-1 flex-col text-sm">
      <div className="flex items-start gap-1.5 border-b border-slate-100 px-3 py-2 text-xs text-slate-500">
        <Cable size={13} className="mt-0.5 shrink-0" />
        <span className="min-w-0 flex-1">
          {mcpServers.length ? (
            <>{tr("Can also look things up in {v0}.", { v0: mcpServers.join(", ") })}{" "}{mcpHref && <a href={`${mcpHref}#servers`} className="text-brand-700 underline">{tr("Manage")}</a>}</>
          ) : (
            <>{tr("Reads this board. To let it look things up in other tools too,")}{" "}{mcpHref ? <a href={`${mcpHref}#servers`} className="text-brand-700 underline">{tr("add MCP servers for the chat")}</a> : tr("a workspace admin can add MCP servers for the chat")}.</>
          )}
        </span>
        {turns.length > 0 && (
          <button className="flex shrink-0 items-center gap-1 hover:text-slate-800" disabled={busy} title={tr("Start a new chat")}
            onClick={() => { setTurns([]); setError(null); }}>
            <RotateCcw size={12} />{" "}{tr("New chat")}
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3" aria-live="polite">
        {turns.length === 0 && (
          <div className="space-y-2 text-slate-500">
            <p>{tr("Chat with Claude about this board")}{mcpServers.length ? " " + tr("and what your MCP connections know") : ""}{tr(". It reads the selection, or the whole board when nothing is selected.")}</p>
            <div className="flex flex-col items-start gap-1.5">
              {examples.map((x) => (
                <button key={x} className="rounded-full border border-slate-200 px-2.5 py-1 text-left text-xs text-slate-700 hover:bg-slate-50" onClick={() => send(x)}>{x}</button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) => t.role === "user" ? (
          <div key={i} className="ml-8 whitespace-pre-wrap rounded-2xl rounded-br-sm bg-violet-50 px-3 py-2 text-slate-800">{t.text}</div>
        ) : (
          <div key={i} className="space-y-1.5">
            <div className="flex gap-2">
              <Sparkles size={14} className="mt-1 shrink-0 text-violet-600" />
              <div className="min-w-0 flex-1 whitespace-pre-wrap text-slate-800">{t.text}</div>
            </div>
            <div className="ml-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              {t.sources && t.sources.length > 0 && <span className="flex items-center gap-1"><Cable size={11} /> {t.sources.join(", ")}</span>}
              <button className="flex items-center gap-1 hover:text-slate-800" disabled={t.added} onClick={() => addToBoard(i)}>
                {t.added ? <><Check size={12} />{" "}{tr("On the board")}</> : <><LayoutDashboard size={12} />{" "}{tr("Add to board")}</>}
              </button>
              <button className="flex items-center gap-1 hover:text-slate-800" onClick={() => copy(i)}>
                {copied === i ? <Check size={12} /> : <Copy size={12} />} {copied === i ? tr("Copied") : tr("Copy")}
              </button>
            </div>
          </div>
        ))}
        {busy && <p className="flex items-center gap-2 text-slate-500"><Sparkles size={14} className="animate-pulse text-violet-600" /> {mcpServers.length ? tr("Thinking, and checking your connections…") : tr("Thinking…")}</p>}
        {error && <p className="rounded-md bg-rose-50 px-3 py-2 text-rose-700">{error}</p>}
        <div ref={end} />
      </div>

      <form className="border-t border-slate-100 p-2" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
        <div className="flex items-end gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 focus-within:border-violet-300">
          <textarea className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-1.5 py-1 outline-none placeholder:text-slate-400" rows={1}
            value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={8000} aria-label={tr("Message")}
            placeholder={sel ? trn(sel, "Ask about the selected item…", "Ask about the {n} selected items…") : tr("Ask about this board…")}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }} />
          <button type="submit" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white disabled:opacity-40"
            disabled={busy || !draft.trim()} aria-label={tr("Send")}><ArrowUp size={16} /></button>
        </div>
        <p className="mt-1 px-1 text-[11px] text-slate-400">
          {tr("Messages and the board's text go to Anthropic's Claude")}{mcpServers.length ? tr(", which may pass parts to your MCP servers") : ""}.
        </p>
      </form>
    </div>
  );
}
