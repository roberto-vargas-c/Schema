import "server-only";
import { FIDELITY, styleById, type Fidelity } from "@/lib/board/render";

// AI renders go through fal.ai (https://fal.ai), which hosts the image models behind one key. The key stays on the server.
//  - Renders and variations: Google's Nano Banana image editor (fal-ai/nano-banana/edit), about $0.04 a picture.
//  - Repainting a marked part of a picture: FLUX.1 [pro] Fill (fal-ai/flux-pro/v1/fill), about $0.05 a megapixel.
// Either can be swapped for another fal model with the same inputs through RENDER_MODEL and RENDER_EDIT_MODEL.

export const renderEnabled = () => !!process.env.FAL_KEY;

const RENDER_MODEL = () => process.env.RENDER_MODEL || "fal-ai/nano-banana/edit";
const EDIT_MODEL = () => process.env.RENDER_EDIT_MODEL || "fal-ai/flux-pro/v1/fill";

export class RenderError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

/** A picture as fal takes it inline. */
export const dataUri = (bytes: ArrayBuffer, type: string) => `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;

type FalImage = { url: string; content_type?: string };

async function fal(model: string, input: Record<string, unknown>): Promise<FalImage[]> {
  let res: Response;
  try {
    // FAL_RUN_URL only for testing against a stand-in service
    res = await fetch(`${process.env.FAL_RUN_URL || "https://fal.run"}/${model}`, {
      method: "POST",
      headers: { Authorization: `Key ${process.env.FAL_KEY}`, "content-type": "application/json" },
      // sync_mode: the pictures come back in the answer and fal doesn't keep them in its request history.
      body: JSON.stringify({ ...input, sync_mode: true }),
      signal: AbortSignal.timeout(150_000),
    });
  } catch (e) {
    if (e instanceof Error && e.name === "TimeoutError") throw new RenderError("The render took too long. Try again, or with fewer pictures.", 504);
    throw new RenderError("Couldn't reach the render service.");
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("[render]", model, res.status, detail.slice(0, 500));
    if (res.status === 401 || res.status === 403) throw new RenderError("The server's fal.ai key was rejected. An admin needs to check FAL_KEY.", 503);
    if (res.status === 402 || /balance|billing|credit/i.test(detail)) throw new RenderError("The render account is out of credit. An admin needs to top up fal.ai.", 503);
    if (res.status === 429) throw new RenderError("The render service is busy. Try again in a minute.", 429);
    if (res.status === 422 || res.status === 400) throw new RenderError("The render service couldn't use that picture or prompt. Try other words.", 422);
    throw new RenderError("The render service had a problem. Try again.");
  }
  const out = (await res.json().catch(() => null)) as { images?: FalImage[]; has_nsfw_concepts?: boolean[] } | null;
  const images = (out?.images ?? []).filter((im, i) => im?.url && !out?.has_nsfw_concepts?.[i]);
  if (!images.length) throw new RenderError("The render service returned no picture for this prompt (it may have been filtered). Try other words.", 422);
  return images;
}

/** The pictures as data URIs; ones fal returns as links are fetched from its own media hosts only. */
async function inline(images: FalImage[]): Promise<string[]> {
  return Promise.all(images.map(async (im) => {
    if (im.url.startsWith("data:image/")) return im.url;
    const u = new URL(im.url);
    if (u.protocol !== "https:" || !/(^|\.)fal\.(media|run|ai)$/.test(u.hostname)) throw new RenderError("The render service answered with an unexpected link.");
    const r = await fetch(u, { signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new RenderError("Couldn't download the render.");
    const type = (r.headers.get("content-type") ?? im.content_type ?? "image/png").split(";")[0];
    return dataUri(await r.arrayBuffer(), type);
  }));
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** The words sent with a render: what the drawing is, the look, how closely to follow it, and the person's own prompt. */
export function renderPrompt(o: { prompt: string; style?: string; fidelity: Fidelity; reference: boolean; variation: boolean }) {
  const look = styleById(o.style)?.prompt;
  const keep = FIDELITY.find((f) => f.id === o.fidelity)!.prompt;
  if (o.variation) {
    return clean(`Make a new version of this architectural image: the same building seen from the same viewpoint, with the same composition. ${keep}
      Vary the lighting, weather, materials details, planting and people slightly so it reads as an alternative take.
      ${o.prompt ? `Also: ${o.prompt}.` : ""}`);
  }
  return clean(`The first image is an architectural sketch, massing model, plan or photo from a design team's board.
    Turn it into ${look ?? "a photorealistic architectural visualization"}. ${keep}
    ${o.reference ? "Match the materials, colors, light and mood of the second image, but not its building or layout." : ""}
    ${o.prompt ? `Design brief: ${o.prompt}.` : ""}
    Show no text, labels, annotations, watermarks or drawing borders.`);
}

/** A render or variations from the picture of the selection (and an optional reference picture for the look). */
export async function render(o: { image: string; reference?: string; prompt: string; aspect: string; count: number }) {
  return inline(await fal(RENDER_MODEL(), {
    prompt: o.prompt,
    image_urls: o.reference ? [o.image, o.reference] : [o.image],
    num_images: o.count,
    aspect_ratio: o.aspect,
    output_format: "jpeg",
  }));
}

/** Repaints the white part of the mask (same size as the picture) as the prompt says; without a mask, edits the whole picture. */
export async function repaint(o: { image: string; mask?: string; prompt: string; aspect: string; count: number }) {
  if (!o.mask) {
    return inline(await fal(RENDER_MODEL(), {
      prompt: clean(`Edit this architectural image: ${o.prompt}. Keep everything else, the building, the viewpoint and the framing exactly as it is.`),
      image_urls: [o.image], num_images: o.count, aspect_ratio: o.aspect, output_format: "jpeg",
    }));
  }
  return inline(await fal(EDIT_MODEL(), {
    prompt: clean(`${o.prompt}. Match the style, light and perspective of the rest of the image.`),
    image_url: o.image, mask_url: o.mask, num_images: o.count, output_format: "jpeg", safety_tolerance: "2",
  }));
}
