// ComfyUI workflows on AI image nodes. A workflow exported from ComfyUI in API format is a graph of nodes; the ones that load a
// picture or hold a prompt become the node's ports, so the pictures and notes joined to the node on the board fill them in.
// The workflow then runs on Comfy Cloud (see src/lib/comfy.ts) and its pictures land on the node. Kept free of React so it
// can be tested.
import { genInputs, wordsOf, type GenInput } from "./gen";
import type { BoardElement, EmbedElement, GenElement } from "./types";

/** A workflow in ComfyUI's API format: nodes by id, each with its class and its inputs (a value, or a link `[node id, output]`). */
export type ComfyGraph = Record<string, { class_type: string; inputs: Record<string, unknown>; _meta?: { title?: string } }>;

/** Something a workflow takes from the board: a picture one of its Load Image nodes reads, or a text one of its nodes holds. */
export type ComfyPort = {
  /** "<node id>.<input name>" */
  key: string;
  kind: "picture" | "text";
  label: string;
  /** For a text: the words the workflow came with (shortened), used when nothing else is given. */
  value?: string;
};

/** A workflow as the board knows it: its name, what it takes, and whether it has seeds to change between runs. */
export type ComfyWorkflowInfo = { id: string; name: string; ports: ComfyPort[]; seeded: boolean };

/** The biggest workflow file taken, the most nodes in one, and the most ports of each kind shown. */
export const COMFY_MAX_BYTES = 512 * 1024;
export const COMFY_MAX_NODES = 800;
export const COMFY_MAX_PORTS = 8;
/** The most pictures of one run that are kept on a node. */
export const COMFY_MAX_OUTPUTS = 8;

export class ComfyFormatError extends Error {}

const PICTURE_CLASSES = new Set(["LoadImage", "LoadImageMask"]);
const TEXT_FIELDS = new Set(["text", "prompt", "positive", "negative", "positive_prompt", "negative_prompt", "text_g", "text_l", "clip_l", "t5xxl", "string"]);
const VALUE_CLASSES = /^Primitive(String|StringMultiline)$/;
const SEED_FIELDS = new Set(["seed", "noise_seed"]);

const isLink = (v: unknown): v is [string | number, number] => Array.isArray(v) && v.length === 2 && (typeof v[0] === "string" || typeof v[0] === "number") && typeof v[1] === "number";
const byId = (a: string, b: string) => (Number(a) - Number(b)) || a.localeCompare(b);

/**
 * Checks that `json` is a workflow in API format and returns it. A workflow saved the usual way (with `nodes` and `links`) is
 * turned away with how to export the right file.
 */
export function comfyGraph(json: unknown): ComfyGraph {
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new ComfyFormatError("That file isn't a ComfyUI workflow.");
  const o = json as Record<string, unknown>;
  if (Array.isArray(o.nodes) && ("links" in o || "last_node_id" in o)) {
    throw new ComfyFormatError("That is the workflow as ComfyUI saves it. In ComfyUI, use File → Export (API) and add that file instead.");
  }
  // a file that wraps the graph, as some tools save it
  if (o.prompt && typeof o.prompt === "object" && !("class_type" in (o.prompt as object))) return comfyGraph(o.prompt);
  const ids = Object.keys(o);
  if (!ids.length) throw new ComfyFormatError("That workflow has no nodes.");
  if (ids.length > COMFY_MAX_NODES) throw new ComfyFormatError("That workflow has too many nodes.");
  const graph: ComfyGraph = {};
  for (const id of ids) {
    const n = o[id] as { class_type?: unknown; inputs?: unknown; _meta?: { title?: unknown } } | null;
    if (!n || typeof n !== "object" || typeof n.class_type !== "string") throw new ComfyFormatError("That file isn't a ComfyUI workflow in API format.");
    const inputs = n.inputs && typeof n.inputs === "object" && !Array.isArray(n.inputs) ? (n.inputs as Record<string, unknown>) : {};
    graph[id] = { class_type: n.class_type, inputs, ...(typeof n._meta?.title === "string" && { _meta: { title: n._meta.title } }) };
  }
  return graph;
}

/** Which text nodes end up as a sampler's positive or negative prompt, following the links back from every `positive` and `negative` input. */
function promptRoles(graph: ComfyGraph) {
  const roles = new Map<string, "positive" | "negative">();
  const walk = (id: string, role: "positive" | "negative", depth: number, seen: Set<string>) => {
    const n = graph[id];
    if (!n || seen.has(id) || depth > 6) return;
    seen.add(id);
    if (!roles.has(id)) roles.set(id, role);
    for (const [name, v] of Object.entries(n.inputs)) {
      // a node that takes both (a ControlNet, say) passes each on by its own name
      if (isLink(v) && !(name === (role === "positive" ? "negative" : "positive"))) walk(String(v[0]), role, depth + 1, seen);
    }
  };
  for (const n of Object.values(graph)) {
    for (const role of ["positive", "negative"] as const) {
      const v = n.inputs[role];
      if (isLink(v)) walk(String(v[0]), role, 0, new Set());
    }
  }
  return roles;
}

/**
 * What a workflow takes from the board. Pictures: the `image` of every Load Image node. Texts: the prompt-like text inputs that
 * hold words (not the ones fed by another node). The names are the nodes' titles in ComfyUI; a text node still carrying its
 * default title is named after the sampler input it leads to (Prompt, Negative prompt).
 */
export function comfyPorts(graph: ComfyGraph): { ports: ComfyPort[]; seeds: string[] } {
  const roles = promptRoles(graph);
  const pictures: ComfyPort[] = [], texts: (ComfyPort & { rank: number })[] = [], seeds: string[] = [];
  for (const id of Object.keys(graph).sort(byId)) {
    const n = graph[id];
    const title = n._meta?.title?.trim() ?? "";
    if (PICTURE_CLASSES.has(n.class_type) && typeof n.inputs.image === "string") {
      pictures.push({ key: `${id}.image`, kind: "picture", label: title && title !== "Load Image" ? title : n.class_type === "LoadImageMask" ? "Mask" : "Image" });
    }
    const fields = Object.entries(n.inputs).filter(([name, v]) => typeof v === "string"
      && (TEXT_FIELDS.has(name) || (name === "value" && VALUE_CLASSES.test(n.class_type))) && !PICTURE_CLASSES.has(n.class_type));
    for (const [name, v] of fields) {
      const role = roles.get(id);
      const plain = !title || /^CLIP Text Encode/i.test(title) || title === n.class_type;
      const base = plain ? (role === "negative" ? "Negative prompt" : role === "positive" ? "Prompt" : title || "Text") : title;
      texts.push({
        key: `${id}.${name}`, kind: "text", label: fields.length > 1 ? `${base} (${name})` : base, value: (v as string).slice(0, 2000),
        rank: role === "positive" ? 0 : role === "negative" ? 2 : 1,
      });
    }
    for (const [name, v] of Object.entries(n.inputs)) if (SEED_FIELDS.has(name) && typeof v === "number") seeds.push(`${id}.${name}`);
  }
  texts.sort((a, b) => a.rank - b.rank);
  // ports with the same name get a number, so they can be told apart
  const named = [...pictures.slice(0, COMFY_MAX_PORTS), ...texts.slice(0, COMFY_MAX_PORTS).map(({ rank: _, ...p }) => p)];
  const count = new Map<string, number>(), nth = new Map<string, number>();
  for (const p of named) count.set(`${p.kind}:${p.label}`, (count.get(`${p.kind}:${p.label}`) ?? 0) + 1);
  const ports = named.map((p) => {
    const k = `${p.kind}:${p.label}`;
    if (count.get(k) === 1) return p;
    nth.set(k, (nth.get(k) ?? 0) + 1);
    return { ...p, label: `${p.label} ${nth.get(k)}` };
  });
  return { ports, seeds };
}

/**
 * A copy of the workflow with the board's pictures and words filled in: `pictures` and `texts` by port key (a picture is
 * whatever the service takes in place of a file name), and, with `seed`, every seed changed so the run makes something new.
 * Only the workflow's own ports are filled; anything else is left alone.
 */
export function fillWorkflow(graph: ComfyGraph, fill: { pictures?: Record<string, unknown>; texts?: Record<string, string>; seed?: number }): ComfyGraph {
  const out: ComfyGraph = JSON.parse(JSON.stringify(graph));
  const { ports, seeds } = comfyPorts(graph);
  const set = (key: string, value: unknown) => {
    const dot = key.lastIndexOf(".");
    out[key.slice(0, dot)].inputs[key.slice(dot + 1)] = value;
  };
  for (const p of ports) {
    const v = p.kind === "picture" ? fill.pictures?.[p.key] : fill.texts?.[p.key];
    if (v !== undefined) set(p.key, v);
  }
  if (fill.seed !== undefined) seeds.forEach((key, i) => set(key, (Math.floor(fill.seed!) + i) % Number.MAX_SAFE_INTEGER));
  return out;
}

/** What a node keeps of its workflow (see GenElement.workflow). */
export type NodeWorkflow = NonNullable<GenElement["workflow"]>;
export const nodeWorkflow = (w: ComfyWorkflowInfo): NodeWorkflow => ({ id: w.id, name: w.name, ports: w.ports, ...(w.seeded && { seeded: true }) });

/** One thing joined to a workflow node, and the port it goes into (none when the workflow has no port left for it). */
export type ComfyInput = GenInput & { port: ComfyPort | null };

/**
 * Where everything joined to a workflow node goes. A connector that names a port (its `meta.port`) goes there. The others take
 * the ports in order: each picture the first picture port still free, each note the first text port still free. Notes can share a
 * text port (their words are put together), so notes past the last free port join the first one; pictures past the last
 * picture port go nowhere.
 */
export function comfyInputs(g: GenElement, elements: BoardElement[]) {
  const ports = g.workflow?.ports ?? [];
  const of = (kind: ComfyPort["kind"]) => ports.filter((p) => p.kind === kind);
  const kindOf = (i: GenInput): ComfyPort["kind"] => (i.use === "words" ? "text" : "picture");
  const inputs = genInputs(g, elements).inputs;
  const taken = new Set<string>();
  const placed = new Map<string, ComfyPort | null>();
  for (const i of inputs) {
    const named = of(kindOf(i)).find((p) => p.key === i.via.meta?.port);
    // one picture a port: the first connector that names it has it
    if (named && (named.kind === "text" || !taken.has(named.key))) { placed.set(i.via.id, named); taken.add(named.key); }
  }
  for (const i of inputs) {
    if (placed.has(i.via.id)) continue;
    const mine = of(kindOf(i));
    const free = mine.find((p) => !taken.has(p.key)) ?? (i.use === "words" ? mine[0] : undefined) ?? null;
    placed.set(i.via.id, free);
    if (free) taken.add(free.key);
  }
  const rows: ComfyInput[] = inputs.map((i) => ({ ...i, port: placed.get(i.via.id) ?? null }));
  const words = (e: BoardElement) => (e.type === "embed" ? (e as EmbedElement).title ?? "" : wordsOf(e));
  /** The picture that goes into each picture port, by port key. */
  const pictures = new Map<string, BoardElement>();
  /** The words for each text port that has any: the notes joined to it, else what was written on the node for it. */
  const texts: Record<string, string> = {};
  for (const r of rows) {
    if (!r.port) continue;
    if (r.port.kind === "picture") pictures.set(r.port.key, r.el);
    else texts[r.port.key] = [texts[r.port.key], words(r.el)].filter(Boolean).join(". ");
  }
  for (const p of of("text")) {
    const own = g.workflow?.texts?.[p.key];
    if (texts[p.key] === undefined && own !== undefined) texts[p.key] = own;
  }
  return { rows, pictures, texts, unused: rows.filter((r) => !r.port).length };
}

/** What Comfy Cloud says a job is doing; the last four are final. */
export type ComfyStatus = "queued" | "running" | "canceling" | "succeeded" | "canceled" | "failed" | "expired";
export const comfyDone = (s: ComfyStatus) => s === "succeeded" || s === "canceled" || s === "failed" || s === "expired";

/** A run as the board follows it. */
export type ComfyRun = {
  job: string;
  status: ComfyStatus;
  /** Place in the queue while it waits, when the service says. */
  queue?: number | null;
  /** How far along it is, 0 to 1, and the node it is on, when the service says. */
  progress?: { value: number; node?: string } | null;
  /** The pictures it made, once it succeeded: each is fetched through the board (see the run's output route). */
  pictures?: { id: string; name: string; type: string; bytes: number }[];
  /** How many other files it made that the board doesn't take (videos, audio…). */
  others?: number;
  error?: string;
};

/** "Waiting in line (3rd)", "Running · 40%"… for the node's panel. */
export function comfyProgress(run: Pick<ComfyRun, "status" | "queue" | "progress"> | undefined): { text: "Starting…" | "Waiting in line" | "Running" | "Stopping…" | "Fetching the pictures…"; percent?: number; queue?: number } {
  if (!run) return { text: "Starting…" };
  if (run.status === "queued") return { text: "Waiting in line", ...(run.queue != null && run.queue > 0 && { queue: run.queue }) };
  if (run.status === "canceling") return { text: "Stopping…" };
  if (run.status === "running") return { text: "Running", ...(run.progress && { percent: Math.round(Math.min(1, Math.max(0, run.progress.value)) * 100) }) };
  return { text: "Fetching the pictures…" };
}
