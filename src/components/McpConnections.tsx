"use client";

import { useState, useTransition } from "react";
import { Bot, Cable, Check, CheckCircle2, Copy, KeyRound, Plug, RefreshCw, Trash2, TriangleAlert, Wrench } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { AiToolGallery } from "@/components/AiToolGallery";
import { SuggestedServers } from "@/components/SuggestedServers";
import { addMcpServer, removeMcpServer, setMcpServerEnabled, setMcpServerToken, testMcpServer } from "@/app/actions/mcp";
import { disconnectMcpGrant } from "@/app/actions/mcpOauth";
import { tr, trj, trn } from "@/lib/i18n";

export type McpServerRow = {
  id: string; name: string; url: string; tokenHint: string | null; enabled: boolean;
  tools: string[]; checkedAt: string | null; lastError: string | null;
};

/** An AI assistant the viewer allowed to use their boards through Schema's MCP server. */
export type McpGrantRow = { id: string; name: string; host: string; createdAt: string; lastUsedAt: string | null };

const SHOWN_TOOLS = 12;

/** The MCP connections page: connect MCP servers whose tools AI assist can use on this workspace's boards. */
export function McpConnections({ wid, canManage, aiReady, servers, max, serverUrl, grants }: {
  wid: string; canManage: boolean; aiReady: boolean; servers: McpServerRow[]; max: number; serverUrl: string; grants: McpGrantRow[];
}) {
  const on = servers.filter((s) => s.enabled && !s.lastError).length;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold"><Cable size={22} className="text-brand-600" />{" "}{tr("MCP connections")}</h1>
          <p className="mt-1 max-w-xl text-sm text-slate-500">
            {tr("MCP (Model Context Protocol) connects AI to tools and data. Here it works both ways, and each way is set up on its own:")}
            {" "}{trj("{a}, and {b}.", { a: <b>{tr("AI tools such as Claude can use your boards")}</b>, b: <b>{tr("the chat on your boards can use other tools")}</b> })}
          </p>
        </div>
      </div>

      <AssistantsSection serverUrl={serverUrl} grants={grants} />

      <div id="servers" className="flex scroll-mt-6 flex-wrap items-end justify-between gap-4 border-t border-slate-200 pt-6">
        <div>
          <h2 className="text-lg font-semibold">{tr("MCP servers the board chat can use")}</h2>
          <p className="mt-1 max-w-xl text-sm text-slate-500">
            {trj("Connect MCP servers such as web search, your project documents, a product catalog or a planning database. Then the {chat} in the AI panel on any board in this workspace can look things up with their tools. Connecting Claude or another AI tool above doesn't add servers here; this is the other direction.", { chat: <b>{tr("Chat")}</b> })}
          </p>
        </div>
        <p className="text-sm text-slate-500">{trj("{on} of {total} in use", { on: <b className="text-slate-800">{on}</b>, total: servers.length })}</p>
      </div>

      {!aiReady && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {trj("AI assist isn't set up on this server, so connected servers won't be used yet. An admin of the server needs to add {key}.", { key: <code>ANTHROPIC_API_KEY</code> })}
        </p>
      )}

      {servers.length === 0 ? (
        <div className="card flex flex-col items-center gap-2 p-8 text-center text-sm text-slate-500">
          <Plug size={28} className="text-slate-300" />
          <p>{tr("No MCP servers yet.")}{canManage ? " " + tr("Add the first one below.") : " " + tr("A workspace admin can add them.")}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {servers.map((s) => <ServerCard key={s.id} wid={wid} s={s} canManage={canManage} />)}
        </ul>
      )}

      {canManage && servers.length < max && <SuggestedServers wid={wid} have={servers.map((s) => s.url)} />}

      {canManage && (servers.length < max ? (
        <section className="card space-y-3 p-5">
          <div>
            <h2 className="font-semibold">{tr("Add an MCP server")}</h2>
            <p className="text-sm text-slate-500">
              {tr("It needs a Streamable HTTP address on the public internet, starting with https://. If the server asks for sign-in, paste an access token or API key from it; it's kept encrypted and only sent to that server.")}
            </p>
          </div>
          <ActionForm action={addMcpServer.bind(null, wid)} submit={tr("Connect and check")} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
              <div>
                <label className="label" htmlFor="mcp-name">{tr("Name")}</label>
                <input className="input" id="mcp-name" name="name" placeholder={tr("Project docs")} maxLength={60} required />
              </div>
              <div>
                <label className="label" htmlFor="mcp-url">{tr("Server address")}</label>
                <input className="input" id="mcp-url" name="url" type="url" placeholder={"https://example.com/mcp"} required />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="mcp-token">{tr("Access token")}{" "}<span className="font-normal text-slate-400">{tr("(optional)")}</span></label>
              <input className="input" id="mcp-token" name="token" type="password" autoComplete="off" placeholder={tr("Only if the server asks for one")} />
            </div>
          </ActionForm>
        </section>
      ) : (
        <p className="text-sm text-slate-500">{tr("This workspace has the most MCP servers it can connect ({max}). Remove one to add another.", { max })}</p>
      ))}

      <p className="text-xs text-slate-400">
        {tr("When someone uses the chat, their messages and the board's text go to Anthropic's Claude, which calls the connected servers' tools from Anthropic's side. Connect only servers your studio trusts with that.")}
      </p>
    </div>
  );
}

/** Schema's own MCP server: its address, how to add it to an assistant, and the assistants the viewer connected. */
function AssistantsSection({ serverUrl, grants }: { serverUrl: string; grants: McpGrantRow[] }) {
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const copy = () => {
    navigator.clipboard.writeText(serverUrl).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
  };
  return (
    <section className="card space-y-4 p-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Bot size={18} className="text-brand-600" />{" "}{tr("Use your boards from AI assistants")}</h2>
        <p className="mt-1 text-sm text-slate-500">
          {tr("Add Schema to Claude, ChatGPT, Codex, Cursor, VS Code or any AI tool that supports MCP. It can search and read the boards you can see, make boards (blank or from a template), add sticky notes, text, flowcharts, mind maps, tables, task cards, links and pictures to boards you can edit, move, edit and delete items there, and read and write comments. You see it work on the board like a collaborator, with its own cursor, and its edits and deletions can be undone from the board's version history.")}
        </p>
      </div>
      <div className="flex gap-2">
        <input className="input min-w-0 flex-1 font-mono text-sm" readOnly value={serverUrl} onFocus={(e) => e.currentTarget.select()} aria-label={tr("Schema MCP server address")} />
        <button type="button" className="btn-outline shrink-0" onClick={copy}>{copied ? <Check size={15} /> : <Copy size={15} />} {copied ? tr("Copied") : tr("Copy")}</button>
      </div>
      <div className="space-y-2">
        <div className="text-xs font-medium uppercase tracking-wide text-slate-400">{tr("AI tools you can connect")}</div>
        <AiToolGallery serverUrl={serverUrl} />
      </div>
      <p className="text-sm text-slate-500">{tr("Each tool opens a Schema page where you sign in and press Allow. It acts as you, so it reaches the same boards you do.")}</p>

      <div className="space-y-2 border-t border-slate-100 pt-3">
        <div className="text-xs font-medium uppercase tracking-wide text-slate-400">{tr("Your connected assistants")}</div>
        <p className="text-xs text-slate-500">
          {trj("These use your boards from their own apps. The chat on your boards doesn't use them; it uses the {link}.", { link: <a href="#servers" className="text-brand-700 underline">{tr("MCP servers below")}</a> })}
        </p>
        {grants.length === 0 ? (
          <p className="text-sm text-slate-500">{tr("None yet.")}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {grants.map((g) => (
              <li key={g.id} className="flex items-center gap-3 py-2">
                <Bot size={16} className="shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{g.name}{g.host && <span className="font-normal text-slate-500"> · {g.host}</span>}</div>
                  <div className="text-xs text-slate-500">
                    {tr("Connected {v0}", { v0: new Date(g.createdAt).toLocaleDateString() })}
                    {g.lastUsedAt ? <>{" "}{tr("· last used {v0}", { v0: new Date(g.lastUsedAt).toLocaleDateString() })}</> : " " + tr("· not used yet")}
                  </div>
                </div>
                <button type="button" className="btn-ghost px-2 py-1 text-sm text-rose-600" disabled={pending}
                  onClick={() => { if (window.confirm(tr("Disconnect {name}? It loses access to your boards.", { name: g.name }))) start(() => disconnectMcpGrant(g.id)); }}>
                  {tr("Disconnect")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function ServerCard({ wid, s, canManage }: { wid: string; s: McpServerRow; canManage: boolean }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [editingToken, setEditingToken] = useState(false);
  const [token, setToken] = useState("");

  const run = (fn: () => Promise<{ ok: boolean; error?: string; tools?: string[] } | void>) => {
    setMessage(null);
    start(async () => {
      try {
        const r = await fn();
        if (r) setMessage(r.ok ? { ok: true, text: trn(r.tools?.length ?? 0, "Works: {n} tool.", "Works: {n} tools.") } : { ok: false, text: (r.error && tr(r.error)) ?? tr("The check failed.") });
      } catch (e) {
        setMessage({ ok: false, text: e instanceof Error ? e.message : tr("Couldn't save that.") });
      }
    });
  };

  const status = !s.enabled
    ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{tr("Off")}</span>
    : s.lastError
      ? <span className="flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs text-rose-700"><TriangleAlert size={12} />{" "}{tr("Not working")}</span>
      : s.checkedAt
        ? <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700"><CheckCircle2 size={12} />{" "}{tr("In use")}</span>
        : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{tr("Not checked")}</span>;

  return (
    <li className={`card space-y-3 p-4 ${s.enabled ? "" : "opacity-75"}`}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><Plug size={18} /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{s.name}</span>{status}</div>
          <div className="truncate text-xs text-slate-500" title={s.url}>{s.url}</div>
          <div className="mt-0.5 text-xs text-slate-400">
            {s.tokenHint ? <>{tr("Token ending {tokenHint}", { tokenHint: s.tokenHint })}</> : tr("No token")}
            {s.checkedAt && <>{" "}{tr("· checked {v0}", { v0: new Date(s.checkedAt).toLocaleString() })}</>}
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-1">
            <button type="button" className="btn-ghost px-2 py-1 text-sm" disabled={pending} title={tr("Check the server and refresh its tools")}
              onClick={() => run(() => testMcpServer(wid, s.id))}>
              <RefreshCw size={14} className={pending ? "animate-spin" : ""} />{" "}{tr("Test")}
            </button>
            <button type="button" className="btn-ghost px-2 py-1 text-sm" disabled={pending} onClick={() => setEditingToken((v) => !v)}>
              <KeyRound size={14} />{" "}{tr("Token")}
            </button>
            <label className="flex cursor-pointer items-center gap-1.5 px-2 py-1 text-sm text-slate-700" title={s.enabled ? tr("AI assist uses this server") : tr("AI assist leaves this server out")}>
              <input type="checkbox" checked={s.enabled} disabled={pending}
                onChange={(e) => { const v = e.target.checked; run(() => setMcpServerEnabled(wid, s.id, v)); }} />
              {tr("On")}
            </label>
            <button type="button" className="btn-ghost px-2 py-1 text-sm text-rose-600" disabled={pending} title={tr("Disconnect and forget its token")}
              onClick={() => { if (window.confirm(tr("Disconnect “{name}”?", { name: s.name }))) run(() => removeMcpServer(wid, s.id)); }}>
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>

      {editingToken && canManage && (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => {
          e.preventDefault();
          const t = token;
          run(async () => { const r = await setMcpServerToken(wid, s.id, t); setToken(""); setEditingToken(false); return r; });
        }}>
          <input className="input min-w-0 flex-1 py-1.5" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)}
            placeholder={s.tokenHint ? tr("New token (leave empty to remove it)") : tr("Access token")} />
          <button className="btn-outline" disabled={pending}>{tr("Save token")}</button>
        </form>
      )}

      {s.lastError && <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{s.lastError}</p>}
      {message && <p className={`rounded-md px-3 py-2 text-sm ${message.ok ? "bg-brand-50 text-brand-800" : "bg-rose-50 text-rose-700"}`}>{message.text}</p>}

      {s.tools.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Wrench size={13} className="text-slate-400" />
          {s.tools.slice(0, SHOWN_TOOLS).map((t) => (
            <code key={t} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">{t}</code>
          ))}
          {s.tools.length > SHOWN_TOOLS && <span className="text-xs text-slate-500">{tr("and {v0} more", { v0: s.tools.length - SHOWN_TOOLS })}</span>}
        </div>
      )}
    </li>
  );
}
