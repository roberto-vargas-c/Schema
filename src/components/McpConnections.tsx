"use client";

import { useState, useTransition } from "react";
import { Cable, CheckCircle2, KeyRound, Plug, RefreshCw, Trash2, TriangleAlert, Wrench } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { addMcpServer, removeMcpServer, setMcpServerEnabled, setMcpServerToken, testMcpServer } from "@/app/actions/mcp";

export type McpServerRow = {
  id: string; name: string; url: string; tokenHint: string | null; enabled: boolean;
  tools: string[]; checkedAt: string | null; lastError: string | null;
};

const SHOWN_TOOLS = 12;

/** The MCP connections page: connect MCP servers whose tools AI assist can use on this workspace's boards. */
export function McpConnections({ wid, canManage, aiReady, servers, max }: {
  wid: string; canManage: boolean; aiReady: boolean; servers: McpServerRow[]; max: number;
}) {
  const on = servers.filter((s) => s.enabled && !s.lastError).length;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold"><Cable size={22} className="text-brand-600" /> MCP connections</h1>
          <p className="mt-1 max-w-xl text-sm text-slate-500">
            Connect MCP servers (Model Context Protocol) such as your project documents, a product catalog or a planning database.
            Then <b>Ask</b> in AI assist on any board here can look things up with their tools and put the answer on the board.
          </p>
        </div>
        <p className="text-sm text-slate-500"><b className="text-slate-800">{on}</b> of {servers.length} in use</p>
      </div>

      {!aiReady && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          AI assist isn&apos;t set up on this server, so connected servers won&apos;t be used yet. An admin of the server needs to add <code>ANTHROPIC_API_KEY</code>.
        </p>
      )}

      {servers.length === 0 ? (
        <div className="card flex flex-col items-center gap-2 p-8 text-center text-sm text-slate-500">
          <Plug size={28} className="text-slate-300" />
          <p>No MCP servers yet.{canManage ? " Add the first one below." : " A workspace admin can add them."}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {servers.map((s) => <ServerCard key={s.id} wid={wid} s={s} canManage={canManage} />)}
        </ul>
      )}

      {canManage && (servers.length < max ? (
        <section className="card space-y-3 p-5">
          <div>
            <h2 className="font-semibold">Add an MCP server</h2>
            <p className="text-sm text-slate-500">
              It needs a Streamable HTTP address on the public internet, starting with https://. If the server asks for sign-in,
              paste an access token or API key from it; it&apos;s kept encrypted and only sent to that server.
            </p>
          </div>
          <ActionForm action={addMcpServer.bind(null, wid)} submit="Connect and check" className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
              <div>
                <label className="label" htmlFor="mcp-name">Name</label>
                <input className="input" id="mcp-name" name="name" placeholder="Project docs" maxLength={60} required />
              </div>
              <div>
                <label className="label" htmlFor="mcp-url">Server address</label>
                <input className="input" id="mcp-url" name="url" type="url" placeholder="https://example.com/mcp" required />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="mcp-token">Access token <span className="font-normal text-slate-400">(optional)</span></label>
              <input className="input" id="mcp-token" name="token" type="password" autoComplete="off" placeholder="Only if the server asks for one" />
            </div>
          </ActionForm>
        </section>
      ) : (
        <p className="text-sm text-slate-500">This workspace has the most MCP servers it can connect ({max}). Remove one to add another.</p>
      ))}

      <p className="text-xs text-slate-400">
        When someone uses Ask, their question and the text of the items they selected go to Anthropic&apos;s Claude, which calls the
        connected servers&apos; tools from Anthropic&apos;s side. Connect only servers your studio trusts with that.
      </p>
    </div>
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
        if (r) setMessage(r.ok ? { ok: true, text: `Works: ${r.tools?.length ?? 0} tool${r.tools?.length === 1 ? "" : "s"}.` } : { ok: false, text: r.error ?? "The check failed." });
      } catch (e) {
        setMessage({ ok: false, text: e instanceof Error ? e.message : "Couldn't save that." });
      }
    });
  };

  const status = !s.enabled
    ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Off</span>
    : s.lastError
      ? <span className="flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs text-rose-700"><TriangleAlert size={12} /> Not working</span>
      : s.checkedAt
        ? <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700"><CheckCircle2 size={12} /> In use</span>
        : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Not checked</span>;

  return (
    <li className={`card space-y-3 p-4 ${s.enabled ? "" : "opacity-75"}`}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><Plug size={18} /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{s.name}</span>{status}</div>
          <div className="truncate text-xs text-slate-500" title={s.url}>{s.url}</div>
          <div className="mt-0.5 text-xs text-slate-400">
            {s.tokenHint ? <>Token ending {s.tokenHint}</> : "No token"}
            {s.checkedAt && <> · checked {new Date(s.checkedAt).toLocaleString()}</>}
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-1">
            <button type="button" className="btn-ghost px-2 py-1 text-sm" disabled={pending} title="Check the server and refresh its tools"
              onClick={() => run(() => testMcpServer(wid, s.id))}>
              <RefreshCw size={14} className={pending ? "animate-spin" : ""} /> Test
            </button>
            <button type="button" className="btn-ghost px-2 py-1 text-sm" disabled={pending} onClick={() => setEditingToken((v) => !v)}>
              <KeyRound size={14} /> Token
            </button>
            <label className="flex cursor-pointer items-center gap-1.5 px-2 py-1 text-sm text-slate-700" title={s.enabled ? "AI assist uses this server" : "AI assist leaves this server out"}>
              <input type="checkbox" checked={s.enabled} disabled={pending}
                onChange={(e) => { const v = e.target.checked; run(() => setMcpServerEnabled(wid, s.id, v)); }} />
              On
            </label>
            <button type="button" className="btn-ghost px-2 py-1 text-sm text-rose-600" disabled={pending} title="Disconnect and forget its token"
              onClick={() => { if (window.confirm(`Disconnect “${s.name}”?`)) run(() => removeMcpServer(wid, s.id)); }}>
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
            placeholder={s.tokenHint ? "New token (leave empty to remove it)" : "Access token"} />
          <button className="btn-outline" disabled={pending}>Save token</button>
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
          {s.tools.length > SHOWN_TOOLS && <span className="text-xs text-slate-500">and {s.tools.length - SHOWN_TOOLS} more</span>}
        </div>
      )}
    </li>
  );
}
