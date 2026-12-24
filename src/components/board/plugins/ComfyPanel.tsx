"use client";

import { useRef, useState } from "react";
import { Camera, CircleStop, FileUp, Film, ImageUp, KeyRound, Sparkles, SquareArrowOutUpRight, StickyNote, Trash2, Workflow } from "lucide-react";
import type { BoardElement, GenElement } from "@/lib/board/types";
import { GEN_MAX_PICTURES, feedKind, genBusy, pictureOf, shownPicture, wordsOf } from "@/lib/board/gen";
import { COMFY_MAX_BYTES, comfyInputs, comfyProgress, nodeWorkflow, type ComfyInput, type ComfyPort, type ComfyRun, type ComfyWorkflowInfo } from "@/lib/board/comfy";
import { RENDER_MAX_SIDE } from "@/lib/board/render";
import { Section, type PluginContext } from "./shared";
import { tr, trj } from "@/lib/i18n";

/** What the board knows about ComfyUI workflows for the person looking at it (see the board's comfy route). */
export type ComfyState = {
  signedIn: boolean; enabled: boolean; own: boolean; connected: { hint: string } | null;
  /** Runs left today on the server's key; null with their own account. */
  left: number | null; workflows: ComfyWorkflowInfo[];
};

/** The part of the node flow a workflow node's panel uses. */
export type ComfyFlow = {
  comfy: ComfyState | null;
  comfyRefresh: () => Promise<ComfyState | null>;
  runs: Record<string, ComfyRun | undefined>;
  running: Record<string, string | undefined>;
  errors: Record<string, string | undefined>;
  run: (id: string) => void;
  stop: (id: string) => void;
  setPort: (id: string, input: ComfyInput, port: string) => void;
  addInput: (id: string, what: "note" | "image" | "reference") => void;
  snipInto: (id: string) => void;
  toBoard: (id: string) => void;
  removeShown: (id: string) => void;
};

const COMFY_KEYS = "https://platform.comfy.org/profile/api-keys";
const EXPORT_HELP = "https://docs.comfy.org/development/api-development/workflow-api-format";

/** Asks for a workflow file with the browser's file dialog; null when it is closed. */
function pickWorkflow(): Promise<File | null> {
  return new Promise((done) => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: "application/json,.json" });
    input.onchange = () => done(input.files?.[0] ?? null);
    input.addEventListener("cancel", () => done(null));
    input.click();
  });
}

/** "Flux Kontext.json" → "Flux Kontext" */
const nameOf = (file: string) => file.replace(/\.json$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Workflow";

/**
 * What makes a node's pictures: the render service's own models, or one of the workspace's ComfyUI workflows. Also where a
 * workflow is added to the workspace or taken out of it, and where the person connects their Comfy Cloud account.
 */
export function MadeWith({ node, ctx, flow, query }: { node: GenElement; ctx: PluginContext; flow: ComfyFlow; query: string }) {
  const { comfy } = flow;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [key, setKey] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const set = (workflow: GenElement["workflow"]) => ctx.api.updateMany([{ id: node.id, patch: { workflow } as Partial<BoardElement> }]);
  const workflows = comfy?.workflows ?? [];
  // a node keeps its workflow's name even after the workflow left the workspace
  const gone = !!node.workflow && !!comfy && !workflows.some((w) => w.id === node.workflow!.id);

  const add = async () => {
    const file = await pickWorkflow();
    if (!file) return;
    setBusy(true); setProblem(null);
    try {
      if (file.size > COMFY_MAX_BYTES) throw new Error(tr("That file is too big or isn't a ComfyUI workflow."));
      const res = await fetch(`/api/boards/${ctx.boardId}/comfy/workflows${query}`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: nameOf(file.name), workflow: await file.text() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data.error && tr(data.error)) ?? tr("Something went wrong"));
      const w = data.workflow as ComfyWorkflowInfo;
      set(nodeWorkflow(w));
      ctx.toast(tr("Workflow added to the workspace. Everyone with edit access can use it."));
      await flow.comfyRefresh();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : tr("Something went wrong"));
    } finally { setBusy(false); }
  };
  const remove = async () => {
    const w = node.workflow;
    if (!w) return;
    setBusy(true); setProblem(null);
    try {
      const res = await fetch(`/api/boards/${ctx.boardId}/comfy/workflows/${w.id}${query}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data.error && tr(data.error)) ?? tr("Something went wrong"));
      set(undefined);
      ctx.toast(tr("Workflow removed from the workspace."));
      await flow.comfyRefresh();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : tr("Something went wrong"));
    } finally { setBusy(false); }
  };
  const connect = async () => {
    setKeyBusy(true); setKeyError(null);
    try {
      const res = await fetch("/api/me/comfy", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: key.trim() }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data.error && tr(data.error)) ?? tr("Couldn't connect"));
      setKey(""); setConnecting(false);
      ctx.toast(tr("Comfy Cloud connected. Workflows you run use your account."));
      await flow.comfyRefresh();
    } catch (e) {
      setKeyError(e instanceof Error ? e.message : tr("Couldn't connect"));
    } finally { setKeyBusy(false); }
  };
  const disconnect = async () => {
    await fetch("/api/me/comfy", { method: "DELETE" }).catch(() => {});
    ctx.toast(tr("Comfy Cloud disconnected."));
    await flow.comfyRefresh();
  };

  return (
    <Section title={tr("Made with")}>
      <div className="flex items-center gap-1">
        <select className="input min-w-0 flex-1 py-1 text-xs" aria-label={tr("Made with")} data-testid="gen-made-with" disabled={busy || genBusy(node)}
          value={node.workflow?.id ?? ""} onChange={(e) => {
            const w = workflows.find((x) => x.id === e.target.value);
            // the words written for the old workflow's ports don't carry over
            set(w ? nodeWorkflow(w) : undefined);
          }}>
          <option value="">{tr("AI render")}</option>
          {workflows.length > 0 && (
            <optgroup label={tr("ComfyUI workflows")}>
              {workflows.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </optgroup>
          )}
          {gone && node.workflow && <option value={node.workflow.id}>{node.workflow.name} ({tr("removed")})</option>}
        </select>
        <button className="btn-outline shrink-0 px-2 py-1 text-xs" data-testid="comfy-add" disabled={busy || !comfy?.signedIn} onClick={add}
          title={tr("Add a ComfyUI workflow: the file ComfyUI makes with File → Export (API)")}>
          <FileUp size={13} /> {busy ? tr("Adding…") : tr("Add workflow")}
        </button>
      </div>
      {problem && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700" role="alert">{problem}</p>}
      {!node.workflow && workflows.length === 0 && (
        <p className="text-[11px] text-slate-500">
          {trj("A node can also run your own ComfyUI workflow on Comfy Cloud. In ComfyUI, save it with {link} and add that file here.", {
            link: <a className="underline" href={EXPORT_HELP} target="_blank" rel="noreferrer">File → Export (API)</a> })}
        </p>
      )}
      {node.workflow && comfy?.signedIn && (
        <div className="space-y-2 rounded-lg border border-slate-200 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 text-xs">
              <KeyRound size={14} className="shrink-0 text-slate-500" />
              {comfy.connected
                ? <span className="truncate" title={tr("Key ending {hint}", { hint: comfy.connected.hint })}>{tr("Your Comfy Cloud")}{" "}<span className="text-slate-400">· …{comfy.connected.hint}</span></span>
                : comfy.enabled
                  ? <span className="truncate text-slate-600">{tr("Using the studio's Comfy Cloud account")}</span>
                  : <span className="text-slate-600">{tr("Connect Comfy Cloud to run workflows")}</span>}
            </span>
            {comfy.connected
              ? <button className="btn-ghost shrink-0 px-2 py-1 text-xs" onClick={disconnect}>{tr("Disconnect")}</button>
              : !connecting && <button className="btn-outline shrink-0 px-2 py-1 text-xs" data-testid="comfy-connect" onClick={() => setConnecting(true)}>{tr("Connect")}</button>}
          </div>
          {connecting && !comfy.connected && (
            <div className="space-y-1.5">
              <p className="text-[11px] text-slate-500">
                {trj("Workflows then run on your own Comfy Cloud account and use its credits. Running them from another app needs a paid Comfy Cloud plan. Create an API key under {link} and paste it here. It's stored encrypted and only used for your runs.", {
                  link: <a className="underline" href={COMFY_KEYS} target="_blank" rel="noreferrer">platform.comfy.org → API Keys</a> })}
              </p>
              <input className="input py-1.5 font-mono text-xs" type="password" autoComplete="off" placeholder={tr("Comfy Cloud API key")} aria-label={tr("Comfy Cloud API key")}
                value={key} onChange={(e) => setKey(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && key.trim()) connect(); }} />
              {keyError && <p className="text-[11px] text-red-700">{keyError}</p>}
              <div className="flex gap-1">
                <button className="btn-primary flex-1 py-1 text-xs" disabled={!key.trim() || keyBusy} onClick={connect}>{keyBusy ? tr("Checking…") : tr("Connect")}</button>
                <button className="btn-ghost py-1 text-xs" onClick={() => { setConnecting(false); setKeyError(null); }}>{tr("Cancel")}</button>
              </div>
            </div>
          )}
        </div>
      )}
      {node.workflow && !gone && (
        <button className="text-[11px] text-slate-400 underline hover:text-slate-600" disabled={busy} onClick={remove}>{tr("Remove this workflow from the workspace")}</button>
      )}
    </Section>
  );
}

const portName = (p: ComfyPort) => tr(p.label);

/** One thing that goes into a workflow node: its picture or words, and the port of the workflow it fills. */
function PortRow({ input, ports, onPort }: { input: ComfyInput; ports: ComfyPort[]; onPort: (key: string) => void }) {
  const src = pictureOf(input.el);
  const kind = feedKind(input.el);
  const mine = ports.filter((p) => p.kind === (input.use === "words" ? "text" : "picture"));
  return (
    <li className="flex items-center gap-2 rounded-md border border-slate-200 p-1.5 text-xs">
      {src ? <img src={src} alt="" className="h-9 w-9 shrink-0 rounded object-cover" />
        : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-slate-100 text-slate-500">{kind === "video" ? <Film size={16} /> : <StickyNote size={16} className="text-amber-500" />}</span>}
      <span className="line-clamp-2 min-w-0 flex-1 text-slate-600">
        {input.use === "words" ? (input.el.type === "embed" ? (input.el as { title?: string }).title : wordsOf(input.el))
          : kind === "video" ? tr("A frame of the video") : input.el.type === "gen" ? tr("Result of another node") : tr("Picture")}
      </span>
      {input.port && mine.length > 1
        ? (
          <select className="input w-28 shrink-0 py-1 text-xs" aria-label={tr("Goes into")} value={input.port.key} onChange={(e) => onPort(e.target.value)}>
            {mine.map((p) => <option key={p.key} value={p.key}>{portName(p)}</option>)}
          </select>
        )
        : <span className={`shrink-0 rounded-md px-2 py-1 ${input.port ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-800"}`}>{input.port ? portName(input.port) : tr("Not used")}</span>}
    </li>
  );
}

/**
 * The panel of an AI image node that runs a ComfyUI workflow, under its "Made with" part: what is joined to it and which port
 * each thing fills, the workflow's texts, the seed, the Run button with how the run is doing, and the picture it shows.
 */
export function WorkflowBody({ node, ctx, flow }: { node: GenElement; ctx: PluginContext; flow: ComfyFlow }) {
  const w = node.workflow!;
  const { comfy } = flow;
  const inp = comfyInputs(node, ctx.elements);
  const [drafts, setDrafts] = useState<Record<string, string>>(w.texts ?? {});
  const last = useRef(`${node.id}:${w.id}`);
  if (last.current !== `${node.id}:${w.id}`) { last.current = `${node.id}:${w.id}`; setDrafts(w.texts ?? {}); }
  const set = (patch: Partial<NonNullable<GenElement["workflow"]>>) => ctx.api.updateMany([{ id: node.id, patch: { workflow: { ...w, ...patch } } as Partial<BoardElement> }]);
  const running = !!flow.running[node.id];
  const busy = running || genBusy(node);
  const can = !!comfy?.enabled && comfy.signedIn && !busy;
  const pic = shownPicture(node);
  const error = flow.errors[node.id];
  const texts = w.ports.filter((p) => p.kind === "text"), pictures = w.ports.filter((p) => p.kind === "picture");
  const joined = (p: ComfyPort) => inp.rows.some((r) => r.port?.key === p.key);
  const empty = pictures.filter((p) => !joined(p));
  const progress = comfyProgress(flow.runs[node.id]);
  const full = (node.pictures?.length ?? 0) >= GEN_MAX_PICTURES;
  return (
    <>
      <Section title={tr("Goes in")}
        hint={!w.ports.length ? tr("This workflow takes nothing from the board: it runs as it was saved.")
          : !inp.rows.length ? tr("Join pictures and notes to this node: each fills one of the workflow's ports.")
            : tr("Each picture fills one of the workflow's Load Image nodes, and each note one of its texts.")}>
        {inp.rows.length > 0 && (
          <ul className="space-y-1" data-testid="comfy-inputs">
            {inp.rows.map((r) => <PortRow key={r.via.id} input={r} ports={w.ports} onPort={(key) => flow.setPort(node.id, r, key)} />)}
          </ul>
        )}
        {empty.length > 0 && (
          <p className="text-[11px] text-slate-500" data-testid="comfy-empty-ports">
            {tr("Nothing joined yet for: {ports}. The workflow then looks for the file it was saved with in the Comfy Cloud account.", { ports: empty.map(portName).join(", ") })}
          </p>
        )}
        <div className="grid grid-cols-3 gap-1">
          <button className="btn-outline px-1 text-xs" disabled={!texts.length} onClick={() => flow.addInput(node.id, "note")}><StickyNote size={13} /> {tr("Note")}</button>
          <button className="btn-outline px-1 text-xs" disabled={!pictures.length} onClick={() => flow.addInput(node.id, "image")}><ImageUp size={13} /> {tr("Picture")}</button>
          <button className="btn-outline px-1 text-xs" disabled={!pictures.length} onClick={() => flow.snipInto(node.id)}><Camera size={13} /> {tr("Screenshot")}</button>
        </div>
      </Section>

      <Section title={tr("The workflow's texts")} hint={!texts.length ? tr("This workflow has no text to change.") : undefined}>
        {texts.map((p) => {
          const fromNotes = joined(p);
          return (
            <label key={p.key} className="block space-y-1 text-xs text-slate-500">
              <span>{portName(p)}{fromNotes ? ` · ${tr("from the joined notes")}` : ""}</span>
              <textarea className="input min-h-14 py-1.5 text-xs disabled:bg-slate-50 disabled:text-slate-500" aria-label={portName(p)} maxLength={4000} disabled={fromNotes}
                value={fromNotes ? inp.texts[p.key] ?? "" : drafts[p.key] ?? p.value ?? ""}
                onChange={(e) => { const next = { ...drafts, [p.key]: e.target.value }; setDrafts(next); set({ texts: next }); }} />
            </label>
          );
        })}
        {w.seeded && (
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={!w.keepSeed} onChange={(e) => set({ keepSeed: e.target.checked ? undefined : true })} />
            {tr("A new result every run (changes the workflow's seed)")}
          </label>
        )}
        <div className="flex gap-1">
          <button className="btn-primary min-w-0 flex-1" data-testid="comfy-run" disabled={!can || full} onClick={() => flow.run(node.id)}>
            <Workflow size={15} />{" "}
            {busy ? `${tr(progress.text)}${progress.queue ? ` (${progress.queue})` : ""}${progress.percent != null ? ` · ${progress.percent}%` : ""}` : tr("Run the workflow")}
          </button>
          {running && (
            <button className="btn-outline shrink-0 px-2" data-testid="comfy-stop" title={tr("Stop the run")} aria-label={tr("Stop the run")} onClick={() => flow.stop(node.id)}><CircleStop size={15} /></button>
          )}
        </div>
        {full && <p className="text-[11px] text-slate-500">{tr("This node is full ({n} pictures). Remove some, or press + to carry on in a new node.", { n: GEN_MAX_PICTURES })}</p>}
      </Section>

      {pic && (
        <Section title={tr("The picture shown")} divided unfolded hint={tr("Press a thumbnail on the node to show another one. The + on the node's right edge carries the shown picture on into a new node.")}>
          <div className="grid grid-cols-2 gap-1">
            <button className="btn-outline px-1 text-xs" onClick={() => flow.toBoard(node.id)} title={tr("Adds the shown picture to the board as a picture of its own")}>
              <SquareArrowOutUpRight size={13} /> {tr("Put on the board")}
            </button>
            <button className="btn-outline px-1 text-xs" disabled={busy} onClick={() => flow.removeShown(node.id)}><Trash2 size={13} /> {tr("Remove")}</button>
          </div>
        </Section>
      )}

      {error && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700" role="alert" data-testid="comfy-error">{error}</p>}
      <p className="text-[11px] text-slate-400">
        <Sparkles size={11} className="mr-1 inline" />
        {tr("What goes into the node is sent to Comfy Cloud, at most {px} px, and the run uses that account's credits. A run can take several minutes; keep this board open until it is done.", { px: RENDER_MAX_SIDE })}
        {comfy?.enabled && comfy.left != null ? " " + tr("{n} runs left today on the studio's account.", { n: comfy.left }) : ""}
      </p>
    </>
  );
}
