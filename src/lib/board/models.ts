// 3D model files on the board: which formats the board reads, how they are named and stored, and the ones it can't read.
// Reading and drawing them happens in the browser (src/components/board/model3d); nothing here needs three.js.

export type ModelFormat = "3dm" | "gltf" | "glb" | "obj" | "stl" | "fbx" | "3ds" | "ifc" | "dae" | "ply" | "3mf";

/** Which way is up in the file: Rhino, STL and 3DS models are drawn with Z up, the others with Y up. */
export type UpAxis = "y" | "z";

type FormatInfo = {
  /** What people call it. */
  label: string;
  /** The media type it is stored under (the asset route serves these to the board's viewer). */
  mime: string;
  up: UpAxis;
};

export const MODEL_FORMATS: Record<ModelFormat, FormatInfo> = {
  "3dm": { label: "Rhino", mime: "model/x-3dm", up: "z" },
  glb: { label: "glTF", mime: "model/gltf-binary", up: "y" },
  gltf: { label: "glTF", mime: "model/gltf+json", up: "y" },
  obj: { label: "OBJ", mime: "model/obj", up: "y" },
  stl: { label: "STL", mime: "model/stl", up: "z" },
  fbx: { label: "FBX", mime: "model/x-fbx", up: "y" },
  "3ds": { label: "3DS", mime: "model/x-3ds", up: "z" },
  ifc: { label: "IFC", mime: "model/x-ifc", up: "y" },
  dae: { label: "Collada", mime: "model/vnd.collada+xml", up: "y" },
  ply: { label: "PLY", mime: "model/x-ply", up: "y" },
  "3mf": { label: "3MF", mime: "model/3mf", up: "z" },
};

/** Media types of the model files the board shows in 3D. */
export const MODEL_TYPES = [...new Set(Object.values(MODEL_FORMATS).map((f) => f.mime))];

/** Largest model the board opens: bigger ones take too long to download and too much memory to draw, on phones above all. */
export const MODEL_MAX_BYTES = 50 * 1024 * 1024;
/** Super admins (src/lib/superAdmin.ts) may add larger ones: the most a single upload request can carry. */
export const SUPER_ADMIN_MODEL_MAX_BYTES = 100 * 1024 * 1024;

/** For a file picker: the extensions the board reads. */
export const MODEL_ACCEPT = Object.keys(MODEL_FORMATS).map((e) => `.${e}`).join(",");

const extOf = (name: string) => /\.([a-z0-9]{2,5})$/i.exec(name.trim())?.[1].toLowerCase() ?? "";

/** The format of a model file, from its name; null when the board doesn't read it. */
export function modelFormatOf(name: string): ModelFormat | null {
  const ext = extOf(name);
  return ext in MODEL_FORMATS ? (ext as ModelFormat) : null;
}

/**
 * 3D and CAD files the board can't read in a browser, and what to export instead. The file still goes on the board as a
 * card to download. (English; shown through tr.)
 */
const UNREADABLE: Record<string, string> = {
  skp: "SketchUp files can't be read in a browser. In SketchUp, export the model as glTF (.glb), Collada (.dae), OBJ or IFC and add that.",
  rvt: "Revit files can't be read in a browser. In Revit, export the model as IFC or FBX and add that.",
  rfa: "Revit files can't be read in a browser. In Revit, export the model as IFC or FBX and add that.",
  pln: "Archicad files can't be read in a browser. In Archicad, save the model as IFC and add that.",
  dwg: "DWG files can't be shown in 3D here. Open the drawing in Rhino or your CAD program and save it as 3DM, OBJ or FBX, or add a PDF of the sheet.",
  dxf: "DXF files can't be shown in 3D here. Open the drawing in Rhino or your CAD program and save it as 3DM, OBJ or FBX, or add a PDF of the sheet.",
  blend: "Blender files can't be read in a browser. In Blender, export the model as glTF (.glb) and add that.",
  max: "3ds Max files can't be read in a browser. In 3ds Max, export the model as FBX or OBJ and add that.",
  c4d: "Cinema 4D files can't be read in a browser. Export the model as FBX or glTF (.glb) and add that.",
  step: "STEP files can't be read in a browser. Open the model in Rhino and save it as 3DM, or export it as OBJ or STL.",
  stp: "STEP files can't be read in a browser. Open the model in Rhino and save it as 3DM, or export it as OBJ or STL.",
  iges: "IGES files can't be read in a browser. Open the model in Rhino and save it as 3DM, or export it as OBJ or STL.",
  igs: "IGES files can't be read in a browser. Open the model in Rhino and save it as 3DM, or export it as OBJ or STL.",
  usdz: "USDZ files can't be read here. Export the model as glTF (.glb) and add that.",
};

/** Why a 3D or CAD file can't be opened in 3D and what to do instead; null for files that aren't such a format. */
export function unreadableModel(name: string): string | null {
  return UNREADABLE[extOf(name)] ?? null;
}

/** "RHINO · 12.4 MB", for a model's caption. */
export function modelCaption(format: ModelFormat | undefined, size: number | undefined) {
  const label = format ? (format === "3dm" ? "Rhino 3DM" : format.toUpperCase()) : "3D";
  if (!size) return label;
  const mb = size / 1024 / 1024;
  return `${label} · ${mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`}`;
}

/**
 * A .gltf file is JSON that often points at other files (a .bin with the geometry, textures) that a single dropped file
 * doesn't bring along. True when everything it needs is inside it.
 */
export function gltfIsSelfContained(json: unknown): boolean {
  if (!json || typeof json !== "object") return false;
  const { buffers, images } = json as { buffers?: { uri?: unknown }[]; images?: { uri?: unknown }[] };
  const inside = (list: { uri?: unknown }[] | undefined) =>
    !Array.isArray(list) || list.every((x) => x?.uri === undefined || (typeof x.uri === "string" && x.uri.startsWith("data:")));
  return inside(buffers) && inside(images);
}

/** One layer of a model (a Rhino layer, an IFC class, a named part of the file) people can show and hide. */
export type ModelLayer = { id: string; name: string; color?: string; /** Hidden when the file is first opened. */ off?: boolean };

/** A saved way of looking at a model: where the camera is, what it looks at, and the layers switched off. */
export type ModelView = {
  position: [number, number, number];
  target: [number, number, number];
  hidden?: string[];
  up?: UpAxis;
  /** A parallel view (a plan or an elevation): how much of the model fits top to bottom, in its own units. Absent in perspective. */
  parallel?: number;
  /** How the model is drawn. Absent: the way that suits the file (see ModelStage.defaultShading). */
  shading?: ModelShading;
};

/** The ways a model can be drawn, named as in Rhino. */
export const MODEL_SHADINGS = ["wireframe", "shaded", "rendered", "ghosted", "xray", "technical"] as const;
export type ModelShading = (typeof MODEL_SHADINGS)[number];

const finite3 = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && Number.isFinite(n));

/** A saved view as it comes off the board (anyone with edit access can write one): null unless it is well formed. */
export function readModelView(v: unknown): ModelView | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!finite3(o.position) || !finite3(o.target)) return null;
  const hidden = Array.isArray(o.hidden) ? o.hidden.filter((x): x is string => typeof x === "string").slice(0, 500) : undefined;
  const parallel = typeof o.parallel === "number" && Number.isFinite(o.parallel) && o.parallel > 0 ? o.parallel : undefined;
  const shading = MODEL_SHADINGS.find((m) => m === o.shading);
  return {
    position: o.position, target: o.target, ...(hidden?.length ? { hidden } : {}), ...(o.up === "y" || o.up === "z" ? { up: o.up } : {}),
    ...(parallel ? { parallel } : {}), ...(shading ? { shading } : {}),
  };
}
