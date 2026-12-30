// The 3D scene behind a model on the board: one WebGL canvas with the model, lights and a camera that is moved the way Rhino
// moves its own (see onPress and key). It draws only when something changes (a turn, a layer switched, a resize), never in a
// loop, so an open model costs nothing while it sits still. Loaded only when a model is opened or added (it brings three.js).
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { ModelLayer, ModelShading, ModelView, UpAxis } from "@/lib/board/models";

/** A model read from a file, ready to draw. */
export type LoadedModel = {
  root: THREE.Object3D;
  layers: ModelLayer[];
  /** The objects of each layer, by layer id. */
  parts: Map<string, THREE.Object3D[]>;
  up: UpAxis;
  triangles: number;
  /** The file brought materials of its own (a Rhino file's render materials), so it opens showing them. */
  materials?: boolean;
};

/** Models up to this many triangles get their edges drawn, which reads better for plain massing models. */
const EDGE_TRIANGLES = 400_000;
/** Larger ones only get them when a look that is nothing without edges is asked for (finding them takes a moment), up to this size. */
const EDGE_ON_DEMAND = 2_000_000;
const EDGE_COLOR = 0x475569;
/** Lines that stand alone (wireframe): a mid grey that reads on the light and the dark background. */
const WIRE_COLOR = 0x64748b;
const INK = 0x111827;

/** How fast a Ctrl-drag and the wheel zoom: half a screen of dragging about doubles the model, a notch of the wheel is a tenth. */
const DRAG_ZOOM = 5, WHEEL_ZOOM = 2;

/** Rhino's four viewports, and any other parallel view. */
export type ViewName = "perspective" | "top" | "front" | "right" | "parallel";

type Cam = THREE.PerspectiveCamera | THREE.OrthographicCamera;
/** Where the camera stands, for stepping back and forth through the views (Home and End). */
type Stand = { position: THREE.Vector3; target: THREE.Vector3; parallel?: number };
/** Looking at the whole model from the front left, a little from above. */
const THREE_QUARTER = new THREE.Vector3(-0.75, 0.55, 1).normalize();
/** From where each parallel view looks, in the scene (Y up; the model's front faces +Z). Top leans a hair forward so "up" stays defined. */
const FROM: Record<"top" | "front" | "right", THREE.Vector3> = {
  top: new THREE.Vector3(0, 1, 1e-4).normalize(),
  front: new THREE.Vector3(0, 0, 1),
  right: new THREE.Vector3(1, 0, 0),
};

export class ModelStage {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private persp = new THREE.PerspectiveCamera(32, 4 / 3, 0.1, 1000);
  private flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
  private camera: Cam = this.persp;
  private aspect = 4 / 3;
  /** What the parallel camera shows top to bottom at zoom 1, in scene units. */
  private flatHeight = 2;
  private controls: OrbitControls | null = null;
  private past: Stand[] = [];
  private future: Stand[] = [];
  private last: Stand | null = null;
  private settling: ReturnType<typeof setTimeout> | 0 = 0;
  /** The view was moved or zoomed since it last settled, so what it turns around has to be found again. */
  private shifted = false;
  private originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private looks = new Map<string, THREE.Material>();
  private edgeLines: THREE.LineSegments[] = [];
  private edges = false;
  private textured = false;
  private look: ModelShading = "rendered";
  private edgeMat = new THREE.LineBasicMaterial({ color: EDGE_COLOR, transparent: true, opacity: 0.5 });
  private throughMat = new THREE.LineBasicMaterial({ color: EDGE_COLOR, transparent: true, opacity: 0.45, depthTest: false });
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
    this.scene.add(this.persp, this.flat);
    this.scene.add(this.holder);
    if (interactive) {
      // Ahead of the controls' own listener, which reads what we decide here.
      canvas.addEventListener("pointerdown", this.onPress, true);
      canvas.addEventListener("wheel", this.onWheel, { passive: true, capture: true });
      const c = new OrbitControls(this.camera, canvas);
      c.enableDamping = false;
      c.zoomToCursor = true;
      c.rotateSpeed = 0.9;
      c.addEventListener("change", () => { this.requestRender(); });
      c.addEventListener("end", () => { this.onMove?.(); this.settleSoon(); });
      this.controls = c;
    }
  }

  /**
   * The mouse as in Rhino: a right-drag turns a perspective view and moves a parallel one; with Shift it moves, with Ctrl (or
   * Alt) it zooms, and Ctrl+Shift turns even a parallel view. The left button does the same, as there is nothing to select
   * here, and the middle one moves. The controls swap turning and moving themselves when a modifier is down, hence the crosses.
   */
  private onPress = (e: PointerEvent) => {
    this.settle();
    const c = this.controls;
    if (!c) return;
    if (e.pointerType === "touch") { c.zoomSpeed = 1; if (!e.isPrimary) this.shifted = true; return; }
    c.zoomSpeed = DRAG_ZOOM;
    const zoom = e.ctrlKey || e.metaKey, swapped = zoom || e.shiftKey;
    let drag: THREE.MOUSE;
    if (zoom && e.shiftKey) drag = THREE.MOUSE.PAN;
    else if (zoom || e.altKey) drag = THREE.MOUSE.DOLLY;
    else if (e.shiftKey) drag = THREE.MOUSE.ROTATE;
    else drag = this.parallel ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    const turning = swapped ? drag === THREE.MOUSE.PAN : drag === THREE.MOUSE.ROTATE;
    c.mouseButtons = { LEFT: drag, RIGHT: drag, MIDDLE: swapped ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN };
    if (!turning || e.button === 1) this.shifted = true;
  };

  private onWheel = () => { this.shifted = true; if (this.controls) this.controls.zoomSpeed = WHEEL_ZOOM; };

  /**
   * Rhino's keys: the arrows turn the view (and move it with Shift, or in a parallel view), Page Up and Page Down zoom, Home
   * and End step back and forth through the views, Ctrl+Shift+E shows the whole model. True when the key was one of these.
   */
  key(e: { key: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): boolean {
    const c = this.controls;
    if (!c || !this.model) return false;
    const mod = e.ctrlKey || e.metaKey;
    const dx = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0, dy = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (dx || dy) {
      if (e.altKey) return false;
      if (e.shiftKey || mod || this.parallel) { c.pan(-dx * 48, -dy * 48); this.shifted = true; }
      else { c.rotateLeft(-dx * (Math.PI / 36)); c.rotateUp(-dy * (Math.PI / 36)); }
    } else if ((e.key === "PageUp" || e.key === "PageDown") && !mod && !e.shiftKey && !e.altKey) {
      if (e.key === "PageUp") c.dollyIn(0.85); else c.dollyOut(0.85);
      this.shifted = true;
    } else if (e.key === "Home" && !mod) { this.step(this.past, this.future); return true; }
    else if (e.key === "End" && !mod) { this.step(this.future, this.past); return true; }
    else if (mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === "e") { this.zoomExtents(); return true; }
    else return false;
    c.update();
    this.onMove?.();
    this.settleSoon();
    return true;
  }

  private get parallel() { return this.camera === this.flat; }

  /** Which of Rhino's viewports this is. */
  get viewName(): ViewName {
    if (!this.parallel) return "perspective";
    const back = this.camera.getWorldDirection(new THREE.Vector3()).negate();
    for (const name of ["top", "front", "right"] as const) if (back.distanceTo(FROM[name]) < 2e-3) return name;
    return "parallel";
  }

  /** Top, Front and Right are parallel views of the whole model; Perspective is the view a model opens with. */
  setView(name: Exclude<ViewName, "parallel">) {
    this.settle();
    if (name === "perspective") this.frame(THREE_QUARTER, false); else this.frame(FROM[name], true);
    this.settle();
  }

  /** The whole model, seen from where the camera stands now. */
  zoomExtents() {
    this.settle();
    const from = this.camera.getWorldDirection(new THREE.Vector3()).negate();
    this.frame(this.viewName === "top" ? FROM.top : from, this.parallel);
    this.settle();
  }

  private settleSoon() {
    if (this.settling) clearTimeout(this.settling);
    this.settling = setTimeout(() => { this.settling = 0; this.settle(); }, 300);
  }

  /** Once the view has come to rest: finds what it now turns around, and remembers the view before it for Home. */
  private settle() {
    if (this.settling) { clearTimeout(this.settling); this.settling = 0; }
    if (!this.controls || !this.model) return;
    if (this.shifted && !this.parallel) this.retarget();
    this.shifted = false;
    const now = this.stand();
    if (this.last && !sameStand(this.last, now)) {
      this.past.push(this.last);
      if (this.past.length > 60) this.past.shift();
      this.future.length = 0;
    }
    this.last = now;
  }

  /**
   * After moving or zooming, the view turns around what is in its middle (as Rhino does), not around a point left far behind:
   * the surface there, or else the depth of the model's center.
   */
  private retarget() {
    const c = this.controls!;
    const from = this.camera.position, dir = this.camera.getWorldDirection(new THREE.Vector3());
    const meshes: THREE.Object3D[] = [];
    this.holder.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o); });
    const ray = new THREE.Raycaster(from, dir);
    let depth = 0;
    try { depth = ray.intersectObjects(meshes, false)[0]?.distance ?? 0; } catch { /* a mesh that can't be probed */ }
    if (!(depth > 0)) depth = Math.max(this.center.clone().sub(from).dot(dir), this.radius * 0.05);
    c.target.copy(from).addScaledVector(dir, depth);
    c.update();
  }

  private stand(): Stand {
    return { position: this.camera.position.clone(), target: (this.controls?.target ?? this.center).clone(), ...(this.parallel ? { parallel: this.flatHeight / this.flat.zoom } : {}) };
  }

  private step(from: Stand[], to: Stand[]) {
    this.settle();
    const next = from.pop();
    if (!next || !this.last) return;
    to.push(this.last);
    this.last = next;
    this.useCamera(next.parallel);
    this.camera.position.copy(next.position);
    this.lookAt(next.target);
    this.onMove?.();
  }

  /** Perspective, or parallel showing `parallel` scene units top to bottom. The new camera starts where the other one stood. */
  private useCamera(parallel?: number) {
    const next: Cam = parallel ? this.flat : this.persp;
    if (parallel) { this.flatHeight = parallel; this.flat.zoom = 1; }
    if (next !== this.camera) {
      next.position.copy(this.camera.position);
      next.quaternion.copy(this.camera.quaternion);
      next.add(this.headlight);
      next.add(this.headlight.target);
      this.camera = next;
      if (this.controls) this.controls.object = next;
    }
    this.shape();
  }

  /** Fits both cameras to the canvas. */
  private shape() {
    this.persp.aspect = this.aspect;
    this.persp.updateProjectionMatrix();
    const h = this.flatHeight / 2;
    this.flat.top = h; this.flat.bottom = -h; this.flat.left = -h * this.aspect; this.flat.right = h * this.aspect;
    this.flat.updateProjectionMatrix();
  }

  setModel(model: LoadedModel) {
    this.model = model;
    this.holder.clear();
    this.holder.add(model.root);
    this.prepare(model);
    this.setUp(model.up);
    this.setShading(this.defaultShading);
  }

  /** Makes every material safe to look at from any side, and finds the edges of plain models. */
  private prepare(model: LoadedModel) {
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
    this.textured = false;
    for (const m of meshes) {
      if (!m.geometry.getAttribute("normal") && m.geometry.getAttribute("position")) m.geometry.computeVertexNormals();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        if (!mat) continue;
        mat.side = THREE.DoubleSide;
        if ((mat as THREE.MeshStandardMaterial).map) this.textured = true;
      }
      this.originals.set(m, m.material);
    }
    if (model.triangles <= EDGE_TRIANGLES) this.findEdges();
  }

  private findEdges() {
    this.edges = true;
    for (const m of this.originals.keys()) {
      const skinned = (m as unknown as THREE.SkinnedMesh).isSkinnedMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh;
      if (skinned || !m.geometry.getAttribute("position")) continue;
      try {
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 28), this.edgeMat);
        e.userData.edges = true;
        e.raycast = () => {};
        m.add(e);
        this.edgeLines.push(e);
      } catch { /* a broken mesh simply has no edges */ }
    }
  }

  /** How a file is drawn when nobody chose: with its materials or textures when it has some, else shaded in its colors with edges. */
  get defaultShading(): ModelShading { return this.textured || this.model?.materials ? "rendered" : "shaded"; }
  get shading(): ModelShading { return this.look; }

  /**
   * Rhino's display modes. Rendered shows the file's own materials; the others replace them: Shaded with plain matte colors
   * and edges, Ghosted the same but see-through, X-Ray with every edge showing through, Wireframe with edges alone, Technical
   * as a white line drawing. Very large models have no edges (see EDGE_ON_DEMAND) and get the nearest thing.
   */
  setShading(mode: ModelShading) {
    this.look = mode;
    if (!this.model) return;
    const edgy = mode === "wireframe" || mode === "technical" || mode === "xray";
    if (edgy && !this.edges && this.model.triangles <= EDGE_ON_DEMAND) this.findEdges();
    const lines = this.edges && mode !== "rendered" && (edgy || this.model.triangles <= EDGE_TRIANGLES);
    this.edgeMat.opacity = mode === "wireframe" || mode === "technical" ? 1 : 0.5;
    this.edgeMat.color.set(mode === "technical" ? INK : mode === "wireframe" ? WIRE_COLOR : EDGE_COLOR);
    for (const e of this.edgeLines) { e.visible = lines; e.material = mode === "xray" ? this.throughMat : this.edgeMat; }
    for (const [m, original] of this.originals) {
      const edged = lines && m.children.some((c) => c.userData.edges);
      m.material = Array.isArray(original) ? original.map((mat) => this.dress(mat, mode, edged)) : this.dress(original, mode, edged);
    }
    this.requestRender();
  }

  /** The material that stands in for `mat` in a display mode; `edged`: the mesh has its edges drawn. */
  private dress(mat: THREE.Material, mode: ModelShading, edged: boolean): THREE.Material {
    if (mode === "rendered" || !mat) return mat;
    const kind = mode === "wireframe" ? (edged ? "none" : "wires") : mode === "technical" ? (edged ? "paper" : "clay") : mode === "ghosted" || (mode === "xray" && !edged) ? "ghost" : "matte";
    const key = kind === "none" ? kind : `${kind}:${mat.uuid}`;
    let made = this.looks.get(key);
    if (made) return made;
    // Pushed back a little, so the edges lying on a face are not swallowed by it.
    const back = { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
    const src = mat as THREE.MeshStandardMaterial;
    if (kind === "none") made = new THREE.MeshBasicMaterial({ visible: false });
    else if (kind === "wires") made = new THREE.MeshBasicMaterial({ color: WIRE_COLOR, wireframe: true });
    else if (kind === "paper") made = new THREE.MeshBasicMaterial({ color: 0xffffff, ...back });
    else {
      const ghost = kind === "ghost";
      made = new THREE.MeshStandardMaterial({
        color: kind === "clay" ? new THREE.Color(0xffffff) : plainColor(src), roughness: 0.85, metalness: 0, vertexColors: kind !== "clay" && src.vertexColors,
        flatShading: !!src.flatShading, transparent: ghost || src.transparent, opacity: ghost ? Math.min(src.opacity ?? 1, 0.3) : src.opacity ?? 1, depthWrite: !ghost, ...back,
      });
    }
    this.looks.set(key, made);
    return made;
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
  fit() { this.frame(THREE_QUARTER, false); }

  /** Looks at the whole model from the side `dir` points to, in perspective or in parallel. */
  private frame(dir: THREE.Vector3, parallel: boolean) {
    this.measure();
    dir = dir.clone().normalize();
    // As close as keeps every corner of the model's box in the picture, with a little air around it.
    const tanV = Math.tan((this.persp.fov * Math.PI) / 360), tanH = tanV * this.aspect;
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
    const upv = new THREE.Vector3().crossVectors(dir, right);
    let dist = this.radius * 0.01, tall = this.radius * 0.01;
    const p = new THREE.Vector3();
    if (!this.box.isEmpty()) {
      for (let i = 0; i < 8; i++) {
        p.set(i & 1 ? this.box.max.x : this.box.min.x, i & 2 ? this.box.max.y : this.box.min.y, i & 4 ? this.box.max.z : this.box.min.z).sub(this.center);
        const toward = p.dot(dir);
        dist = Math.max(dist, toward + Math.abs(p.dot(right)) / tanH, toward + Math.abs(p.dot(upv)) / tanV);
        tall = Math.max(tall, 2 * Math.abs(p.dot(upv)), (2 * Math.abs(p.dot(right))) / this.aspect);
      }
    } else { dist = this.radius / Math.sin(Math.atan(Math.min(tanV, tanH))); tall = this.radius * 2; }
    this.useCamera(parallel ? tall * 1.12 : undefined);
    this.camera.position.copy(this.center).addScaledVector(dir, parallel ? this.radius * 3 : dist * 1.12);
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
      ...(this.parallel ? { parallel: round(this.flatHeight / this.flat.zoom) } : {}),
      shading: this.look,
    };
  }

  /** Goes to a saved view (with its layers and its look); the whole model when there is none. */
  applyView(view: ModelView | null | undefined) {
    if (view?.up && view.up !== this.up) this.setUp(view.up);
    this.setHidden(view?.hidden ?? this.model?.layers.filter((l) => l.off).map((l) => l.id) ?? []);
    this.setShading(view?.shading ?? this.defaultShading);
    if (!view) this.fit();
    else {
      this.useCamera(view.parallel);
      this.camera.position.fromArray(view.position);
      this.lookAt(new THREE.Vector3().fromArray(view.target));
    }
    if (this.settling) { clearTimeout(this.settling); this.settling = 0; }
    this.shifted = false;
    this.settle();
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
    this.aspect = Math.max(1, width) / Math.max(1, height);
    this.shape();
    this.requestRender();
  }

  requestRender() {
    if (this.queued) return;
    this.queued = requestAnimationFrame(() => { this.queued = 0; this.render(); });
  }

  render() {
    // Near and far follow the model and the distance to it, so nothing is cut off and depth stays precise at any scale.
    const d = this.camera.position.distanceTo(this.center);
    if (this.parallel) {
      // A parallel camera sees what is behind it too, so it can never stand inside the model.
      this.camera.far = d + this.radius * 2;
      this.camera.near = -this.camera.far;
    } else {
      this.camera.near = Math.max((d - this.radius) * 0.5, this.radius / 2000, 1e-7);
      this.camera.far = (d + this.radius) * 2 + this.radius;
    }
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
  }

  /** A picture of the current view: on a see-through background, or on `background` (a CSS color), which gives a JPEG. */
  async snapshot(width: number, height: number, background?: string): Promise<Blob> {
    const size = this.renderer.getSize(new THREE.Vector2()), ratio = this.renderer.getPixelRatio(), aspect = this.aspect;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.aspect = width / height;
    this.shape();
    this.render();
    // Copied out at once: the drawing buffer is only good until the browser next paints.
    const copy = document.createElement("canvas");
    copy.width = width; copy.height = height;
    const ctx = copy.getContext("2d")!;
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, width, height); }
    ctx.drawImage(this.canvas, 0, 0);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(size.x, size.y, false);
    this.aspect = aspect;
    this.shape();
    this.render();
    const blob = await new Promise<Blob | null>((r) => copy.toBlob(r, background ? "image/jpeg" : "image/webp", 0.92));
    // Safari can't write WebP and hands back a PNG, which is fine too.
    if (!blob) throw new Error("no picture");
    return blob;
  }

  dispose() {
    if (this.queued) cancelAnimationFrame(this.queued);
    if (this.settling) clearTimeout(this.settling);
    this.canvas.removeEventListener("pointerdown", this.onPress, true);
    this.canvas.removeEventListener("wheel", this.onWheel, true);
    this.controls?.dispose();
    // Back in its own materials, so those are the ones found and freed below.
    for (const [m, original] of this.originals) m.material = original;
    for (const made of this.looks.values()) made.dispose();
    this.edgeMat.dispose();
    this.throughMat.dispose();
    this.originals.clear();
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

const sameStand = (a: Stand, b: Stand) => {
  const size = Math.max(a.position.distanceTo(a.target), 1e-9);
  return a.position.distanceTo(b.position) < size * 1e-6 && a.target.distanceTo(b.target) < size * 1e-6 && Math.abs((a.parallel ?? 0) - (b.parallel ?? 0)) <= (a.parallel ?? 0) * 1e-6;
};

const tints = new WeakMap<THREE.Texture, THREE.Color | null>();
/** The one color a material is shaded in: its own, or with a texture, the average of the picture. */
function plainColor(mat: THREE.MeshStandardMaterial): THREE.Color {
  const color = mat.color?.isColor ? mat.color.clone() : new THREE.Color(0xd9dde3);
  const map = mat.map;
  if (!map) return color;
  let tint = tints.get(map);
  if (tint === undefined) {
    tint = null;
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 4;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(map.image as CanvasImageSource, 0, 0, 4, 4);
      const d = ctx.getImageData(0, 0, 4, 4).data;
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; r += d[i] * a; g += d[i + 1] * a; b += d[i + 2] * a; n += a; }
      if (n > 0) tint = new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
    } catch { /* a texture that can't be read as a picture (compressed, or from elsewhere): the material's own color */ }
    tints.set(map, tint);
  }
  return tint ? color.multiply(tint) : color;
}

/** Six significant digits are plenty for a camera position, and keep the saved view short. */
const round = (n: number) => Number(n.toPrecision(7));
