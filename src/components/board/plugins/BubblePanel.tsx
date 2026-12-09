"use client";

import { useState } from "react";
import { Download, Loader2, Network, Send } from "lucide-react";
import { makeElement, type BoardElement, type ConnectorElement, type RoomProgram } from "@/lib/board/types";
import { DEFAULT_PX_PER_METER } from "@/lib/board/arch";
import { adjacencyCsv, bubbleDiagram, bubbleDiameter, downloadText, parseProgram, programCsv } from "@/lib/board/plugins";
import { PluginPanel, Section, boxOf, type PluginContext } from "./shared";
import { KeystoneTarget, useKeystoneProjects } from "./KeystoneTarget";
import { tr, trj, trn } from "@/lib/i18n";

const GROUP_COLORS = ["#fde68a", "#bfdbfe", "#bbf7d0", "#fbcfe8", "#ddd6fe", "#fed7aa", "#e5e7eb"];
export const RELATIONS: { w: 3 | 1 | -1; label: string; stroke: string; pattern: "solid" | "dashed" | "dotted" }[] = [
  { w: 3, label: "Must be next to", stroke: "#0f172a", pattern: "solid" },
  { w: 1, label: "Nice to be near", stroke: "#0f766e", pattern: "dashed" },
  { w: -1, label: "Keep apart", stroke: "#dc2626", pattern: "dotted" },
];

const EXAMPLE = "Entrance and public\nFoyer; 1; 220\nCafeteria; 1; 160\nSeminar room; 4; 60\nOffices\nSingle office; 24; 12,5\nMeeting room; 6; 25";

export const bubbleLabel = (r: RoomProgram) => `${r.name}\n${r.count && r.count > 1 ? `${r.count} × ${r.area} m²` : `${r.area} m²`}`;

/**
 * Bubble diagram plug-in: a room program becomes bubbles sized to their area at the board's scale, colored by group. Selected
 * bubbles can be linked as "must be next to", "nice to be near" or "keep apart", and the whole diagram downloads as the room
 * program and adjacency matrix Keystone reads, to drive its massing.
 */
export function BubblePanel({ ctx, onClose }: { ctx: PluginContext; onClose: () => void }) {
  const [text, setText] = useState("");
  const parsed = text.trim() ? parseProgram(text) : [];
  const { rooms, bubbles, relations } = bubbleDiagram(ctx.elements);
  const selBubbles = ctx.selected.filter((e) => e.meta?.room);
  const pxPerM = ctx.boardScale ? 1 / ctx.boardScale.metersPerPx : DEFAULT_PX_PER_METER;

  const addBubbles = () => {
    const groups = Array.from(new Set(parsed.map((r) => r.group ?? "")));
    const sized = parsed.map((r) => ({ r, d: bubbleDiameter(r.area * (r.count ?? 1), pxPerM) }));
    const total = sized.reduce((s, b) => s + b.d * b.d, 0);
    const rowWidth = Math.max(Math.sqrt(total) * 1.6, ...sized.map((b) => b.d));
    // room between bubbles, so the links between them show
    const gap = Math.max(pxPerM * 1.5, (sized.reduce((t, b) => t + b.d, 0) / Math.max(1, sized.length)) * 0.45);
    const c = ctx.center();
    let x = 0, y = 0, rowH = 0;
    const placed: BoardElement[] = [];
    sized.forEach(({ r, d }, i) => {
      if (x > 0 && x + d > rowWidth) { x = 0; y += rowH + gap; rowH = 0; }
      placed.push(makeElement("ellipse", x, y, {
        width: d, height: d, fill: GROUP_COLORS[groups.indexOf(r.group ?? "") % GROUP_COLORS.length], stroke: "#475569",
        text: bubbleLabel(r), fontSize: Math.max(12, Math.min(28, d / 9)), z: Date.now() + i, meta: { room: r },
      }));
      x += d + gap; rowH = Math.max(rowH, d);
    });
    const w = Math.max(...placed.map((e) => e.x + e.width)), h = y + rowH;
    // right of what is on the board, else in the middle of the view
    const all = boxOf(ctx.elements);
    const ox = all ? all.x + all.width + gap * 2 : c.x - w / 2, oy = all ? all.y : c.y - h / 2;
    placed.forEach((e) => { e.x += ox; e.y += oy; });
    ctx.api.add(placed);
    ctx.select(placed.map((e) => e.id));
    ctx.focus(placed);
    setText("");
    ctx.toast(ctx.boardScale ? tr("{count} room bubbles added at the board's scale. Select two and link them below.", { count: placed.length }) : tr("{count} room bubbles added. Select two and link them below.", { count: placed.length }));
  };

  const relate = (w: 3 | 1 | -1) => {
    const rel = RELATIONS.find((r) => r.w === w)!;
    const pairs: [BoardElement, BoardElement][] = [];
    for (let i = 0; i < selBubbles.length; i++) for (let j = i + 1; j < selBubbles.length; j++) pairs.push([selBubbles[i], selBubbles[j]]);
    // a pair has one relation: replace what was there
    const old = ctx.elements.filter((e) => {
      if (e.type !== "connector" || !e.meta?.adjacency) return false;
      const c = e as ConnectorElement;
      return pairs.some(([a, b]) => (c.from.id === a.id && c.to.id === b.id) || (c.from.id === b.id && c.to.id === a.id));
    });
    if (old.length) ctx.api.remove(old.map((e) => e.id));
    const links = pairs.map(([a, b]) => Object.assign(makeElement("connector", 0, 0) as ConnectorElement, {
      width: 0, height: 0, stroke: rel.stroke, pattern: rel.pattern, arrowEnd: false, arrowStart: false, style: "straight" as const,
      from: { id: a.id, x: a.x + a.width / 2, y: a.y + a.height / 2 }, to: { id: b.id, x: b.x + b.width / 2, y: b.y + b.height / 2 },
      z: Date.now(), meta: { adjacency: w }, weight: Math.max(2, Math.min(a.width, b.width) / (w === 3 ? 30 : 45)),
    }));
    ctx.api.add(links);
    ctx.toast(trn(links.length, "{label}: {n} link.", "{label}: {n} links.", { label: tr(rel.label) }));
  };

  const download = () => {
    const name = ctx.boardTitle.replace(/[^\w\- ]+/g, "").trim() || "board";
    downloadText(tr("{name} - room program.csv", { name }), programCsv(rooms, tr("Room program {boardTitle}", { boardTitle: ctx.boardTitle })));
    if (relations.length) setTimeout(() => downloadText(tr("{name} - adjacency.csv", { name }), adjacencyCsv(rooms, relations)), 300);
  };

  const ks = useKeystoneProjects();
  const [project, setProject] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ text: string; url?: string; error?: boolean } | null>(null);
  const send = async () => {
    const p = ks.state?.projects.find((x) => x.id === project);
    if (!p) return;
    setSending(true); setSent(null);
    try {
      const r = await fetch(`/api/keystone/projects/${encodeURIComponent(p.id)}/program`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ boardId: ctx.boardId, program: programCsv(rooms, tr("Bubble diagram · {boardTitle}", { boardTitle: ctx.boardTitle })), adjacency: relations.length ? adjacencyCsv(rooms, relations) : "" }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setSent({ text: (j.error && tr(j.error)) ?? tr("Keystone didn't take the program"), error: true }); if (j.needsConnect) void ks.reload(); return; }
      setSent({ text: tr("{name} has the program now: {rooms}, {relations}.", { name: p.name, rooms: trn(j.rooms, "{n} room type", "{n} room types"), relations: trn(j.relations, "{n} relation", "{n} relations") }), url: j.url });
      ctx.toast(tr("Sent to Keystone: {name}", { name: p.name }));
    } catch { setSent({ text: tr("Couldn't reach Keystone. Try again"), error: true }); } finally { setSending(false); }
  };

  const total = rooms.reduce((s, r) => s + r.area * (r.count ?? 1), 0);
  return (
    <PluginPanel icon={Network} title={tr("Bubble diagram")} onClose={onClose}>
      <Section title={tr("Room program")} hint={trj("One room a line: {a} or {b}. A line without numbers starts a group. You can paste Keystone's program files too.", { a: <code>{tr("Name; area")}</code>, b: <code>{tr("Name; count; m² each")}</code> })}>
        <textarea className="input h-32 font-mono text-xs" placeholder={tr(EXAMPLE)} value={text} onChange={(e) => setText(e.target.value)} aria-label={tr("Room program")} />
        <button className="btn-primary w-full" disabled={!parsed.length} onClick={addBubbles}>
          {parsed.length ? trn(parsed.length, "Add {n} bubble", "Add {n} bubbles") : tr("Paste or type the rooms")}
        </button>
        {!ctx.boardScale && <p className="text-[11px] text-slate-400">{tr("No board scale yet: bubbles are drawn at 1 m = {DEFAULT_PX_PER_METER} px.", { DEFAULT_PX_PER_METER })}</p>}
      </Section>

      <Section title={tr("Relations")} divided hint={selBubbles.length < 2 ? tr("Select two or more bubbles to link them.") : tr("{length} bubbles selected.", { length: selBubbles.length })}>
        <div className="grid gap-1">
          {RELATIONS.map((r) => (
            <button key={r.w} className="btn-outline justify-start" disabled={selBubbles.length < 2} onClick={() => relate(r.w)}>
              <svg width="28" height="8" aria-hidden><line x1="0" y1="4" x2="28" y2="4" stroke={r.stroke} strokeWidth="2.5"
                strokeDasharray={r.pattern === "dashed" ? "6 4" : r.pattern === "dotted" ? "1.5 4" : undefined} strokeLinecap="round" /></svg>
              {tr(r.label)}
            </button>
          ))}
        </div>
      </Section>

      <Section title={tr("For Keystone")} divided
        hint={bubbles.length ? tr("{rooms}, {area} m² in all, {relations}.", { rooms: trn(rooms.length, "{n} room type", "{n} room types"), area: Math.round(total), relations: trn(relations.length, "{n} relation", "{n} relations") }) : tr("Add bubbles first.")}>
        <KeystoneTarget k={ks} value={project} onChange={setProject} />
        {ks.state?.connected && !!ks.state.projects.length && (
          <button className="btn-primary w-full" disabled={!bubbles.length || !project || sending} onClick={send}>
            {sending ? <><Loader2 size={15} className="animate-spin" />{" "}{tr("Sending…")}</> : <><Send size={15} />{" "}{tr("Send to Keystone")}</>}
          </button>
        )}
        {sent && (
          <p className={`text-xs ${sent.error ? "text-rose-600" : "text-emerald-700"}`}>
            {sent.text} {sent.url && <a className="underline" href={sent.url} target="_blank" rel="noopener noreferrer">{tr("Open in Keystone")}</a>}
          </p>
        )}
        <p className="text-[11px] text-slate-400">{tr("It becomes the project's room program, with the relations as its adjacency matrix, so Massing can lay it out. The project's rooms are replaced; its site and settings stay.")}</p>
        <button className="btn-ghost w-full text-xs" disabled={!bubbles.length} onClick={download}><Download size={14} />{" "}{tr("Or download the two CSV files")}</button>
      </Section>
    </PluginPanel>
  );
}
