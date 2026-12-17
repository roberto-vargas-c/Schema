"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Cable, CalendarCheck, Check, ChevronDown, Copy, Globe, LayoutDashboard, Network, Palette, PenLine, Presentation, RotateCcw, Search, Sparkles, StickyNote, Table2, Users, type LucideIcon } from "lucide-react";
import type { BoardElement } from "@/lib/board/types";
import { textItems, type AiItem, type AiResults } from "./AiPanel";
import { ChatStreamError, readChatStream, stepLabel } from "@/lib/board/chatTools";
import { AI_ROLES, DEFAULT_ROLE, aiRole, type RoleId } from "@/lib/board/aiRoles";
import { cleanSources, siteOf, sourceLines, type WebSource } from "@/lib/board/research";
import { tr, trn } from "@/lib/i18n";

type Turn = {
  role: "user" | "assistant"; text: string; sources?: string[]; added?: boolean;
  /** What Claude did on the board while answering (the tools' names, in English), and what this reply was turned into since. */
  actions?: string[]; made?: ("table" | "notes")[];
  /** The web pages the reply drew on. */
  links?: WebSource[];
  /** The role Claude answered in, when it wasn't the general assistant. */
  as?: RoleId;
};

const ROLE_ICONS: Record<RoleId, LucideIcon> = {
  assistant: Sparkles, researcher: Search, designer: Palette, structure: Network, presenter: Presentation, planner: CalendarCheck, editor: PenLine, facilitator: Users,
};
const roleKey = (boardId: string) => `schema-ai-role:${boardId}`;

/** The roles as cards, two to a row, with the current one marked. */
function RoleCards({ current, onPick }: { current: RoleId; onPick: (id: RoleId) => void }) {
  return (
    <div role="radiogroup" aria-label={tr("Role")} className="grid grid-cols-2 gap-1.5">
      {AI_ROLES.map((r) => {
        const Icon = ROLE_ICONS[r.id], on = r.id === current;
        return (
          <button key={r.id} type="button" role="radio" aria-checked={on} title={tr(r.tagline)} onClick={() => onPick(r.id)}
            className={`relative flex gap-x-2 gap-y-1 rounded-xl border p-2.5 text-left ${r.id === DEFAULT_ROLE ? "col-span-2 flex-row flex-wrap items-center" : "flex-col items-start"} ${on ? "border-violet-300 bg-violet-50" : "border-slate-200 hover:bg-slate-50"}`}>
            <Icon size={18} className="text-violet-600" />
            <span className="block text-[13px] font-medium leading-tight text-slate-800">{tr(r.name)}</span>
            <span className="block text-xs leading-snug text-slate-500">{tr(r.blurb)}</span>
            {on && <Check size={14} className="absolute right-2 top-2 text-violet-600" />}
          </button>
        );
      })}
    </div>
  );
}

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
 * the workspace's MCP servers, and can work on the board itself (add tables, notes, diagrams, tasks…; move, edit and delete
 * items); any reply can be put on the board as text, as a table or as sticky notes. The chat is kept for this browser tab.
 */
export function AiChat({ boardId, q, selected, all, web, mcpServers, mcpHref, onAnswer, onPlaced, onWidgets }: {
  boardId: string; q: string; selected: BoardElement[]; all: BoardElement[];
  /** Claude can search the web and read pages in this chat. */
  web: boolean;
  mcpServers: string[]; mcpHref: string | null;
  onAnswer: (r: AiResults["ask"]) => void;
  /** Claude put something on the board there: bring it into view. */
  onPlaced: (at: { x: number; y: number }) => void;
  /** Widgets a reply made or changed: they start for the person who asked for them. */
  onWidgets?: (widgets: { id: string; key: string }[]) => void;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [converting, setConverting] = useState<{ i: number; to: "table" | "notes" } | null>(null);
  const [roleId, setRoleId] = useState<RoleId>(DEFAULT_ROLE);
  const [picking, setPicking] = useState(false);
  /** The tools Claude has started on for the reply that is on its way, in order. */
  const [steps, setSteps] = useState<string[]>([]);
  const end = useRef<HTMLDivElement>(null);
  const role = aiRole(roleId);
  const RoleIcon = ROLE_ICONS[role.id];
  const sel = textItems(selected).length;

  useEffect(() => {
    try { const saved = sessionStorage.getItem(key(boardId)); if (saved) setTurns((JSON.parse(saved) as Turn[]).map((t) => (t.links ? { ...t, links: cleanSources(t.links) } : t))); } catch {}
    // The role is kept for the board in this browser, so the board's designer is still its designer tomorrow.
    try { setRoleId(aiRole(localStorage.getItem(roleKey(boardId))).id); } catch {}
  }, [boardId]);
  const pickRole = (id: RoleId) => {
    setRoleId(id); setPicking(false);
    try { localStorage.setItem(roleKey(boardId), id); } catch {}
  };
  useEffect(() => {
    try { sessionStorage.setItem(key(boardId), JSON.stringify(turns)); } catch {}
    // An empty chat starts at its top, where the roles are.
    if (turns.length || busy) end.current?.scrollIntoView({ block: "end" });
  }, [boardId, turns, busy, steps]);

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    const next: Turn[] = [...turns, { role: "user", text: text.trim() }];
    setTurns(next); setDraft(""); setBusy(true); setError(null); setSteps([]);
    // Keep the newest turns, starting with a message from the person.
    let sent = next.slice(-MAX_TURNS);
    if (sent[0].role === "assistant") sent = sent.slice(1);
    try {
      const res = await fetch(`/api/boards/${boardId}/ai${q}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "chat", turns: sent.map(({ role, text }) => ({ role, text })), ...context(selected, all), role: role.id }),
      });
      // The reply comes as a stream of steps and then the answer; anything refused before it starts is plain JSON.
      const streamed = res.ok && res.body && (res.headers.get("content-type") ?? "").includes("ndjson");
      const data = streamed
        ? await readChatStream(res.body!, (tool) => setSteps((s) => (s[s.length - 1] === tool ? s : [...s, tool])))
        : await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data?.error && tr(data.error)) ?? tr("Something went wrong"));
      if (!data?.reply) throw new Error(tr("The connection was lost before the answer arrived. Try again."));
      setTurns([...next, { role: "assistant", text: data.reply, sources: data.sources, actions: data.actions, ...(cleanSources(data.links).length ? { links: cleanSources(data.links) } : {}), ...(role.id !== DEFAULT_ROLE ? { as: role.id } : {}) }]);
      if (data.placed) onPlaced(data.placed);
      if (data.widgets?.length) onWidgets?.(data.widgets);
    } catch (e) {
      // Take the message back out so it can be sent again.
      setTurns(turns); setDraft(text);
      setError(e instanceof ChatStreamError ? tr(e.message) : e instanceof Error ? e.message : tr("Something went wrong"));
    } finally {
      setBusy(false);
    }
  };

  const addToBoard = (i: number) => {
    const t = turns[i];
    const asked = turns[i - 1]?.text ?? "";
    // On the board the answer keeps its sources, as lines under it.
    const answer = t.links?.length ? `${t.text}\n\n${tr("Sources:")}\n${sourceLines(t.links)}` : t.text;
    onAnswer({ question: asked.length > 120 ? `${asked.slice(0, 117)}…` : asked, answer, sources: t.sources ?? [] });
    setTurns(turns.map((x, j) => (j === i ? { ...x, added: true } : x)));
  };
  /** Puts a reply on the board as a table or as sticky notes: Claude reads it once more and lays it out. */
  const convert = async (i: number, to: "table" | "notes") => {
    if (busy || converting) return;
    setConverting({ i, to }); setError(null);
    try {
      const res = await fetch(`/api/boards/${boardId}/ai${q}`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "convert", text: turns[i].text, to }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data.error && tr(data.error)) ?? tr("Something went wrong"));
      setTurns((ts) => ts.map((x, j) => (j === i ? { ...x, made: [...(x.made ?? []), to] } : x)));
      if (data.placed) onPlaced(data.placed);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Something went wrong"));
    } finally {
      setConverting(null);
    }
  };
  const copy = (i: number) => {
    navigator.clipboard.writeText(turns[i].text).then(() => { setCopied(i); setTimeout(() => setCopied(null), 1500); }).catch(() => {});
  };

  const examples = role.id !== DEFAULT_ROLE ? role.examples.map((x) => tr(x)) : mcpServers.length
    ? [tr("What does {v0} say about this?", { v0: mcpServers[0] }), tr("Summarize the board and list open questions"), tr("Put the open questions in a table")]
    : [tr("Summarize the board and list open questions"), tr("Put the open questions in a table"), tr("Turn this into task cards")];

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

      {turns.length > 0 && (
        <div className="relative border-b border-slate-100 px-3 py-1.5">
          <button type="button" className="flex max-w-full items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50"
            aria-haspopup="dialog" aria-expanded={picking} title={tr("Choose the role Claude takes in this chat")} onClick={() => setPicking(!picking)}>
            <RoleIcon size={13} className="shrink-0 text-violet-600" />
            <span className="truncate font-medium text-slate-800">{tr(role.name)}</span>
            <ChevronDown size={12} className="shrink-0 text-slate-500" />
          </button>
          {picking && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setPicking(false)} />
              <div role="dialog" aria-label={tr("Role")} className="m-pop absolute inset-x-3 top-full z-20 -mt-0.5 max-h-96 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-lg"
                onKeyDown={(e) => { if (e.key === "Escape") setPicking(false); }}>
                <RoleCards current={role.id} onPick={pickRole} />
              </div>
            </>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3" aria-live="polite">
        {turns.length === 0 && (
          <div className="space-y-2 text-slate-500">
            <RoleCards current={role.id} onPick={pickRole} />
            <p className="text-slate-700">{tr(role.tagline)}</p>
            <p>{tr("Chat with Claude about this board")}{mcpServers.length ? " " + tr("and what your MCP connections know") : ""}{tr(". It reads the selection, or the whole board when nothing is selected.")}{" "}{tr("Ask it for a table, sticky notes, a diagram, tasks or a calendar and it puts them on the board; it can also move, edit and delete items.")}{web ? " " + tr("It can also search the web and read pages, and lists its sources.") : ""}</p>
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
            {(() => {
              const Icon = ROLE_ICONS[aiRole(t.as).id];
              return (
                <div className="flex gap-2">
                  <Icon size={14} className="mt-1 shrink-0 text-violet-600" />
                  <div className="min-w-0 flex-1">
                    {t.as && <div className="text-xs font-medium text-violet-700">{tr(aiRole(t.as).name)}</div>}
                    <div className="whitespace-pre-wrap text-slate-800">{t.text}</div>
                    {t.links && t.links.length > 0 && (
                      <div className="mt-2 rounded-lg border border-slate-200 px-2.5 py-2">
                        <div className="flex items-center gap-1 text-xs font-medium text-slate-500"><Globe size={11} /> {tr("Sources")}</div>
                        <ol className="mt-1 space-y-1">
                          {t.links.map((s, n) => (
                            <li key={s.url} className="flex gap-1.5 text-xs leading-snug">
                              <span className="w-3.5 shrink-0 text-right tabular-nums text-slate-400">{n + 1}</span>
                              <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="min-w-0 flex-1 hover:underline" title={s.url}>
                                <span className="line-clamp-2 text-slate-800">{s.title}</span>
                                {s.title !== siteOf(s.url) && <span className="block truncate text-slate-500">{siteOf(s.url)}</span>}
                              </a>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
            <div className="ml-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              {t.sources && t.sources.length > 0 && <span className="flex items-center gap-1"><Cable size={11} /> {t.sources.join(", ")}</span>}
              {t.actions && t.actions.length > 0 && <span className="flex items-center gap-1 text-violet-700" title={t.actions.join(", ")}><Check size={12} /> {tr("Changed the board")}</span>}
              <button className="flex items-center gap-1 hover:text-slate-800" disabled={t.added} onClick={() => addToBoard(i)}>
                {t.added ? <><Check size={12} />{" "}{tr("On the board")}</> : <><LayoutDashboard size={12} />{" "}{tr("Add to board")}</>}
              </button>
              {([["table", Table2, tr("As table"), tr("Table added")], ["notes", StickyNote, tr("As sticky notes"), tr("Notes added")]] as const).map(([to, Icon, label, done]) => {
                const made = t.made?.includes(to), now = converting?.i === i && converting.to === to;
                return (
                  <button key={to} className="flex items-center gap-1 hover:text-slate-800 disabled:hover:text-slate-500" disabled={made || busy || !!converting} onClick={() => convert(i, to)}
                    title={to === "table" ? tr("Put this answer on the board as a table") : tr("Put this answer on the board as sticky notes")}>
                    {made ? <Check size={12} /> : <Icon size={12} className={now ? "animate-pulse text-violet-600" : ""} />}{" "}{made ? done : now ? tr("Working…") : label}
                  </button>
                );
              })}
              <button className="flex items-center gap-1 hover:text-slate-800" onClick={() => copy(i)}>
                {copied === i ? <Check size={12} /> : <Copy size={12} />} {copied === i ? tr("Copied") : tr("Copy")}
              </button>
            </div>
          </div>
        ))}
        {busy && (
          <div className="space-y-1 text-slate-500">
            {steps.slice(0, -1).map((t, i) => (
              <p key={i} className="ml-6 flex items-center gap-1.5 text-xs"><Check size={12} className="shrink-0 text-violet-600" /> {tr(stepLabel(t)).replace(/…$/, "")}</p>
            ))}
            <p className="flex items-center gap-2"><RoleIcon size={14} className="animate-pulse text-violet-600" /> {steps.length ? tr(stepLabel(steps[steps.length - 1])) : mcpServers.length ? tr("Thinking, and checking your connections…") : web && role.id === "researcher" ? tr("Thinking, and searching if it helps…") : tr("Thinking…")}</p>
          </div>
        )}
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
          {tr("Messages and the board's text go to Anthropic's Claude")}{web ? tr(", which may search the web") : ""}{mcpServers.length ? tr(", which may pass parts to your MCP servers") : ""}.
        </p>
      </form>
    </div>
  );
}
