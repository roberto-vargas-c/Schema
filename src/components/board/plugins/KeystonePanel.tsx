"use client";

import { useEffect, useState } from "react";
import { Box, ExternalLink, Loader2, Table2 } from "lucide-react";
import { makeElement, type BoardElement } from "@/lib/board/types";
import { KEYSTONE_LAYERS, keystoneLayersQuery, type KeystoneLayer } from "../embeds";
import { KeystoneTarget, useKeystoneProjects } from "./KeystoneTarget";
import { PanelNote, PluginPanel, Section, type PluginContext } from "./shared";
import { tr, trn } from "@/lib/i18n";

type Table = { id: string; title: string; columns: string[]; rows: string[][] };
const LAYER_NAMES: Record<KeystoneLayer, () => string> = {
  structure: () => tr("Structure"), facade: () => tr("Facade"), landscape: () => tr("Landscape"), context: () => tr("Surroundings"),
};

/** Width of a table on the board: wider first column, and enough for the others' headers. */
const tableWidth = (t: Table) => Math.min(1100, 220 + (t.columns.length - 1) * 130);

/**
 * Keystone plug-in: pick one of your Keystone projects and bring it onto the board, as the live 3D model with the parts you
 * choose, or as its tables. Boards and views are drawn in Keystone's own window, so those are sent from there.
 */
export function KeystonePanel({ ctx, onEmbed, onClose }: {
  ctx: PluginContext; onClose: () => void;
  /** Puts a link on the board as an embed (the board's own Embed). */
  onEmbed: (url: string) => void;
}) {
  const k = useKeystoneProjects();
  const [project, setProject] = useState("");
  const [layers, setLayers] = useState<Set<KeystoneLayer>>(() => new Set(KEYSTONE_LAYERS));
  const [busy, setBusy] = useState<"model" | "tables" | null>(null);
  const [tables, setTables] = useState<Table[] | null>(null);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const ready = !!k.state?.connected && !k.state.error && !!project;
  const name = k.state?.projects.find((p) => p.id === project)?.name ?? "";

  useEffect(() => {
    if (!ready) { setTables(null); return; }
    let stale = false;
    setTables(null); setTablesError(null);
    (async () => {
      try {
        const r = await fetch(`/api/keystone/projects/${encodeURIComponent(project)}/tables`, { cache: "no-store" });
        const j = (await r.json()) as { tables?: Table[]; error?: string };
        if (stale) return;
        if (!r.ok) { setTables([]); setTablesError(j.error ? tr(j.error) : tr("Couldn't reach Keystone. Try again")); return; }
        setTables(j.tables ?? []); setPicked(new Set((j.tables ?? []).map((t) => t.id)));
      } catch { if (!stale) { setTables([]); setTablesError(tr("Couldn't reach Keystone. Try again")); } }
    })();
    return () => { stale = true; };
  }, [ready, project]);

  const addModel = async () => {
    setBusy("model");
    try {
      const r = await fetch(`/api/keystone/projects/${encodeURIComponent(project)}/embed`, { method: "POST" });
      const j = (await r.json()) as { url?: string; error?: string; needsConnect?: boolean };
      if (!r.ok || !j.url) { ctx.toast(j.error ? tr(j.error) : tr("Keystone made no embed link")); if (j.needsConnect) void k.reload(); return; }
      onEmbed(j.url.replace(/[?#].*$/, "") + keystoneLayersQuery([...layers]));
    } catch { ctx.toast(tr("Couldn't reach Keystone. Try again")); } finally { setBusy(null); }
  };

  const addTables = () => {
    const chosen = (tables ?? []).filter((t) => picked.has(t.id));
    if (!chosen.length) return;
    const c = ctx.center();
    const total = chosen.reduce((s, t) => s + tableWidth(t), 0) + 80 * (chosen.length - 1);
    // side by side, their tops in one line
    const top = c.y - (34 * Math.max(...chosen.map((t) => t.rows.length + 1))) / 2;
    let x = c.x - total / 2;
    const els: BoardElement[] = [];
    chosen.forEach((t, i) => {
      const width = tableWidth(t), cells = [t.columns, ...t.rows], height = 34 * cells.length;
      const y = top;
      els.push(makeElement("text", x, y - 44, { width, height: 32, text: name ? `${tr(t.title)} · ${name}` : tr(t.title), fontSize: 20, z: Date.now() + i * 2 }));
      els.push(makeElement("table", x, y, { width, height, cells, header: true, fontSize: 14, z: Date.now() + i * 2 + 1 } as Partial<BoardElement>));
      x += width + 80;
    });
    ctx.api.add(els);
    ctx.select(els.map((e) => e.id));
    ctx.reveal(els);
    ctx.toast(trn(chosen.length, "Added {n} table from Keystone.", "Added {n} tables from Keystone."));
  };

  const toggle = <T,>(set: Set<T>, v: T) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n; };
  const base = k.state?.url;

  return (
    <PluginPanel icon={Box} title="Keystone" onClose={onClose}>
      <Section title={tr("Project")} hint={ready ? undefined : tr("Bring a Keystone project onto this board: its live 3D model, its tables, its boards.")}>
        <KeystoneTarget k={k} value={project} onChange={setProject} />
      </Section>
      {ready && (
        <>
          <Section title={tr("3D model")} divided unfolded hint={tr("Live on the board: it updates as your team works in Keystone. The massing is always shown; choose what else comes with it.")}>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              {KEYSTONE_LAYERS.map((l) => (
                <label key={l} className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={layers.has(l)} onChange={() => setLayers((s) => toggle(s, l))} />{LAYER_NAMES[l]()}
                </label>
              ))}
            </div>
            <button className="btn-primary w-full" disabled={busy === "model"} onClick={() => { void addModel(); }}>
              {busy === "model" ? <Loader2 size={15} className="animate-spin" /> : <Box size={15} />}{" "}{tr("Add the 3D model")}
            </button>
          </Section>
          <Section title={tr("Tables")} divided unfolded hint={tables && tables.length ? tr("Added as board tables you can edit. They are a copy: add them again after the program changes.") : undefined}>
            {!tables ? <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 size={14} className="animate-spin" />{" "}{tr("Looking for the project's tables…")}</p>
              : tablesError ? <p className="text-xs text-rose-600">{tablesError}</p>
                : !tables.length ? <p className="text-xs text-slate-500">{tr("This project has no room program yet, so there are no tables to bring.")}</p>
                  : (
                    <>
                      <div className="space-y-1.5">
                        {tables.map((t) => (
                          <label key={t.id} className="flex items-center gap-2 text-xs text-slate-700">
                            <input type="checkbox" checked={picked.has(t.id)} onChange={() => setPicked((s) => toggle(s, t.id))} />
                            <span className="min-w-0 flex-1 truncate">{tr(t.title)}</span>
                            <span className="shrink-0 text-slate-400">{trn(t.rows.length, "{n} row", "{n} rows")}</span>
                          </label>
                        ))}
                      </div>
                      <button className="btn-outline w-full" disabled={!picked.size} onClick={addTables}><Table2 size={15} />{" "}{tr("Add the tables")}</button>
                    </>
                  )}
          </Section>
          <Section title={tr("Boards and views")} divided hint={tr("Keystone draws its boards and views in its own window, so they are sent from there: open the project, then Project › Team › Send to Schema, and pick this board.")}>
            {base && (
              <a className="btn-outline w-full" href={`${base}/app?project=${encodeURIComponent(project)}#/project/team`} target="_blank" rel="noreferrer">
                <ExternalLink size={15} />{" "}{tr("Open the project in Keystone")}
              </a>
            )}
          </Section>
        </>
      )}
      <PanelNote>{tr("Keystone shows what your connected Keystone account can see. Disconnect it under Your connections in your profile.")}</PanelNote>
    </PluginPanel>
  );
}
