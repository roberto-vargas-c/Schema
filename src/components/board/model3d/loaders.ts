// Reads a 3D model file into a three.js scene and finds its layers. Each format's reader is loaded only when a file of that
// format is opened. The Rhino, IFC and Draco readers run WebAssembly served from /vendor (copied there by scripts/copy-vendor.mjs).
import * as THREE from "three";
import { MODEL_FORMATS, gltfIsSelfContained, type ModelFormat, type ModelLayer } from "@/lib/board/models";
import { rhinoMaterialLook, type RhinoMaterial } from "@/lib/board/rhinoMaterial";
import type { LoadedModel } from "./stage";

/** A problem with the file that the person can do something about. `message` is English, shown through tr. */
export class ModelError extends Error {}

const NEUTRAL = 0xd9dde3;
const neutral = () => new THREE.MeshStandardMaterial({ color: NEUTRAL, roughness: 0.85, metalness: 0 });

/** A white pixel, given in place of every texture file a model points at but didn't bring along. */
const WHITE_PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

/** A loading manager that never asks the network for the textures a single file leaves behind. */
function offlineManager() {
  const m = new THREE.LoadingManager();
  m.setURLModifier((url) => (/^(data|blob):/i.test(url) ? url : WHITE_PIXEL));
  return m;
}

const text = (data: ArrayBuffer) => new TextDecoder().decode(data);

export async function parseModel(format: ModelFormat, data: ArrayBuffer): Promise<LoadedModel> {
  let root: THREE.Object3D;
  let layered: { layers: ModelLayer[]; parts: Map<string, THREE.Object3D[]> } | null = null;
  const manager = offlineManager();
  switch (format) {
    case "glb":
    case "gltf": {
      if (format === "gltf") {
        let json: unknown;
        try { json = JSON.parse(text(data)); } catch { throw new ModelError("This glTF file can't be read."); }
        if (!gltfIsSelfContained(json)) throw new ModelError("This .gltf file needs other files (a .bin, textures) that didn't come with it. Export the model as .glb, which keeps everything in one file.");
      }
      const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([
        import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/loaders/DRACOLoader.js"),
        import("three/examples/jsm/libs/meshopt_decoder.module.js"),
      ]);
      const draco = new DRACOLoader(manager).setDecoderPath("/vendor/draco/");
      const loader = new GLTFLoader(manager).setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
      try {
        const gltf = await loader.parseAsync(data, "");
        root = gltf.scene ?? gltf.scenes[0];
      } finally { draco.dispose(); }
      break;
    }
    case "obj": {
      const { OBJLoader } = await import("three/examples/jsm/loaders/OBJLoader.js");
      root = new OBJLoader(manager).parse(text(data));
      // Without its .mtl an OBJ has no colors of its own (vertex colors are kept).
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.material = m.geometry.getAttribute("color") ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }) : neutral();
      });
      break;
    }
    case "stl": {
      const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
      const geometry = new STLLoader(manager).parse(data);
      // Many STL files carry empty normals, which would draw the model black: work them out from the triangles.
      geometry.deleteAttribute("normal");
      geometry.computeVertexNormals();
      const colored = !!geometry.getAttribute("color");
      root = new THREE.Mesh(geometry, colored ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }) : neutral());
      break;
    }
    case "ply": {
      const { PLYLoader } = await import("three/examples/jsm/loaders/PLYLoader.js");
      const geometry = new PLYLoader(manager).parse(data);
      const colored = !!geometry.getAttribute("color");
      // A PLY without faces is a point cloud (a scan).
      root = geometry.index
        ? new THREE.Mesh(geometry, colored ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }) : neutral())
        : new THREE.Points(geometry, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: colored, color: colored ? 0xffffff : 0x64748b }));
      break;
    }
    case "fbx": {
      const { FBXLoader } = await import("three/examples/jsm/loaders/FBXLoader.js");
      root = new FBXLoader(manager).parse(data, "");
      break;
    }
    case "3ds": {
      const { TDSLoader } = await import("three/examples/jsm/loaders/TDSLoader.js");
      root = new TDSLoader(manager).parse(data, "");
      break;
    }
    case "dae": {
      const { ColladaLoader } = await import("three/examples/jsm/loaders/ColladaLoader.js");
      const parsed = new ColladaLoader(manager).parse(text(data), "");
      if (!parsed?.scene) throw new ModelError("This Collada file can't be read.");
      root = parsed.scene;
      break;
    }
    case "3mf": {
      const { ThreeMFLoader } = await import("three/examples/jsm/loaders/3MFLoader.js");
      root = new ThreeMFLoader(manager).parse(data);
      break;
    }
    case "3dm": {
      const r = await parseRhino(data);
      root = r.root; layered = r;
      break;
    }
    case "ifc": {
      const r = await parseIfc(data);
      root = r.root; layered = r;
      break;
    }
  }
  // Lights and cameras saved in the file would light the model twice and stretch its size.
  const extras: THREE.Object3D[] = [];
  root.traverse((o) => { if ((o as THREE.Light).isLight || (o as THREE.Camera).isCamera) extras.push(o); });
  extras.forEach((o) => o.removeFromParent());

  let triangles = 0, drawable = 0;
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    const n = g?.getAttribute?.("position")?.count ?? 0;
    if (!n) return;
    drawable++;
    if ((o as THREE.Mesh).isMesh) triangles += (g!.index ? g!.index.count : n) / 3;
  });
  if (!drawable) {
    throw new ModelError(format === "3dm"
      ? "This Rhino file has nothing to draw: its surfaces were saved without their render meshes. Open it in Rhino, switch a viewport to Shaded, and save it again (not with Save Small)."
      : "This file has no 3D geometry to draw.");
  }
  const { layers, parts } = layered ?? partsOf(root);
  return { root, layers, parts, up: MODEL_FORMATS[format].up, triangles: Math.round(triangles), ...(root.userData.ownMaterials ? { materials: true } : {}) };
}

/** Layers for formats without any: the named parts at the top of the file's tree, when there are a few. */
function partsOf(root: THREE.Object3D) {
  let node = root;
  // Skip wrappers that hold a single group.
  while (node.children.length === 1 && !(node.children[0] as THREE.Mesh).geometry) node = node.children[0];
  const kids = node.children.filter((c) => { let has = false; c.traverse((o) => { if ((o as THREE.Mesh).geometry) has = true; }); return has; });
  const layers: ModelLayer[] = [];
  const parts = new Map<string, THREE.Object3D[]>();
  if (kids.length < 2 || kids.length > 300) return { layers, parts };
  const byName = new Map<string, string>();
  kids.forEach((c, i) => {
    const name = (c.name || "").replace(/_/g, " ").trim() || `Part ${i + 1}`;
    let id = byName.get(name);
    if (!id) {
      id = `p${layers.length}`;
      byName.set(name, id);
      layers.push({ id, name, color: colorOf(c), ...(c.visible ? {} : { off: true }) });
      parts.set(id, []);
    }
    parts.get(id)!.push(c);
  });
  if (layers.length < 2) return { layers: [], parts: new Map<string, THREE.Object3D[]>() };
  return { layers, parts };
}

function colorOf(o: THREE.Object3D): string | undefined {
  let hex: string | undefined;
  o.traverse((c) => {
    if (hex) return;
    const mat = (c as THREE.Mesh).material;
    const m = (Array.isArray(mat) ? mat[0] : mat) as THREE.MeshStandardMaterial | undefined;
    if (m?.color && !m.vertexColors) hex = `#${m.color.getHexString()}`;
  });
  return hex;
}

type RhinoLayer = { name?: string; fullPath?: string; visible?: boolean; color?: { r: number; g: number; b: number } };

/** A picture saved inside a Rhino file, by the part of the material it is for. Which of them the board draws, and where. */
type RhinoTexture = { type: string; image: string | null; wrapU?: number; wrapV?: number; repeat?: number[] };
const RHINO_MAPS: Record<string, "map" | "bumpMap" | "roughnessMap" | "metalnessMap" | "emissiveMap" | "aoMap"> = {
  Diffuse: "map", PBR_BaseColor: "map", Bump: "bumpMap", PBR_Roughness: "roughnessMap", PBR_Metallic: "metalnessMap",
  PBR_Emission: "emissiveMap", PBR_AmbientOcclusion: "aoMap",
};

/** The material of a Rhino file as the board draws it (see rhinoMaterialLook), with the pictures saved in the file. */
function rhinoMaterial(data: RhinoMaterial & { id?: string; textures?: RhinoTexture[] }, pictures: Map<string, THREE.Texture>): THREE.MeshStandardMaterial {
  const look = rhinoMaterialLook(data);
  const see = look.opacity < 1;
  const common = {
    name: look.name || "Material", roughness: look.roughness, metalness: look.metalness,
    transparent: see, opacity: look.opacity, depthWrite: !see,
  };
  const coated = look.clearcoat > 0 || look.sheen > 0;
  const mat = coated
    ? new THREE.MeshPhysicalMaterial({ ...common, clearcoat: look.clearcoat, clearcoatRoughness: look.clearcoatRoughness, sheen: look.sheen })
    : new THREE.MeshStandardMaterial(common);
  mat.color.setRGB(...look.color, THREE.SRGBColorSpace);
  if (look.emissive) mat.emissive.setRGB(...look.emissive, THREE.SRGBColorSpace);
  // The viewer's surroundings are dim, which suits matte models; a metal has little else to show.
  mat.envMapIntensity = 1 + 2.5 * look.metalness;
  mat.userData.id = data.id;
  const loader = new THREE.TextureLoader();
  for (const t of data.textures ?? []) {
    const slot = RHINO_MAPS[t.type];
    // A picture that was left on the computer the file came from: the material keeps its plain color.
    if (!slot || !t.image || mat[slot]) continue;
    // Rhino files often hold the same material many times over: each picture is read once.
    const key = [slot, t.wrapU, t.wrapV, t.repeat, t.image].join("|");
    let map = pictures.get(key);
    if (!map) {
      map = loader.load(t.image);
      map.wrapS = t.wrapU === 0 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      map.wrapT = t.wrapV === 0 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      if (t.repeat?.every((n) => Number.isFinite(n) && n !== 0)) map.repeat.set(t.repeat[0], t.repeat[1]);
      if (slot === "map" || slot === "emissiveMap") map.colorSpace = THREE.SRGBColorSpace;
      pictures.set(key, map);
    }
    mat[slot] = map;
    // The picture stands in for the color it was put on.
    if (slot === "map") mat.color.set(0xffffff);
    if (slot === "emissiveMap") mat.emissive.set(0xffffff);
    if (slot === "roughnessMap") mat.roughness = 1;
    if (slot === "metalnessMap") mat.metalness = 1;
  }
  return mat;
}

async function parseRhino(data: ArrayBuffer) {
  const { Rhino3dmLoader } = await import("three/examples/jsm/loaders/3DMLoader.js");
  /**
   * three's reader with the board's own reading of materials: its own draws their colors too pale and ignores a classic
   * material's gloss. `_createMaterial` is asked once per object; `_compareMaterials` then keeps one of each look, as a file
   * can hold the same material hundreds of times.
   */
  class Reader extends Rhino3dmLoader {
    private made = new Map<string, THREE.MeshStandardMaterial>();
    private kept = new Map<string, THREE.Material>();
    private pictures = new Map<string, THREE.Texture>();
    _createMaterial(material?: RhinoMaterial & { id?: string; textures?: RhinoTexture[] }) {
      if (!material) return new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.8, name: THREE.Loader.DEFAULT_MATERIAL_NAME, side: THREE.DoubleSide });
      const id = String(material.id ?? material.name ?? "");
      let base = this.made.get(id);
      if (!base) this.made.set(id, (base = rhinoMaterial(material, this.pictures)));
      // A copy, as the reader switches vertex colors on per object; the copies share their pictures.
      return base.clone();
    }
    _compareMaterials(material: THREE.Material) {
      const m = material as THREE.MeshPhysicalMaterial;
      const key = [
        m.type, m.name, m.color?.getHexString(), m.vertexColors, !!m.userData.id, m.emissive?.getHexString(), m.roughness, m.metalness, m.opacity, m.clearcoat, m.sheen,
        ...[m.map, m.bumpMap, m.roughnessMap, m.metalnessMap, m.emissiveMap, m.aoMap].map((t) => t?.uuid),
      ].join("|");
      const same = this.kept.get(key);
      if (same) return same;
      this.kept.set(key, material);
      return material;
    }
  }
  const loader = new Reader();
  loader.setLibraryPath("/vendor/rhino3dm/");
  try {
    const root = await new Promise<THREE.Object3D>((resolve, reject) => {
      // The loader hands the bytes to a worker, which takes them with it.
      loader.parse(data.slice(0), resolve, (e: unknown) => reject(e instanceof Error ? e : new ModelError("This Rhino file can't be read.")));
    });
    const fileLayers = (root.userData.layers ?? []) as RhinoLayer[];
    const layers: ModelLayer[] = [];
    const parts = new Map<string, THREE.Object3D[]>();
    const used = new Map<number, string>();
    const place = (o: THREE.Object3D) => {
      const index = (o.userData?.attributes as { layerIndex?: number } | undefined)?.layerIndex;
      if (typeof index !== "number" || index < 0 || !fileLayers[index]) return false;
      let id = used.get(index);
      if (!id) {
        const l = fileLayers[index];
        id = `l${index}`;
        used.set(index, id);
        const c = l.color;
        layers.push({
          id, name: (l.fullPath || l.name || `Layer ${index + 1}`).replace(/::/g, " › "),
          ...(c ? { color: `#${[c.r, c.g, c.b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}` } : {}),
          ...(l.visible === false ? { off: true } : {}),
        });
        parts.set(id, []);
      }
      parts.get(id)!.push(o);
      return true;
    };
    // Blocks are groups of copies of their objects: each object keeps its own layer.
    root.traverse((o) => { if (o !== root && o.userData?.attributes) place(o); });
    // In the order of the Rhino layer panel.
    layers.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
    // Objects without a render material are drawn matte in a soft tone of their display color (their layer's, mostly), so
    // layers can be told apart as in a Rhino viewport. Black, Rhino's default layer color, stays a neutral grey.
    const tones = new Map<string, THREE.MeshStandardMaterial>();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const m = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!mesh.isMesh || !m || Array.isArray(m) || m.name !== THREE.Loader.DEFAULT_MATERIAL_NAME) return;
      const c = (o.userData?.attributes as { drawColor?: { r: number; g: number; b: number } } | undefined)?.drawColor;
      const dark = !c || 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 40;
      const key = dark ? "neutral" : `${c.r},${c.g},${c.b}`;
      let tone = tones.get(key);
      if (!tone) {
        tone = neutral();
        if (!dark) tone.color.setRGB(c.r / 255, c.g / 255, c.b / 255, THREE.SRGBColorSpace).lerp(new THREE.Color(0xffffff), 0.25);
        tone.vertexColors = m.vertexColors;
        tones.set(key, tone);
      }
      mesh.material = tone;
    });
    // A file that brings materials is shown with them (see ModelStage.defaultShading).
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material as THREE.Material)?.userData?.id) root.userData.ownMaterials = true; });
    return { root, layers: layers.length > 1 ? layers : [], parts: layers.length > 1 ? parts : new Map<string, THREE.Object3D[]>() };
  } finally {
    loader.dispose();
  }
}

/** IFC classes people know by another name, and the ones that are switched off when a model opens. */
const IFC_NAMES: Record<string, string> = {
  IFCWALL: "Walls", IFCWALLSTANDARDCASE: "Walls", IFCCURTAINWALL: "Curtain walls", IFCSLAB: "Slabs", IFCROOF: "Roofs", IFCCOLUMN: "Columns",
  IFCBEAM: "Beams", IFCDOOR: "Doors", IFCWINDOW: "Windows", IFCSTAIR: "Stairs", IFCSTAIRFLIGHT: "Stairs", IFCRAILING: "Railings",
  IFCRAMP: "Ramps", IFCRAMPFLIGHT: "Ramps", IFCFURNISHINGELEMENT: "Furniture", IFCFURNITURE: "Furniture", IFCSPACE: "Spaces",
  IFCSITE: "Site", IFCPLATE: "Plates", IFCMEMBER: "Members", IFCCOVERING: "Coverings", IFCFOOTING: "Footings", IFCPILE: "Piles",
  IFCBUILDINGELEMENTPROXY: "Other elements", IFCFLOWTERMINAL: "Fixtures", IFCFLOWSEGMENT: "Pipes and ducts", IFCFLOWFITTING: "Pipe and duct fittings",
  IFCSANITARYTERMINAL: "Sanitary fixtures", IFCOPENINGELEMENT: "Openings", IFCGEOGRAPHICELEMENT: "Landscape", IFCTRANSPORTELEMENT: "Lifts and escalators",
};
const IFC_OFF = new Set(["IFCSPACE", "IFCOPENINGELEMENT"]);

async function parseIfc(data: ArrayBuffer) {
  const WebIFC = await import("web-ifc");
  const api = new WebIFC.IfcAPI();
  api.SetWasmPath("/vendor/web-ifc/", true);
  await api.Init(undefined, true);
  let model = -1;
  try {
    model = api.OpenModel(new Uint8Array(data), { COORDINATE_TO_ORIGIN: true });
    if (model < 0) throw new ModelError("This IFC file can't be read.");
    // One mesh per IFC class and color, however many elements: thousands of small meshes would be slow to draw.
    type Bucket = { cls: string; color: THREE.Color; opacity: number; pos: Float32Array[]; nor: Float32Array[]; idx: Uint32Array[]; verts: number };
    const buckets = new Map<string, Bucket>();
    const m4 = new THREE.Matrix4(), n3 = new THREE.Matrix3(), v = new THREE.Vector3();
    api.StreamAllMeshes(model, (mesh) => {
      const cls = String(api.GetNameFromTypeCode(api.GetLineType(model, mesh.expressID)) ?? "IFCPRODUCT").toUpperCase();
      const placed = mesh.geometries;
      for (let i = 0; i < placed.size(); i++) {
        const pg = placed.get(i);
        const g = api.GetGeometry(model, pg.geometryExpressID);
        const verts = api.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize());
        const index = api.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize());
        const c = pg.color;
        const key = `${cls}|${c.x.toFixed(3)},${c.y.toFixed(3)},${c.z.toFixed(3)},${c.w.toFixed(2)}`;
        let b = buckets.get(key);
        if (!b) buckets.set(key, (b = { cls, color: new THREE.Color().setRGB(c.x, c.y, c.z, THREE.SRGBColorSpace), opacity: c.w, pos: [], nor: [], idx: [], verts: 0 }));
        m4.fromArray(pg.flatTransformation);
        n3.getNormalMatrix(m4);
        const count = verts.length / 6;
        const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
        for (let k = 0; k < count; k++) {
          v.set(verts[k * 6], verts[k * 6 + 1], verts[k * 6 + 2]).applyMatrix4(m4);
          pos[k * 3] = v.x; pos[k * 3 + 1] = v.y; pos[k * 3 + 2] = v.z;
          v.set(verts[k * 6 + 3], verts[k * 6 + 4], verts[k * 6 + 5]).applyMatrix3(n3).normalize();
          nor[k * 3] = v.x; nor[k * 3 + 1] = v.y; nor[k * 3 + 2] = v.z;
        }
        const base = b.verts;
        const idx = new Uint32Array(index.length);
        for (let k = 0; k < index.length; k++) idx[k] = index[k] + base;
        b.pos.push(pos); b.nor.push(nor); b.idx.push(idx); b.verts += count;
        g.delete();
      }
    });
    const root = new THREE.Group();
    const layers: ModelLayer[] = [];
    const parts = new Map<string, THREE.Object3D[]>();
    const byName = new Map<string, string>();
    for (const b of buckets.values()) {
      if (!b.verts) continue;
      const geometry = new THREE.BufferGeometry();
      const pos = new Float32Array(b.verts * 3), nor = new Float32Array(b.verts * 3);
      let at = 0;
      for (const p of b.pos) { pos.set(p, at); at += p.length; }
      at = 0;
      for (const p of b.nor) { nor.set(p, at); at += p.length; }
      const total = b.idx.reduce((n, a) => n + a.length, 0);
      const index = new Uint32Array(total);
      at = 0;
      for (const a of b.idx) { index.set(a, at); at += a.length; }
      geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
      geometry.setIndex(new THREE.BufferAttribute(index, 1));
      const see = b.opacity < 0.99;
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
        color: b.color, roughness: 0.85, metalness: 0, transparent: see, opacity: see ? Math.max(0.15, b.opacity) : 1, depthWrite: !see,
      }));
      const name = IFC_NAMES[b.cls] ?? b.cls.replace(/^IFC/, "").toLowerCase().replace(/^./, (ch) => ch.toUpperCase());
      mesh.name = name;
      let id = byName.get(name);
      if (!id) {
        id = `c${layers.length}`;
        byName.set(name, id);
        layers.push({ id, name, color: `#${b.color.getHexString()}`, ...(IFC_OFF.has(b.cls) ? { off: true } : {}) });
        parts.set(id, []);
      }
      parts.get(id)!.push(mesh);
      root.add(mesh);
    }
    layers.sort((a, b) => a.name.localeCompare(b.name));
    return { root, layers, parts };
  } catch (e) {
    if (e instanceof ModelError) throw e;
    throw new ModelError("This IFC file can't be read.");
  } finally {
    try { if (model >= 0) api.CloseModel(model); } catch { /* already closed */ }
  }
}
