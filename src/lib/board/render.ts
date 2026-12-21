// AI render plug-in: the parts the board and the server share (styles, how closely to follow the drawing, sizes).

export type RenderStyle = { id: string; name: string; prompt: string; swatch: string };

/** Looks to start from. The prompt is what the server adds to the request; people add their own words on top. */
export const RENDER_STYLES: RenderStyle[] = [
  { id: "photo-day", name: "Daylight photo", swatch: "#7dd3fc",
    prompt: "a photorealistic architectural photograph in clear daylight, soft shadows, natural materials, realistic landscaping and a few people for scale" },
  { id: "photo-dusk", name: "Dusk", swatch: "#f59e0b",
    prompt: "a photorealistic architectural photograph at blue hour, warm light glowing from the windows, deep blue sky, wet reflective ground" },
  { id: "overcast", name: "Overcast", swatch: "#94a3b8",
    prompt: "a photorealistic architectural photograph under a soft overcast sky, muted colors, even diffuse light, Nordic calm" },
  { id: "interior", name: "Interior", swatch: "#d6b38a",
    prompt: "a photorealistic interior photograph with warm natural light from the windows, real furniture, textiles and plants, a calm lived-in atmosphere" },
  { id: "aerial", name: "Aerial", swatch: "#86efac",
    prompt: "a photorealistic aerial view of the building in its surroundings, streets, trees and neighbouring buildings, late afternoon sun" },
  { id: "model", name: "White model", swatch: "#f1f5f9",
    prompt: "a physical white architectural study model made of card and foam on a plain base, soft studio light, shallow depth of field" },
  { id: "watercolor", name: "Watercolor", swatch: "#c4b5fd",
    prompt: "a loose architectural watercolor illustration with ink linework, soft washes of color and white paper showing through" },
  { id: "collage", name: "Collage", swatch: "#fda4af",
    prompt: "a flat architectural collage in the style of a competition image: cut-out people and trees, textured paper, pastel sky, flat shadows" },
];

export const styleById = (id: string | undefined) => RENDER_STYLES.find((s) => s.id === id);

/** How closely a render follows the drawing it starts from. */
export type Fidelity = "exact" | "balanced" | "free";
export const FIDELITY: { id: Fidelity; name: string; prompt: string }[] = [
  { id: "exact", name: "Exact",
    prompt: "Keep the exact geometry, proportions, openings, roof lines, camera position and framing of the input drawing. Do not add, remove or move any building parts." },
  { id: "balanced", name: "Balanced",
    prompt: "Keep the building's massing, proportions and the camera view of the input drawing; refine details, materials and context." },
  { id: "free", name: "Free",
    prompt: "Use the input drawing as a starting point for the composition; details and context may be reinterpreted." },
];

/** Longest side, in pixels, of what is sent for a render or a repaint (bigger costs more and is slower). */
export const RENDER_MAX_SIDE = 1536;
/** Aspect ratios the render model accepts. */
const RATIOS: [string, number][] = [["21:9", 21 / 9], ["16:9", 16 / 9], ["3:2", 3 / 2], ["4:3", 4 / 3], ["5:4", 5 / 4], ["1:1", 1],
  ["4:5", 4 / 5], ["3:4", 3 / 4], ["2:3", 2 / 3], ["9:16", 9 / 16]];

/** The accepted aspect ratio nearest to width × height. */
export function nearestRatio(width: number, height: number): string {
  const r = Math.log(width / Math.max(1e-6, height));
  let best = RATIOS[0];
  for (const x of RATIOS) if (Math.abs(Math.log(x[1]) - r) < Math.abs(Math.log(best[1]) - r)) best = x;
  return best[0];
}

/** Pixels per board unit so that a w × h box comes out at most RENDER_MAX_SIDE on its longest side (and no more than 4× zoom). */
export const pixelsFor = (w: number, h: number) => Math.min(4, RENDER_MAX_SIDE / Math.max(1, w, h));

/** The caption under a render on the board. */
export function renderCaption(kind: "render" | "variation" | "edit" | "upscale", prompt: string, style?: string) {
  const what = kind === "edit" ? "AI repaint" : kind === "variation" ? "AI variation" : kind === "upscale" ? "AI upscale 2×" : "AI render";
  const s = styleById(style)?.name;
  const p = prompt.trim().replace(/\s+/g, " ");
  return [what, s, p.length > 90 ? `${p.slice(0, 88)}…` : p].filter(Boolean).join(" · ");
}

export type RenderKind = "render" | "variation" | "edit" | "upscale";
export type Cost = { credits?: number; cents?: number };

/** How big a picture comes out: about 1000, 2000 or 4000 px on its longer side. */
export type RenderSize = "1k" | "2k" | "4k";
/** A size a model makes, and its credits a picture from Magnific's published table; with a style reference when it charges more for one. */
export type SizeCost = { id: RenderSize; credits: number; withReference?: number };
/** A Magnific model someone can pick in the panel: what it does (render a drawing, repaint a picture), its sizes and their credits. */
export type RenderModel = {
  id: string; name: string; hint: string; uses: ("render" | "edit")[];
  /** Reference pictures it takes besides the drawing (Mystic: one style reference; the others: their input pictures less the drawing). */
  refs: number;
  /** The sizes it makes, smallest first, and the one used when none is picked. */
  sizes: SizeCost[]; size: RenderSize;
};

/**
 * The Magnific models offered, first the default for renders, the cheap ones for trying things out last. Credits from
 * magnific.com/ai/docs/ai-image-generator-credits. It gives Mystic one figure whatever the size; FLUX.2 Pro "50 / 175", taken as about
 * 1 megapixel and its largest (1440 px); FLUX.2 Klein 10 at 1K and 25 at 2K; GPT Image 2 15 at its low quality, which its API doubles
 * at 2K and triples at 4K for a picture made from words (an edit costs the same at every size, so the larger figure is the cautious one).
 * Seedream 4.5 only makes about 2K.
 */
const MYSTIC_SIZES: SizeCost[] = (["1k", "2k", "4k"] as const).map((id) => ({ id, credits: 50, withReference: 100 }));
export const RENDER_MODELS: RenderModel[] = [
  { id: "mystic", name: "Mystic", refs: 1, uses: ["render"], sizes: MYSTIC_SIZES, size: "2k",
    hint: "Magnific's own model. Keeps closest to the drawing's lines (Follow the drawing sets how close), natural light and materials." },
  { id: "mystic-super-real", name: "Mystic Super Real", refs: 1, uses: ["render"], sizes: MYSTIC_SIZES, size: "2k",
    hint: "Mystic tuned for the most photographic result. Strongest on medium and close views." },
  { id: "flux-2-pro", name: "FLUX.2 Pro", refs: 3, uses: ["render", "edit"], sizes: [{ id: "1k", credits: 50 }, { id: "2k", credits: 175 }], size: "2k",
    hint: "Black Forest Labs' best model. Follows written instructions well, and the most detail. Up to 1440 px." },
  { id: "seedream-4.5", name: "Seedream 4.5", refs: 4, uses: ["render", "edit"], sizes: [{ id: "2k", credits: 50 }], size: "2k",
    hint: "ByteDance's model. Strong on materials and context, large pictures (about 2K)." },
  { id: "flux-2-klein", name: "FLUX.2 Klein", refs: 3, uses: ["render", "edit"], sizes: [{ id: "1k", credits: 10 }, { id: "2k", credits: 25 }], size: "2k",
    hint: "Fast and cheap. Good for quick tries and small repaints; at 1K the cheapest there is." },
  { id: "gpt-image-2-low", name: "GPT Image 2 Low", refs: 4, uses: ["render", "edit"], size: "1k",
    sizes: [{ id: "1k", credits: 15 }, { id: "2k", credits: 30 }, { id: "4k", credits: 45 }],
    hint: "OpenAI's model at its low quality setting. Follows written instructions closely for little; softer detail." },
];
/** The most reference pictures any model takes, so the most the panel sends. */
export const MAX_REFS = Math.max(...RENDER_MODELS.map((m) => m.refs));
/**
 * The most reference pictures a render takes in. A model reads fewer pictures than that at a time (RenderModel.refs), so the ones past
 * what it reads go in together as one picture, a sheet of them side by side (see refGroups).
 */
export const REFS_MAX = 20;
/**
 * How `count` reference pictures fit the `takes` pictures a model reads: each entry is one picture sent, holding the references (by
 * their place in the list) it shows. While they fit, each goes alone; past that the first ones still go alone and the rest share the
 * last picture as a sheet. References past REFS_MAX are left out.
 */
export function refGroups(count: number, takes: number): number[][] {
  const all = Array.from({ length: Math.max(0, Math.min(count, REFS_MAX)) }, (_, i) => i);
  if (takes < 1) return [];
  if (all.length <= takes) return all.map((i) => [i]);
  return [...all.slice(0, takes - 1).map((i) => [i]), all.slice(takes - 1)];
}
/** Columns and rows of a sheet of `n` pictures: as square as it goes, with no empty row. */
export function sheetGrid(n: number) {
  const cols = Math.max(1, Math.ceil(Math.sqrt(n)));
  return { cols, rows: Math.max(1, Math.ceil(n / cols)) };
}
export const DEFAULT_MODEL = { render: "mystic", edit: "flux-2-klein" } as const;
export const modelById = (id: string | undefined) => RENDER_MODELS.find((m) => m.id === id);
/** The model to use for an action: the one asked for if it can do that, else the default. */
export function modelFor(kind: RenderKind, id: string | undefined): RenderModel {
  const use = kind === "edit" ? "edit" : "render";
  const m = modelById(id);
  return m && m.uses.includes(use) ? m : modelById(DEFAULT_MODEL[use])!;
}
/** The size a model makes for the one asked for: that one if it makes it, else its own. */
export const sizeOf = (m: RenderModel, size: string | undefined): SizeCost => m.sizes.find((s) => s.id === size) ?? m.sizes.find((s) => s.id === m.size)!;

/**
 * What one picture is estimated to cost. Magnific: its published credit table, per model and size (see RENDER_MODELS; Mystic variations always
 * use a style reference); it publishes no credit figure for the upscaler. fal.ai: its prices in US cents (Nano Banana edit $0.04, FLUX
 * Fill about $0.09 at 1536 px).
 */
export function costOf(provider: "magnific" | "fal", kind: RenderKind, withReference = false, model?: string, size?: string): Cost {
  if (provider === "fal") return kind === "upscale" ? {} : { cents: kind === "edit" ? 9 : 4 };
  if (kind === "upscale") return {};
  const s = sizeOf(modelFor(kind, model), size);
  return { credits: (kind === "variation" || withReference) && s.withReference ? s.withReference : s.credits };
}

/** "≈ 100 credits", "≈ $0.08" or "" for a number of pictures. */
export function costLabel(c: Cost, n = 1) {
  if (c.credits != null) return `≈ ${(c.credits * n).toLocaleString("en")} credits`;
  if (c.cents != null) return `≈ $${((c.cents * n) / 100).toFixed(2)}`;
  return "";
}
