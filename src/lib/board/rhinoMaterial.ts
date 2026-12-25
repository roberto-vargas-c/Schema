// How a material saved in a Rhino file is drawn on the board: Rhino's own numbers (a classic material's gloss, reflectivity
// and transparency, or a physically based one's base color, metal and roughness) turned into the few the viewer draws with.
// Nothing here needs three.js; model3d/loaders.ts builds the material from it.

type Rgb = { r?: number | null; g?: number | null; b?: number | null };

/** A material as the Rhino reader hands it over (colors of a classic material go to 255, those of a physically based one to 1). */
export type RhinoMaterial = {
  name?: string;
  diffuseColor?: Rgb;
  emissionColor?: Rgb;
  reflectionColor?: Rgb;
  /** Gloss, 0 to 255. */
  shine?: number;
  /** 0 opaque to 1 clear. */
  transparency?: number;
  reflectivity?: number;
  fresnelReflections?: boolean;
  pbrSupported?: boolean;
  pbr?: {
    baseColor?: Rgb;
    emissionColor?: Rgb;
    metallic?: number;
    roughness?: number;
    /** 1 opaque to 0 clear. */
    opacity?: number;
    clearcoat?: number;
    clearcoatRoughness?: number;
    sheen?: number;
  };
};

/** Colors as picked in Rhino (sRGB), 0 to 1. */
export type Color3 = [number, number, number];

export type MaterialLook = {
  name: string;
  color: Color3;
  /** Absent when the material doesn't glow. */
  emissive?: Color3;
  roughness: number;
  metalness: number;
  /** 1 opaque. Never so clear that the object disappears. */
  opacity: number;
  clearcoat: number;
  clearcoatRoughness: number;
  sheen: number;
};

/** A pane of fully clear glass still shows where it is. */
export const MIN_OPACITY = 0.15;
/** What a matte surface is drawn with, here as for the files without materials. */
const MATTE = 0.85;
/** Rhino's grey for a material without a color. */
const GREY: Color3 = [0.8, 0.8, 0.8];

const unit = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback);

function color(c: Rgb | undefined, max: number): Color3 | null {
  if (!c || ![c.r, c.g, c.b].every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  return [unit(c.r! / max), unit(c.g! / max), unit(c.b! / max)];
}

const lit = (c: Color3 | null) => (c && c[0] + c[1] + c[2] > 0 ? c : undefined);

export function rhinoMaterialLook(m: RhinoMaterial): MaterialLook {
  const name = typeof m.name === "string" ? m.name : "";
  const diffuse = color(m.diffuseColor, 255) ?? GREY;
  const p = m.pbrSupported ? m.pbr : undefined;
  if (p) {
    return {
      name,
      // Rhino keeps the base color as it was picked, like the diffuse color it mirrors.
      color: color(p.baseColor, 1) ?? diffuse,
      emissive: lit(color(p.emissionColor, 1)),
      roughness: unit(p.roughness, MATTE),
      metalness: unit(p.metallic),
      opacity: Math.max(MIN_OPACITY, unit(p.opacity, 1)),
      clearcoat: unit(p.clearcoat),
      clearcoatRoughness: unit(p.clearcoatRoughness),
      sheen: unit(p.sheen),
    };
  }
  const gloss = unit((m.shine ?? 0) / 255);
  const mirror = unit(m.reflectivity);
  const clear = unit(m.transparency);
  let roughness = Math.min(MATTE - 0.6 * gloss, MATTE - 0.75 * mirror);
  // Glass and water shine, whatever their gloss was left at.
  if (clear > 0) roughness = Math.min(roughness, 0.25);
  // A reflective classic material is a metal in the color of its reflection, unless its reflections are those of a polished
  // surface (Fresnel): then it keeps its color under a clear coat.
  const metal = m.fresnelReflections ? 0 : mirror;
  const tint = color(m.reflectionColor, 255) ?? [1, 1, 1];
  return {
    name,
    color: diffuse.map((v, i) => v + (tint[i] - v) * metal) as Color3,
    emissive: lit(color(m.emissionColor, 255)),
    roughness,
    metalness: metal,
    opacity: Math.max(MIN_OPACITY, 1 - clear),
    clearcoat: m.fresnelReflections ? mirror : 0,
    clearcoatRoughness: 0.1,
    sheen: 0,
  };
}
