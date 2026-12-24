import "server-only";
import { db } from "@/lib/db";
import { open } from "@/lib/auth/secretBox";
import { COMFY_MAX_OUTPUTS, comfyPorts, type ComfyGraph, type ComfyPort, type ComfyRun, type ComfyStatus, type ComfyWorkflowInfo } from "@/lib/board/comfy";

// ComfyUI workflows run on Comfy Cloud (https://cloud.comfy.org) through the Comfy API v2 (https://docs.comfy.org/api-reference/v2/overview),
// with the key kept on the server: the person's own (Connect Comfy Cloud, see ComfyConnection) or the server's COMFY_API_KEY.
// API access needs a paid Comfy Cloud plan, and runs use that account's credits.
//
//  - Pictures go up first (POST /api/v2/assets) and are put into the workflow as asset references in place of file names.
//  - The filled-in workflow is queued (POST /api/v2/jobs). A run can take minutes, so nothing waits here: the board asks how
//    the job is doing (GET /api/v2/jobs/{id}) every few seconds and fetches the pictures once it succeeded.
//
// The same API is served by a self-hosted ComfyUI behind Comfy's API proxy, so COMFY_API_URL can point the server's key at one
// (or at a stand-in, for tests).

export type ComfyCreds = { key: string; own?: boolean };

export class ComfyError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

const base = () => (process.env.COMFY_API_URL || "https://cloud.comfy.org").replace(/\/+$/, "");
const url = (path: string) => `${base()}/api/v2${path}`;
// Cloudflare Workers send no User-Agent unless one is set.
const headers = (key: string) => ({ authorization: `Bearer ${key}`, accept: "application/json", "user-agent": "Schema-comfy/1.0" });

export const comfyServerKey = () => process.env.COMFY_API_KEY || null;

/** The person's own Comfy Cloud key when they connected one, else the server's, else null. */
export async function comfyCredsFor(userId: string): Promise<ComfyCreds | null> {
  const own = await db.comfyConnection.findUnique({ where: { userId } });
  if (own) {
    try {
      return { key: open(own.keyEnc), own: true };
    } catch {
      // sealed with an AUTH_SECRET that has since changed: as if not connected
    }
  }
  const key = comfyServerKey();
  return key ? { key } : null;
}

type Envelope = { error?: { code?: string; message?: string; details?: unknown } };
type NodeErrors = Record<string, { class_type?: string; errors?: { type?: string; message?: string; details?: string }[] }>;

/** "KSampler: value not in list (ckpt_name)" for the first few nodes the service complained about. */
function nodeErrors(map: unknown): string {
  if (!map || typeof map !== "object") return "";
  return Object.entries(map as NodeErrors).slice(0, 3).flatMap(([id, n]) => {
    const e = n?.errors?.[0];
    return e?.message ? [`${n.class_type ?? `node ${id}`}: ${[e.message, e.details].filter(Boolean).join(" (")}${e.details ? ")" : ""}`] : [];
  }).join("; ").slice(0, 400);
}

/** Turns the service's error answer into a message people can act on. */
async function failure(res: Response, creds: ComfyCreds): Promise<ComfyError> {
  const text = await res.text().catch(() => "");
  let env: Envelope = {};
  try { env = JSON.parse(text) as Envelope; } catch { /* a plain body */ }
  const code = env.error?.code ?? "";
  console.error("[comfy]", res.status, code, text.slice(0, 500));
  if (res.status === 401) {
    return new ComfyError(creds.own ? "Comfy Cloud didn't accept your API key. Connect Comfy Cloud again." : "The server's Comfy Cloud key was rejected. An admin needs to check COMFY_API_KEY.", 503);
  }
  if (res.status === 402) return new ComfyError("The Comfy Cloud account is out of credits.", 503);
  if (res.status === 403) return new ComfyError("Comfy Cloud refused this. Running workflows from another app needs a paid Comfy Cloud plan.", 503);
  if (res.status === 413) return new ComfyError("That picture is too big for Comfy Cloud.", 413);
  if (res.status === 422 && code === "missing_asset") return new ComfyError("The workflow loads a picture that isn't in the Comfy Cloud account. Join a picture to each of its picture ports.", 422);
  if (res.status === 422 && (code === "invalid_workflow" || code.startsWith("model_"))) {
    const d = env.error?.details as { node_errors?: unknown } | undefined;
    const why = nodeErrors(d?.node_errors ?? d) || (env.error?.message ?? "").slice(0, 300);
    return new ComfyError(`Comfy Cloud can't run this workflow${why ? `: ${why}` : "."}`, 422);
  }
  if (res.status === 429) {
    return new ComfyError(code === "queue_full" || code === "rate_limited" || !code ? "Comfy Cloud is busy. Try again in a minute."
      : "Comfy Cloud isn't taking runs from this account right now. Check that its plan is active.", 429);
  }
  if (res.status === 400 || res.status === 422) return new ComfyError(`Comfy Cloud couldn't take that${env.error?.message ? `: ${env.error.message.slice(0, 300)}` : "."}`, 422);
  return new ComfyError("Comfy Cloud had a problem. Try again.");
}

async function call(creds: ComfyCreds, path: string, init: RequestInit & { timeout?: number } = {}): Promise<Response> {
  try {
    return await fetch(url(path), { ...init, headers: { ...headers(creds.key), ...init.headers }, signal: AbortSignal.timeout(init.timeout ?? 30_000) });
  } catch (e) {
    if (e instanceof Error && e.name === "TimeoutError") throw new ComfyError("Comfy Cloud took too long to answer. Try again.", 504);
    throw new ComfyError("Couldn't reach Comfy Cloud.");
  }
}

/**
 * Whether Comfy Cloud accepts this key. It has no call that only checks a key, so this asks whether a file that can't exist is
 * there: a wrong key is turned away (401) before the file is looked for.
 */
export async function comfyKeyWorks(key: string): Promise<boolean> {
  const res = await call({ key }, `/assets/by-hash/blake3:${"0".repeat(64)}`, { method: "HEAD", timeout: 15_000 });
  return res.status !== 401;
}

/** Sends a picture to the account and answers what goes into the workflow in place of a file name. */
export async function comfyUpload(creds: ComfyCreds, file: Blob, name: string): Promise<unknown> {
  // the file goes last: the service reads the other fields first
  const form = new FormData();
  form.append("content_type", file.type || "image/png");
  form.append("file_path", name);
  form.append("file", file, name);
  const res = await call(creds, "/assets", { method: "POST", body: form, timeout: 60_000 });
  if (!res.ok) throw await failure(res, creds);
  const a = (await res.json().catch(() => null)) as { id?: string; hash?: string | null; file_path?: string | null } | null;
  if (!a?.id) throw new ComfyError("Comfy Cloud didn't keep the picture. Try again.");
  return { __type: "core/ASSET", info: { id: a.id, ...(a.hash && { hash: a.hash }), file_path: a.file_path ?? name } };
}

type Job = {
  id?: string; status?: ComfyStatus; queue_position?: number | null;
  progress?: { value?: number; current_node_class?: string | null; message?: string | null } | null;
  outputs?: { id?: string; name?: string; type?: string; content_type?: string; size_bytes?: number }[];
  error?: { code?: string; message?: string; class_type?: string | null; node_errors?: unknown } | null;
};

const isPicture = (o: NonNullable<Job["outputs"]>[number]) => !!o.id && (o.type === "image" || !!o.content_type?.startsWith("image/"));

/** A job as the board follows it. */
function runOf(job: Job): ComfyRun {
  if (!job.id || !job.status) throw new ComfyError("Comfy Cloud gave an answer the board can't read. Try again.");
  const run: ComfyRun = { job: job.id, status: job.status, queue: job.queue_position ?? null };
  if (job.progress && typeof job.progress.value === "number") run.progress = { value: job.progress.value, ...(job.progress.current_node_class && { node: job.progress.current_node_class }) };
  if (job.status === "succeeded") {
    const outs = job.outputs ?? [];
    run.pictures = outs.filter(isPicture).slice(0, COMFY_MAX_OUTPUTS).map((o) => ({ id: o.id!, name: o.name ?? "picture.png", type: o.content_type ?? "image/png", bytes: o.size_bytes ?? 0 }));
    run.others = outs.length - outs.filter(isPicture).length;
  }
  if (job.status === "failed") {
    const e = job.error;
    const why = nodeErrors(e?.node_errors) || [e?.class_type, e?.message].filter(Boolean).join(": ").slice(0, 400);
    run.error = `The workflow stopped with an error${why ? `: ${why}` : "."}`;
  }
  if (job.status === "expired") run.error = "The run took longer than the Comfy Cloud plan allows.";
  if (job.status === "canceled") run.error = "The run was stopped.";
  return run;
}

/** Queues a workflow (API format, already filled in). */
export async function comfySubmit(creds: ComfyCreds, workflow: ComfyGraph): Promise<ComfyRun> {
  const res = await call(creds, "/jobs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ workflow }) });
  if (!res.ok) throw await failure(res, creds);
  return runOf(((await res.json().catch(() => null)) ?? {}) as Job);
}

const JOB_ID = /^[\w-]{6,80}$/;

/** How a job is doing; null when the account has no such job. */
export async function comfyJob(creds: ComfyCreds, id: string, cancel = false): Promise<ComfyRun | null> {
  if (!JOB_ID.test(id)) return null;
  const res = await call(creds, `/jobs/${id}${cancel ? "/cancel" : ""}`, { method: cancel ? "POST" : "GET" });
  if (res.status === 404) return null;
  if (!res.ok) throw await failure(res, creds);
  return runOf(((await res.json().catch(() => null)) ?? {}) as Job);
}

/** A picture a job made. The service answers with the bytes or sends on to a signed link, which is read without the key. */
export async function comfyOutput(creds: ComfyCreds, asset: string): Promise<Response> {
  if (!JOB_ID.test(asset)) throw new ComfyError("No such picture.", 404);
  let res = await call(creds, `/assets/${asset}/content`, { redirect: "manual", headers: { accept: "*/*" }, timeout: 60_000 });
  const next = res.headers.get("location");
  if (res.status >= 300 && res.status < 400 && next) {
    const to = new URL(next, url("/"));
    // the service's own address goes with the key again; a signed link elsewhere without it
    res = to.origin === new URL(base()).origin ? await call(creds, to.pathname.replace(/^\/api\/v2/, "") + to.search, { headers: { accept: "*/*" }, timeout: 60_000 })
      : await fetch(to, { signal: AbortSignal.timeout(60_000) }).catch(() => { throw new ComfyError("Couldn't download the picture from Comfy Cloud."); });
  }
  if (!res.ok || !res.body) throw res.status === 404 ? new ComfyError("Comfy Cloud no longer has that picture. Run the workflow again.", 404) : new ComfyError("Couldn't download the picture from Comfy Cloud.");
  return res;
}

const SELECT = { id: true, name: true, ports: true, seeded: true } as const;
const info = (w: { id: string; name: string; ports: string; seeded: boolean }): ComfyWorkflowInfo => {
  let ports: ComfyPort[] = [];
  try { ports = JSON.parse(w.ports) as ComfyPort[]; } catch { /* shown with no ports */ }
  return { id: w.id, name: w.name, ports, seeded: w.seeded };
};

/** The workspace's workflows, newest first. */
export async function comfyWorkflows(workspaceId: string): Promise<ComfyWorkflowInfo[]> {
  return (await db.comfyWorkflow.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" }, take: 100, select: SELECT })).map(info);
}

/** Keeps a workflow for the workspace. */
export async function comfyAddWorkflow(workspaceId: string, userId: string, name: string, graph: ComfyGraph): Promise<ComfyWorkflowInfo> {
  const { ports, seeds } = comfyPorts(graph);
  return info(await db.comfyWorkflow.create({
    data: { workspaceId, userId, name, graph: JSON.stringify(graph), ports: JSON.stringify(ports), seeded: seeds.length > 0 },
    select: SELECT,
  }));
}
