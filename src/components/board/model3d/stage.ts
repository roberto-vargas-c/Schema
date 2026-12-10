// The 3D scene behind a model on the board: one WebGL canvas with the model, lights and an orbiting camera. It draws only when
// something changes (a turn, a layer switched, a resize), never in a loop, so an open model costs nothing while it sits still.
// Loaded only when a model is opened or added (it brings three.js with it).
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { ModelLayer, ModelView, UpAxis } from "@/lib/board/models";

/** A model read from a file, ready to draw. */
export type LoadedModel = {
  root: THREE.Object3D;
  layers: ModelLayer[];
  /** The objects of each layer, by layer id. */
  parts: Map<string, THREE.Object3D[]>;
  up: UpAxis;
  triangles: number;
};

/** Models up to this many triangles get their edges drawn, which reads better for plain massing models. */
const EDGE_TRIANGLES = 400_000;
const EDGE_COLOR = 0x475569;

export class ModelStage {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 4 / 3, 0.1, 1000);
  private controls: OrbitControls | null = null;
  private holder = new THREE.Group();
  private headlight = new THREE.DirectionalLight(0xffffff, 1.35);
  private model: LoadedModel | null = null;
  private center = new THREE.Vector3();
  private radius = 1;
  private box = new THREE.Box3();
  private queued = 0;
  private hidden = new Set<string>();
  private env: THREE.Texture | null = null;
  /** Called after the camera was moved by hand. */
  onMove: (() => void) | null = null;

  /** `interactive`: the canvas takes drags, wheel and touches to turn, zoom and pan. */
  constructor(canvas: HTMLCanvasElement, interactive: boolean) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.3;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7280, 0.7));
    // A light that travels with the camera, so the faces turned to the viewer are always lit and each face has its own shade.
    this.headlight.position.set(-0.7, 0.8, 0.9);
    this.camera.add(this.headlight);
    this.camera.add(this.headlight.target);
    this.headlight.target.position.set(0, 0, -1);
    this.scene.add(this.camera);
    this.scene.add(this.holder);
    if (interactive) {
      const c = new OrbitControls(this.camera, canvas);
      c.enableDamping = false;
      c.zoomToCursor = true;
      c.rotateSpeed = 0.9;
      c.addEventListener("change", () => { this.requestRender(); });
      c.addEventListener("end", () => this.onMove?.());
      this.controls = c;
    }
  }

  setModel(model: LoadedModel) {
    this.model = model;
    this.holder.clear();
    this.holder.add(model.root);
    this.prepare(model);
    this.setUp(model.up);
  }

  /** Makes every material safe to look at from any side, and gives plain models their edges. */
  private prepare(model: LoadedModel) {
    const edges = model.triangles <= EDGE_TRIANGLES;
    const edgeMat = new THREE.LineBasicMaterial({ color: EDGE_COLOR, transparent: true, opacity: 0.5 });
    const meshes: THREE.Mesh[] = [];
    model.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) meshes.push(m);
      const line = o as THREE.Line;
      if (line.isLine || (o as THREE.Points).isPoints) {
        // Black or white curves vanish on one of the board's two backgrounds: a mid grey reads on both.
        for (const mat of Array.isArray(line.material) ? line.material : [line.material]) {
          const col = (mat as THREE.LineBasicMaterial).color;
          if (!col || (mat as THREE.Material).vertexColors) continue;
          const l = 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b;
          if (l < 0.08 || l > 0.8) col.set(0x64748b);
        }
      }
    });
    for (const m of meshes) {
      if (!m.geometry.getAttribute("normal") && m.geometry.getAttribute("position")) m.geometry.computeVertexNormals();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) if (mat) mat.side = THREE.DoubleSide;
      const skinned = (m as unknown as THREE.SkinnedMesh).isSkinnedMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh;
      if (edges && !skinned && m.geometry.getAttribute("position")) {
        try {
          const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 28), edgeMat);
          e.userData.edges = true;
          e.raycast = () => {};
          m.add(e);
        } catch { /* a broken mesh simply has no edges */ }
      }
    }
  }

  /** Which way is up in the file. */
  setUp(up: UpAxis) {
    if (!this.model) return;
    this.model.up = up;
    this.holder.rotation.set(up === "z" ? -Math.PI / 2 : 0, 0, 0);
    this.holder.updateMatrixWorld(true);
    this.measure();
  }

  get up(): UpAxis { return this.model?.up ?? "y"; }

  /** The model's size, from what is visible now. */
  private measure() {
    const box = new THREE.Box3();
    const one = new THREE.Box3();
    this.holder.updateMatrixWorld(true);
    this.holder.traverseVisible((o) => {
      const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      if (!g || o.userData.edges || !g.getAttribute("position")) return;
      if (!g.boundingBox) g.computeBoundingBox();
      if (!g.boundingBox || g.boundingBox.isEmpty()) return;
      one.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
      if (Number.isFinite(one.min.x + one.max.x + one.min.y + one.max.y + one.min.z + one.max.z)) box.union(one);
    });
    this.box.copy(box);
    if (box.isEmpty()) { this.center.set(0, 0, 0); this.radius = 1; return; }
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    this.center.copy(sphere.center);
    this.radius = Math.max(sphere.radius, 1e-6);
  }

  /** Looks at the whole model from the front left, a little from above. */
  fit() {
    this.measure();
    const dir = new THREE.Vector3(-0.75, 0.55, 1).normalize();
    // As close as keeps every corner of the model's box in the picture, with a little air around it.
    const tanV = Math.tan((this.camera.fov * Math.PI) / 360), tanH = tanV * this.camera.aspect;
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
    const upv = new THREE.Vector3().crossVectors(dir, right);
    let dist = this.radius * 0.01;
    const p = new THREE.Vector3();
    if (!this.box.isEmpty()) {
      for (let i = 0; i < 8; i++) {
        p.set(i & 1 ? this.box.max.x : this.box.min.x, i & 2 ? this.box.max.y : this.box.min.y, i & 4 ? this.box.max.z : this.box.min.z).sub(this.center);
        const toward = p.dot(dir);
        dist = Math.max(dist, toward + Math.abs(p.dot(right)) / tanH, toward + Math.abs(p.dot(upv)) / tanV);
      }
    } else dist = this.radius / Math.sin(Math.atan(Math.min(tanV, tanH)));
    this.camera.position.copy(this.center).addScaledVector(dir, dist * 1.12);
    this.lookAt(this.center);
  }

  private lookAt(target: THREE.Vector3) {
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(target);
    if (this.controls) { this.controls.target.copy(target); this.controls.update(); }
    this.requestRender();
  }

  /** The current view, in the model's own units. */
  getView(): ModelView {
    const target = this.controls?.target ?? this.center;
    return {
      position: this.camera.position.toArray().map(round) as [number, number, number],
      target: target.toArray().map(round) as [number, number, number],
      ...(this.hidden.size ? { hidden: [...this.hidden] } : {}),
      up: this.up,
    };
  }

  /** Goes to a saved view (and its layers); the whole model when there is none. */
  applyView(view: ModelView | null | undefined) {
    if (view?.up && view.up !== this.up) this.setUp(view.up);
    this.setHidden(view?.hidden ?? this.model?.layers.filter((l) => l.off).map((l) => l.id) ?? []);
    if (!view) { this.fit(); return; }
    this.camera.position.fromArray(view.position);
    this.lookAt(new THREE.Vector3().fromArray(view.target));
  }

  setHidden(ids: Iterable<string>) {
    this.hidden = new Set(ids);
    if (!this.model) return;
    for (const [id, objects] of this.model.parts) for (const o of objects) o.visible = !this.hidden.has(id);
    this.requestRender();
  }

  resize(width: number, height: number, pixelRatio: number) {
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)), false);
    this.camera.aspect = Math.max(1, width) / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  requestRender() {
    if (this.queued) return;
    this.queued = requestAnimationFrame(() => { this.queued = 0; this.render(); });
  }

  render() {
    // Near and far follow the model and the distance to it, so nothing is cut off and depth stays precise at any scale.
    const d = this.camera.position.distanceTo(this.center);
    this.camera.near = Math.max((d - this.radius) * 0.5, this.radius / 2000, 1e-7);
    this.camera.far = (d + this.radius) * 2 + this.radius;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
  }

  /** A picture of the current view: on a see-through background, or on `background` (a CSS color), which gives a JPEG. */
  async snapshot(width: number, height: number, background?: string): Promise<Blob> {
    const size = this.renderer.getSize(new THREE.Vector2()), ratio = this.renderer.getPixelRatio(), aspect = this.camera.aspect;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.render();
    // Copied out at once: the drawing buffer is only good until the browser next paints.
    const copy = document.createElement("canvas");
    copy.width = width; copy.height = height;
    const ctx = copy.getContext("2d")!;
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, width, height); }
    ctx.drawImage(this.canvas, 0, 0);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(size.x, size.y, false);
    this.camera.aspect = aspect;
    this.render();
    const blob = await new Promise<Blob | null>((r) => copy.toBlob(r, background ? "image/jpeg" : "image/webp", 0.92));
    // Safari can't write WebP and hands back a PNG, which is fine too.
    if (!blob) throw new Error("no picture");
    return blob;
  }

  dispose() {
    if (this.queued) cancelAnimationFrame(this.queued);
    this.controls?.dispose();
    const seen = new Set<THREE.Material>();
    this.holder.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) {
        if (seen.has(mat)) continue;
        seen.add(mat);
        for (const v of Object.values(mat)) if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose();
        mat.dispose();
      }
    });
    this.holder.clear();
    this.env?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** Six significant digits are plenty for a camera position, and keep the saved view short. */
const round = (n: number) => Number(n.toPrecision(7));
