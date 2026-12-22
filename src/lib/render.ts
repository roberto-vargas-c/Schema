import "server-only";
import { FIDELITY, MAX_REFS, modelFor, sizeOf, styleById, type Fidelity, type RenderSize } from "@/lib/board/render";
import { fetchPublic, readLimited } from "@/lib/safeFetch";
import { stockPictures, stockSearches, type StockPicture } from "@/lib/board/extract";

// AI renders go through one of two image services, with the key kept on the server:
//
//  Magnific (https://www.magnific.com, the former Freepik API), with MAGNIFIC_API_KEY:
//   - Renders: Mystic by default (or the model the person picks, see RENDER_MODELS), with the selection as its structure reference (how closely it follows comes from "Follow the drawing")
//     and the reference picture, if any, as its style reference.
//   - Variations: Mystic again, with the render as both structure and style reference.
//   - Repaints and whole-picture edits: FLUX.2 Klein by default (or FLUX.2 Pro, Seedream 4.5 Edit, GPT Image 2 at low quality), which edits from up to 4 pictures. Magnific has no masked inpainting, so the
//     marked part is shown to it in a second picture, highlighted, and the board keeps the rest of the original (see RenderPanel).
//   - Upscale: Magnific's creative upscaler, 2×.
//   Each call uses credits from the Magnific organization's API balance.
//
//  fal.ai (https://fal.ai), with FAL_KEY: Nano Banana edit for renders, variations and whole-picture edits, FLUX.1 [pro] Fill for
//  repaints. No upscaling.
//
// With both keys, Magnific is used unless RENDER_PROVIDER is "fal". Someone who connected their own Magnific account (their API key,
// see MagnificConnection) renders with that key instead, on their own credits.

export type Provider = "magnific" | "fal";
/** Which service a render goes to, and with whose key. */
export type Creds = { provider: Provider; key: string; own?: boolean };

export function renderProvider(): Provider | null {
  const m = !!process.env.MAGNIFIC_API_KEY, f = !!process.env.FAL_KEY;
  if (process.env.RENDER_PROVIDER === "fal" && f) return "fal";
  return m ? "magnific" : f ? "fal" : null;
}
export const renderEnabled = () => renderProvider() !== null;

/** The server's own key, if it has one. */
export function serverCreds(): Creds | null {
  const p = renderProvider();
  return p ? { provider: p, key: (p === "magnific" ? process.env.MAGNIFIC_API_KEY : process.env.FAL_KEY)! } : null;
}

export class RenderError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

export const dataUri = (bytes: ArrayBuffer | Uint8Array, type: string) => `data:${type};base64,${Buffer.from(bytes as ArrayBuffer).toString("base64")}`;
const base64Of = (uri: string) => uri.slice(uri.indexOf(",") + 1);
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const NAME = { magnific: "Magnific", fal: "fal.ai" };
const KEY = { magnific: "MAGNIFIC_API_KEY", fal: "FAL_KEY" };

/** Turns a service's error answer into a message people can act on. */
function failure(p: Provider, status: number, detail: string): RenderError {
  console.error("[render]", p, status, detail.slice(0, 500));
  if (status === 401 || status === 403) return new RenderError(`The server's ${NAME[p]} key was rejected. An admin needs to check ${KEY[p]}.`, 503);
  if (status === 402 || /balance|billing|credit|quota|plan/i.test(detail)) return new RenderError(`The ${NAME[p]} account is out of credit. An admin needs to add credit.`, 503);
  if (status === 429) return new RenderError("The render service is busy. Try again in a minute.", 429);
  if (status === 400 || status === 422) return new RenderError("The render service couldn't use that picture or prompt. Try other words.", 422);
  return new RenderError("The render service had a problem. Try again.");
}

async function post(p: Provider, url: string, init: RequestInit, timeout: number) {
  try {
    return await fetch(url, { ...init, method: "POST", signal: AbortSignal.timeout(timeout) });
  } catch (e) {
    if (e instanceof Error && e.name === "TimeoutError") throw new RenderError("The render took too long. Try again, or with fewer pictures.", 504);
    throw new RenderError(`Couldn't reach ${NAME[p]}.`);
  }
}

/** A picture the service answered with, as a data URI; links are downloaded (public addresses only, at most 40 MB). */
async function inline(url: string): Promise<string> {
  if (url.startsWith("data:image/")) return url;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") throw new Error("not https");
    const { res } = await fetchPublic(u, { timeoutMs: 60_000 });
    if (!res.ok) throw new Error(String(res.status));
    const type = (res.headers.get("content-type") ?? "image/png").split(";")[0];
    return dataUri(await readLimited(res, 40 * 1024 * 1024), type.startsWith("image/") ? type : "image/png");
  } catch (e) {
    console.error("[render] download", e);
    throw new RenderError("Couldn't download the picture the render service made.");
  }
}

/** Runs `n` calls side by side and keeps the pictures that came out; fails only if none did. */
async function several(n: number, one: () => Promise<string[]>) {
  const all = await Promise.allSettled(Array.from({ length: n }, one));
  const ok = all.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  if (!ok.length) throw (all.find((r) => r.status === "rejected") as PromiseRejectedResult).reason;
  return ok;
}

// ── Magnific ────────────────────────────────────────────────────────────────

// MAGNIFIC_API_URL only for testing against a stand-in service
const magnificUrl = (path: string) => `${process.env.MAGNIFIC_API_URL || "https://api.magnific.com"}${path}`;
// Cloudflare Workers send no User-Agent unless one is set, and requests without one can be turned away by the API's edge.
const magnificHeaders = (key: string) => ({ "x-magnific-api-key": key, accept: "application/json", "user-agent": "Schema-render/1.0" });

/** Starts a Magnific task and waits for it (Magnific's tasks are asynchronous: CREATED → IN_PROGRESS → COMPLETED or FAILED). */
async function magnific(key: string, path: string, body: Record<string, unknown>): Promise<string[]> {
  const headers = { ...magnificHeaders(key), "content-type": "application/json" };
  const res = await post("magnific", magnificUrl(path), { headers, body: JSON.stringify(body) }, 60_000);
  if (!res.ok) throw failure("magnific", res.status, await res.text().catch(() => ""));
  type Task = { data?: { task_id?: string; status?: string; generated?: string[]; has_nsfw?: boolean[] } };
  let task = ((await res.json().catch(() => null)) as Task | null)?.data;
  const id = task?.task_id;
  if (!id) throw new RenderError("Magnific didn't start the render. Try again.");
  const deadline = Date.now() + 170_000;
  for (let wait = 1500; task?.status !== "COMPLETED" && task?.status !== "FAILED"; wait = Math.min(4000, wait * 1.3)) {
    if (Date.now() > deadline) throw new RenderError("The render took too long. Try again, or with fewer pictures.", 504);
    await sleep(wait);
    const r = await fetch(magnificUrl(`${path}/${id}`), { headers, signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (!r) continue;
    if (!r.ok) {
      if (r.status >= 500 || r.status === 429) continue;
      throw failure("magnific", r.status, await r.text().catch(() => ""));
    }
    task = ((await r.json().catch(() => null)) as Task | null)?.data;
  }
  if (task.status === "FAILED") throw new RenderError("Magnific couldn't make this picture. Try other words or another picture.", 422);
  const urls = (task.generated ?? []).filter((u, i) => u && !task!.has_nsfw?.[i]);
  if (!urls.length) throw new RenderError("Magnific returned no picture for this prompt (it may have been filtered). Try other words.", 422);
  return Promise.all(urls.map(inline));
}

/** The nearest of a service's named aspect ratios to "w:h". */
function nearestNamed(aspect: string, names: [string, number][]) {
  const [w, h] = aspect.split(":").map(Number);
  const r = Math.log(w / h);
  return names.reduce((a, b) => (Math.abs(Math.log(b[1]) - r) < Math.abs(Math.log(a[1]) - r) ? b : a))[0];
}
const MYSTIC_RATIOS: [string, number][] = [["square_1_1", 1], ["classic_4_3", 4 / 3], ["traditional_3_4", 3 / 4], ["widescreen_16_9", 16 / 9],
  ["social_story_9_16", 9 / 16], ["smartphone_horizontal_20_9", 20 / 9], ["smartphone_vertical_9_20", 9 / 20], ["standard_3_2", 3 / 2],
  ["portrait_2_3", 2 / 3], ["horizontal_2_1", 2], ["vertical_1_2", 1 / 2], ["social_5_4", 5 / 4], ["social_post_4_5", 4 / 5]];
const KLEIN_RATIOS: [string, number][] = [["square_1_1", 1], ["widescreen_16_9", 16 / 9], ["social_story_9_16", 9 / 16], ["portrait_2_3", 2 / 3],
  ["traditional_3_4", 3 / 4], ["vertical_1_2", 1 / 2], ["horizontal_2_1", 2], ["social_post_4_5", 4 / 5], ["standard_3_2", 3 / 2], ["classic_4_3", 4 / 3]];

const SEEDREAM_RATIOS: [string, number][] = [["square_1_1", 1], ["widescreen_16_9", 16 / 9], ["social_story_9_16", 9 / 16], ["portrait_2_3", 2 / 3],
  ["traditional_3_4", 3 / 4], ["standard_3_2", 3 / 2], ["classic_4_3", 4 / 3], ["cinematic_21_9", 21 / 9]];
const GPT_RATIOS: [string, number][] = [["square_1_1", 1], ["classic_4_3", 4 / 3], ["traditional_3_4", 3 / 4], ["widescreen_16_9", 16 / 9],
  ["social_story_9_16", 9 / 16], ["film_horizontal_21_9", 21 / 9], ["standard_3_2", 3 / 2], ["portrait_2_3", 2 / 3], ["horizontal_2_1", 2]];

/** Width and height for "w:h" with the longest side `side`, in steps of 16 px. */
function sizeFor(aspect: string, side: number) {
  const [w, h] = aspect.split(":").map(Number);
  const k = side / Math.max(w, h);
  return { width: Math.max(256, Math.round((w * k) / 16) * 16), height: Math.max(256, Math.round((h * k) / 16) * 16) };
}

/**
 * A picture from Magnific's instruction-following models (FLUX.2 Pro, Seedream 4.5 Edit, GPT Image 2, FLUX.2 Klein), which take the prompt
 * and up to 4 pictures (base64, Seedream 5), the first being the one to work from; with no pictures, from the words alone.
 * `size` is one the model makes (see RENDER_MODELS); Seedream has one size only.
 */
function magnificEdit(key: string, model: string, prompt: string, images: string[], aspect: string, size: RenderSize) {
  const pics = images.map(base64Of);
  const inputs = Object.fromEntries(pics.map((b, i) => [i ? `input_image_${i + 1}` : "input_image", b]));
  if (model === "flux-2-pro") return magnific(key, "/v1/ai/text-to-image/flux-2-pro", { prompt, ...inputs, ...sizeFor(aspect, size === "1k" ? 1024 : 1440) });
  if (model === "seedream-4.5" && !pics.length) {
    // Seedream's edit endpoint needs a picture; with words only it's its text-to-image one
    return magnific(key, "/v1/ai/text-to-image/seedream-v4-5", { prompt: prompt.slice(0, 4096), aspect_ratio: nearestNamed(aspect, SEEDREAM_RATIOS) });
  }
  if (model === "seedream-4.5") {
    return magnific(key, "/v1/ai/text-to-image/seedream-v4-5-edit", { prompt: prompt.slice(0, 4096), reference_images: pics, aspect_ratio: nearestNamed(aspect, SEEDREAM_RATIOS) });
  }
  if (model === "gpt-image-2-low") {
    // the price goes by quality (low is the cheapest) and, without pictures, by resolution; its edit endpoint needs a picture
    const gpt = { prompt: prompt.slice(0, 32000), quality: "low", resolution: size, aspect_ratio: nearestNamed(aspect, GPT_RATIOS), output_format: "jpeg" };
    return pics.length
      ? magnific(key, "/v1/ai/text-to-image/gpt-image-2-edit", { ...gpt, reference_images: pics })
      : magnific(key, "/v1/ai/text-to-image/gpt-image-2", gpt);
  }
  return magnific(key, "/v1/ai/text-to-image/flux-2-klein", {
    prompt, ...inputs, aspect_ratio: nearestNamed(aspect, KLEIN_RATIOS), resolution: size === "1k" ? "1k" : "2k", output_format: "jpeg", safety_tolerance: 2,
  });
}

/** How strongly Mystic keeps to the drawing, for each "Follow the drawing" choice. */
const STRUCTURE: Record<Fidelity, number> = { exact: 90, balanced: 65, free: 40 };

/** Mystic is told what the picture is, not what to do: the look, the person's words, and what to leave out. */
function mysticPrompt(o: { prompt: string; style?: string; variation: boolean }) {
  const look = styleById(o.style)?.prompt ?? "a photorealistic architectural visualization";
  return clean(`${o.variation ? "An alternative take on this architectural image, with slightly different light, planting and details: " : ""}${look}.
    ${o.prompt ? `${o.prompt}.` : ""} Clean architectural image, no text, labels, annotations, watermarks or drawing borders.`);
}

// ── fal.ai ──────────────────────────────────────────────────────────────────

const FAL_RENDER_MODEL = () => process.env.RENDER_MODEL || "fal-ai/nano-banana/edit";
const FAL_EDIT_MODEL = () => process.env.RENDER_EDIT_MODEL || "fal-ai/flux-pro/v1/fill";

async function fal(key: string, model: string, input: Record<string, unknown>): Promise<string[]> {
  // FAL_RUN_URL only for testing against a stand-in service
  const res = await post("fal", `${process.env.FAL_RUN_URL || "https://fal.run"}/${model}`, {
    headers: { Authorization: `Key ${key}`, "content-type": "application/json" },
    // sync_mode: the pictures come back in the answer and fal doesn't keep them in its request history.
    body: JSON.stringify({ ...input, sync_mode: true }),
  }, 150_000);
  if (!res.ok) throw failure("fal", res.status, await res.text().catch(() => ""));
  const out = (await res.json().catch(() => null)) as { images?: { url: string }[]; has_nsfw_concepts?: boolean[] } | null;
  const urls = (out?.images ?? []).filter((im, i) => im?.url && !out?.has_nsfw_concepts?.[i]).map((im) => im.url);
  if (!urls.length) throw new RenderError("The render service returned no picture for this prompt (it may have been filtered). Try other words.", 422);
  return Promise.all(urls.map(inline));
}

/** "second", "third"… for the nth picture sent (1 is the first). */
const ORDINAL = ["first", "second", "third", "fourth", "fifth", "sixth"];
const ordinals = (from: number, n: number) => {
  const w = Array.from({ length: n }, (_, i) => ORDINAL[from + i - 1] ?? `${from + i}th`);
  return w.length > 1 ? `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]} images` : `${w[0]} image`;
};

/**
 * The instruction an instruction-following model gets for a render: what the drawing is (when there is one), the look, how closely to
 * follow it, what the reference pictures (sent after the drawing) are for, and the brief.
 */
export function renderPrompt(o: { prompt: string; style?: string; fidelity: Fidelity; refs: number; drawing?: boolean; variation: boolean; sheet?: boolean }) {
  const look = styleById(o.style)?.prompt;
  const keep = FIDELITY.find((f) => f.id === o.fidelity)!.prompt;
  if (o.variation) {
    return clean(`Make a new version of this architectural image: the same building seen from the same viewpoint, with the same composition. ${keep}
      Vary the lighting, weather, materials details, planting and people slightly so it reads as an alternative take.
      ${o.prompt ? `Also: ${o.prompt}.` : ""}`);
  }
  const drawing = o.drawing !== false;
  const refs = o.refs
    ? drawing
      ? `Match the materials, colors, light and mood of the ${ordinals(2, o.refs)}, but not their buildings or layout.`
      : `Use the ${ordinals(1, o.refs)} as references for the design, materials, light and mood.`
    : "";
  // more references than the model reads: the last picture holds several of them
  const sheet = o.refs && o.sheet ? "The last image is a sheet of several separate reference pictures side by side: take from each of them, and do not copy the sheet's grid layout." : "";
  return clean(`${drawing
    ? `The first image is an architectural sketch, massing model, plan or photo from a design team's board.
      Turn it into ${look ?? "a photorealistic architectural visualization"}. ${keep}`
    : `Create ${look ?? "a photorealistic architectural visualization"}.`}
    ${refs} ${sheet}
    ${o.prompt ? `Design brief: ${o.prompt}.` : ""}
    Show no text, labels, annotations, watermarks or drawing borders.`);
}

// ── What the route calls ────────────────────────────────────────────────────

type RenderIn = {
  /** The picture of the selection; none when the render starts from words (and references) only. */
  image?: string;
  /** Pictures whose look (or, without `image`, whose design) to follow, in order; a model takes as many as it can (RenderModel.refs). */
  references?: string[];
  prompt: string; style?: string; fidelity: Fidelity; variation: boolean; aspect: string; count: number;
  /** A Magnific model id from RENDER_MODELS; Mystic when left out or when it can't render. */
  model?: string;
  /** How big the pictures come out, with Magnific; the model's own size when left out or when it doesn't make that one. */
  size?: string;
  /** The last reference is a sheet of several pictures side by side. */
  sheet?: boolean;
};

/**
 * Renders (or variations of a render) from the picture of the selection and reference pictures for the look; or, with no picture, from
 * the prompt and the references alone.
 */
export async function render(o: RenderIn, c: Creds): Promise<string[]> {
  if (!o.image && !o.prompt && !o.references?.length) throw new RenderError("Nothing to render: select something on the board, or write what to make.", 400);
  if (o.variation && !o.image) throw new RenderError("Select a render to make variations of it.", 400);
  const all = o.variation ? [] : (o.references ?? []);
  if (c.provider === "magnific") {
    const m = modelFor(o.variation ? "variation" : "render", o.model);
    if (!m.id.startsWith("mystic")) {
      // the drawing and the references together fit in the model's pictures (its references, plus one more when there's no drawing)
      const refs = all.slice(0, m.refs + (o.image ? 0 : 1));
      const prompt = renderPrompt({ ...o, refs: refs.length, drawing: !!o.image });
      return several(o.count, () => magnificEdit(c.key, m.id, prompt, [...(o.image ? [o.image] : []), ...refs], o.aspect, sizeOf(m, o.size).id));
    }
    const style = o.variation ? o.image : all[0];
    return several(o.count, () => magnific(c.key, "/v1/ai/mystic", {
      prompt: mysticPrompt(o),
      ...(o.image && { structure_reference: base64Of(o.image), structure_strength: o.variation ? 80 : STRUCTURE[o.fidelity] }),
      ...(style && { style_reference: base64Of(style), adherence: o.variation ? 75 : 60 }),
      model: m.id === "mystic-super-real" ? "super_real" : "realism",
      // the size asked for; a request that names none gets MAGNIFIC_RESOLUTION, or 2K
      resolution: sizeOf(m, o.size ?? process.env.MAGNIFIC_RESOLUTION).id,
      aspect_ratio: nearestNamed(o.aspect, MYSTIC_RATIOS),
    }));
  }
  // fal: Nano Banana edit takes the drawing and references together; with no pictures at all, its text-to-image version
  const pics = [...(o.image ? [o.image] : []), ...all.slice(0, MAX_REFS)];
  const prompt = renderPrompt({ ...o, refs: pics.length - (o.image ? 1 : 0), drawing: !!o.image });
  if (!pics.length) return fal(c.key, process.env.RENDER_TEXT_MODEL || "fal-ai/nano-banana", { prompt, num_images: o.count, aspect_ratio: o.aspect, output_format: "jpeg" });
  return fal(c.key, FAL_RENDER_MODEL(), { prompt, image_urls: pics, num_images: o.count, aspect_ratio: o.aspect, output_format: "jpeg" });
}

/**
 * Repaints what the mask marks (white, same size as the picture) as the prompt says; without a mask, edits the whole picture.
 * `marked` is the picture with the marked part highlighted in magenta, for a service that has no masks.
 */
export async function repaint(o: { image: string; mask?: string; marked?: string; prompt: string; aspect: string; count: number; model?: string; size?: string }, c: Creds) {
  const whole = clean(`Edit this architectural image: ${o.prompt}. Keep everything else, the building, the viewpoint and the framing exactly as it is.`);
  if (c.provider === "magnific") {
    const marked = o.mask && o.marked;
    const prompt = marked
      ? clean(`Edit the first image. Change only the area that is highlighted in magenta in the second image: ${o.prompt}.
          Keep everything outside that area exactly as it is, with the same viewpoint, framing, light and style. The result shows no magenta.`)
      : whole;
    const m = modelFor("edit", o.model);
    return several(o.count, () => magnificEdit(c.key, m.id, prompt, marked ? [o.image, o.marked!] : [o.image], o.aspect, sizeOf(m, o.size).id));
  }
  if (!o.mask) return fal(c.key, FAL_RENDER_MODEL(), { prompt: whole, image_urls: [o.image], num_images: o.count, aspect_ratio: o.aspect, output_format: "jpeg" });
  return fal(c.key, FAL_EDIT_MODEL(), {
    prompt: clean(`${o.prompt}. Match the style, light and perspective of the rest of the image.`),
    image_url: o.image, mask_url: o.mask, num_images: o.count, output_format: "jpeg", safety_tolerance: "2",
  });
}

/** Upscales a picture 2× with Magnific's creative upscaler, keeping it close to the original. Magnific only. */
export async function upscale(o: { image: string; prompt: string }, c: Creds) {
  if (c.provider !== "magnific") throw new RenderError("Upscaling needs Magnific. Connect your Magnific account in the AI render panel.", 503);
  return magnific(c.key, "/v1/ai/image-upscaler", {
    image: base64Of(o.image),
    scale_factor: "2x",
    optimized_for: "standard",
    ...(o.prompt && { prompt: o.prompt }),
    creativity: 0,
    resemblance: 3,
  });
}

// Free calls that need a valid key: listing the key's Mystic tasks (documented, answers 200 with { data: [...] }, or 404 when the key
// has made none), and FLUX.2 Klein's.
const KEY_CHECKS = ["/v1/ai/mystic", "/v1/ai/text-to-image/flux-2-klein"];

/**
 * Checks a Magnific API key without spending credits: true when Magnific accepts it, false when it rejects it (401, or 403 without
 * a plan or IP reason). Tries the next free endpoint when one answers otherwise; throws, with what Magnific said, when none worked.
 */
export async function magnificKeyWorks(key: string): Promise<boolean> {
  let last = "";
  for (const path of KEY_CHECKS) {
    let res: Response;
    try {
      res = await fetch(magnificUrl(path), { headers: magnificHeaders(key), signal: AbortSignal.timeout(15_000) });
    } catch (e) {
      console.error("[render] magnific key check", path, e);
      last = "unreachable";
      continue;
    }
    if (res.ok) return true;
    const detail = await res.text().catch(() => "");
    // Magnific answers a list with nothing in it with a JSON 404 ("not found"), as for a new key that has made no tasks yet. It
    // checks the key first (a wrong or missing key gets 401), so a JSON 404 from a list means the key was accepted.
    if (res.status === 404 && /json/i.test(res.headers.get("content-type") ?? "")) return true;
    console.error("[render] magnific key check", path, res.status, detail.slice(0, 500));
    if (res.status === 401) return false;
    if (res.status === 403) {
      if (/subscription|plan|upgrade/i.test(detail)) throw new RenderError("Magnific accepted the key, but its plan has no API access. Check your Magnific plan.", 400);
      if (/\bip\b|address/i.test(detail)) throw new RenderError("This Magnific key only works from certain IP addresses. Use a key without an IP restriction.", 400);
      if (/api.?key|credential|unauthori[sz]ed/i.test(detail)) return false;
    }
    if (res.status === 402 || /balance|billing|credit|quota/i.test(detail)) return true;
    last = String(res.status);
  }
  throw new RenderError(last === "unreachable" ? "Couldn't reach Magnific. Try again." : `Magnific couldn't check the key right now (error ${last}). Try again in a minute.`);
}

// ── Stock pictures ──────────────────────────────────────────────────────────

/** One request made of the stock library for a search, and what came of it: kept for the log and the browser's console. */
export type StockTry = { term: string; filters: string; got: number; total: number | null; kept: number; keys?: string };
/** The filters a stock search is asked with, the narrowest first: Magnific's own, then fewer of them with the rest checked here. */
const STOCK_FILTERS: { name: string; set: [string, string][] }[] = [
  { name: "photo, free, no people", set: [["filters[content_type][photo]", "1"], ["filters[license][freemium]", "1"], ["filters[people][exclude]", "1"]] },
  { name: "photo", set: [["filters[content_type][photo]", "1"]] },
  { name: "none", set: [] },
];

/**
 * Photos from Magnific's stock library (Freepik's) for a search phrase, best match first: for the Color swatches plug-in, which
 * offers them as the picture of a material or an object found in a board's picture. Only photos anyone on a free license may
 * use, and without people when the library can tell. A search that comes back empty is asked again: first with fewer of
 * Magnific's filters (what they would have left out is then left out here, see stockPictures), then with fewer words (see
 * stockSearches). `tried` says what each request came back with, so an empty result can be explained. Searching uses no
 * credits. Magnific only.
 */
export async function searchStock(term: string, c: Creds, limit = 8): Promise<{ pictures: StockPicture[]; tried: StockTry[] }> {
  if (c.provider !== "magnific") throw new RenderError("Stock pictures need Magnific. Connect your Magnific account in the AI render panel.", 503);
  const tried: StockTry[] = [];
  const phrases = stockSearches(term);
  // the whole phrase with every filter set, then each shorter phrase the same way: at most phrases × filters requests, on a search that finds nothing
  for (const phrase of phrases) for (const filters of STOCK_FILTERS) {
    // unfiltered answers hold vectors and paid pictures too: ask for more, to have enough left
    const q = new URLSearchParams({ term: phrase, limit: String(filters.set.length === 3 ? limit : limit * 4), order: "relevance" });
    for (const [k, v] of filters.set) q.set(k, v);
    let res: Response;
    try {
      res = await fetch(magnificUrl(`/v1/resources?${q}`), { headers: magnificHeaders(c.key), signal: AbortSignal.timeout(20_000) });
    } catch {
      throw new RenderError("Couldn't reach Magnific.");
    }
    if (!res.ok) {
      // a filter the service doesn't take is no reason to give up: the next try asks with fewer
      if ((res.status === 400 || res.status === 422) && filters.set.length) { tried.push({ term: phrase, filters: filters.name, got: -res.status, total: null, kept: 0 }); continue; }
      throw failure("magnific", res.status, await res.text().catch(() => ""));
    }
    const body = await res.text().catch(() => "");
    let out: { data?: unknown; meta?: { total?: unknown } } | null = null;
    try { out = JSON.parse(body); } catch { /* not JSON: said below */ }
    if (!Array.isArray(out?.data)) {
      // an answer that isn't a list of pictures is a fault, not "nothing found": say so, and leave what it was in the log
      console.error("[stock] unexpected answer", res.status, body.slice(0, 500));
      throw new RenderError("Magnific's stock library gave an answer that couldn't be read. Try again.");
    }
    // http previews too when a stand-in service is used in tests
    const pictures = stockPictures(out, !!process.env.MAGNIFIC_API_URL).slice(0, limit);
    const first = out.data[0];
    tried.push({
      term: phrase, filters: filters.name, got: out.data.length, total: typeof out.meta?.total === "number" ? out.meta.total : null, kept: pictures.length,
      ...(first && !pictures.length ? { keys: JSON.stringify(first).slice(0, 2500) } : {}),
    });
    if (pictures.length) return { pictures, tried };
  }
  console.warn("[stock] nothing for", JSON.stringify(term), JSON.stringify(tried).slice(0, 1500));
  return { pictures: [], tried };
}

/** A stock photo downloaded through Magnific (which counts it as a download of the account's), at most 1200 px, as a data URI. */
export async function downloadStock(id: number, c: Creds): Promise<string> {
  if (c.provider !== "magnific") throw new RenderError("Stock pictures need Magnific. Connect your Magnific account in the AI render panel.", 503);
  let res: Response;
  try {
    res = await fetch(magnificUrl(`/v1/resources/${id}/download?image_size=1200px`), { headers: magnificHeaders(c.key), signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new RenderError("Couldn't reach Magnific.");
  }
  if (res.status === 403) throw new RenderError("This stock picture needs a Magnific plan the account doesn't have. Try another one.", 403);
  if (res.status === 429) throw new RenderError("The Magnific account has reached its stock download limit. Try again later.", 429);
  if (!res.ok) throw failure("magnific", res.status, await res.text().catch(() => ""));
  const url = ((await res.json().catch(() => null)) as { data?: { url?: string } } | null)?.data?.url;
  if (!url) throw new RenderError("Magnific didn't hand over that stock picture. Try another one.");
  return inline(url);
}
