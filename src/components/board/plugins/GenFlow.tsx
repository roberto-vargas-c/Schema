"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, Copy, Film, ImageUp, Maximize2, Plus, Sparkles, SquareArrowOutUpRight, StickyNote, SwatchBook, Trash2 } from "lucide-react";
import { makeElement, newId, type BoardElement, type ConnectorElement, type GenElement, type GenPicture, type ImageElement, type VideoElement } from "@/lib/board/types";
import {
  FLOW_LINE, GEN_ASPECTS, GEN_MAX_PICTURES, canFeed, feedKind, flowLink, freeSpot, genBusy, genHeight, genInputs, genLayout, genPrompt, isGen, nodeAfter,
  pictureOf, shownPicture, spotBefore, wordsOf, type GenInput,
} from "@/lib/board/gen";
import { FIDELITY, MAX_REFS, REFS_MAX, RENDER_MAX_SIDE, RENDER_STYLES, costLabel, costOf, modelFor, nearestRatio, renderCaption, type Fidelity } from "@/lib/board/render";
import { snipPixels } from "@/lib/board/snip";
import { worldToScreenStyle } from "../geometry";
import { ModelPicker, canvas, loadImage, onWhite, packReferences, pictureAndMask, shrink, toBlob, type Status } from "./RenderPanel";
import { PluginPanel, Section, type PluginContext } from "./shared";
import { MadeWith, WorkflowBody, type ComfyState } from "./ComfyPanel";
import { comfyDone, comfyInputs, type ComfyInput, type ComfyRun } from "@/lib/board/comfy";
import { tr, trn } from "@/lib/i18n";

type RunKind = "render" | "variation" | "upscale";
/** A screenshot shown before it goes on the board: the part it is of, and its picture once it has been taken. */
export type SnipShot = { rect: { x: number; y: number; width: number; height: number }; forNode: boolean; picture?: Blob; url?: string; width?: number; height?: number; adding?: boolean };
type Box = { x: number; y: number; width: number; height: number };
/** What the + button adds after an item: a node alone, or a node with a note or with reference pictures going into it too. */
type With = "none" | "note" | "pictures";

const PICTURE_TYPES = "image/png,image/jpeg,image/webp";

/** Asks for pictures with the browser's file dialog; none when it is closed. */
function pickPictures(): Promise<File[]> {
  return new Promise((done) => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: PICTURE_TYPES, multiple: true });
    input.onchange = () => done(Array.from(input.files ?? []));
    input.addEventListener("cancel", () => done([]));
    input.click();
  });
}

/** A frame of a video (where it starts playing), as the board shows it, at most `side` pixels wide or high. */
async function videoFrame(v: VideoElement, side: number): Promise<Blob> {
  const video = Object.assign(document.createElement("video"), { muted: true, playsInline: true, preload: "auto", crossOrigin: "anonymous" });
  const failed = new Error(tr("Couldn't read a frame of that video."));
  await new Promise<void>((ok, fail) => {
    video.onloadeddata = () => ok();
    video.onerror = () => fail(failed);
    setTimeout(() => fail(failed), 20_000);
    video.src = v.src;
  });
  const at = Math.min((v.trim?.start ?? 0) + 0.1, Math.max(0, (video.duration || 1) - 0.05));
  await new Promise<void>((ok) => { video.onseeked = () => ok(); setTimeout(ok, 5000); video.currentTime = at; });
  const c = v.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const w = video.videoWidth * c.width, h = video.videoHeight * c.height;
  if (!w || !h) throw failed;
  const k = Math.min(1, side / Math.max(w, h));
  const out = canvas(w * k, h * k);
  out.getContext("2d")!.drawImage(video, c.x * video.videoWidth, c.y * video.videoHeight, w, h, 0, 0, out.width, out.height);
  video.removeAttribute("src"); video.load();
  return toBlob(out, "image/jpeg");
}

/** The picture an item brings to a node, ready to send: a picture as the board shows it, a node's shown result, a link's preview or a video's frame. */
async function pictureBlob(e: BoardElement, side: number): Promise<Blob> {
  if (e.type === "video") return videoFrame(e as VideoElement, side);
  if (e.type === "image" && side >= RENDER_MAX_SIDE) return (await pictureAndMask(e as ImageElement, [])).picture;
  const src = pictureOf(e);
  const res = src ? await fetch(src).catch(() => null) : null;
  if (!res?.ok) throw new Error(tr("Couldn't read that picture."));
  return shrink(await res.blob(), side);
}

/**
 * AI image nodes on the board: starting a flow from an item (the + button), adding what goes into a node, running it, and what can
 * be done with its pictures. Runs go through the AI render plug-in's service, with its limits and credits.
 */
export function useGenFlow(ctx: PluginContext, query: string, o: {
  /** Whether a node is selected (its panel is open), so the render service's status is worth asking for. */
  active: boolean;
  /** The board's zoom, so new nodes come out at a size that reads well. */
  scale: number;
  /** Starts writing on a note. */
  edit: (id: string) => void;
  /** A picture of part of the board as it shows (PNG, see-through where the board is empty); null when nothing could be drawn. */
  capture: (rect: Box, pixelsPerUnit: number) => Promise<Blob | null>;
  /** The board's background color, which a screenshot is put on. */
  paper: string;
  /** Switches to the screenshot tool. */
  pickArea: () => void;
  /** Puts the screenshot tool away, once its picture is on the board. */
  donePicking: () => void;
}) {
  const opts = useRef(o);
  opts.current = o;
  /** The node the next screenshot goes into, when its camera port started the screenshot tool. */
  const snipFor = useRef<string | null>(null);
  /** The screenshot being looked at before it is added to the board. */
  const [shot, setShot] = useState<SnipShot | null>(null);
  const shotRef = useRef(shot);
  shotRef.current = shot;
  /** Counts screenshots taken, so one that finishes after a newer one (or after the tool was put away) is dropped. */
  const snipRun = useRef(0);
  const live = useRef(ctx);
  live.current = ctx;
  const scale = useRef(o.scale);
  scale.current = o.scale;
  const [status, setStatus] = useState<Status | null>(null);
  const [running, setRunning] = useState<Record<string, RunKind>>({});
  const runningRef = useRef(running);
  runningRef.current = running;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const statusRef = useRef(status);
  statusRef.current = status;

  /** ComfyUI workflows: what the person can run and the workspace's workflows, the runs under way by node, and the nodes asked to stop. */
  const [comfy, setComfy] = useState<ComfyState | null>(null);
  const comfyRef = useRef(comfy);
  comfyRef.current = comfy;
  const [runs, setRuns] = useState<Record<string, ComfyRun>>({});
  const stopping = useRef(new Set<string>());
  const comfyRefresh = () => fetch(`/api/boards/${ctx.boardId}/comfy${query}`).then((r) => r.json()).then((s: ComfyState) => { setComfy(s); return s; }).catch(() => null);
  useEffect(() => {
    if (!o.active) return;
    let on = true;
    fetch(`/api/boards/${ctx.boardId}/comfy${query}`).then((r) => r.json()).then((s: ComfyState) => on && setComfy(s)).catch(() => {});
    return () => { on = false; };
  }, [o.active, ctx.boardId, query]);

  const refresh = () => fetch(`/api/boards/${ctx.boardId}/render${query}`).then((r) => r.json()).then((s: Status) => { setStatus(s); return s; }).catch(() => null);
  useEffect(() => {
    if (!o.active) return;
    let on = true;
    fetch(`/api/boards/${ctx.boardId}/render${query}`).then((r) => r.json()).then((s: Status) => on && setStatus(s)).catch(() => {});
    return () => { on = false; };
  }, [o.active, ctx.boardId, query]);

  const find = (id: string) => live.current.elements.find((e) => e.id === id);
  const gen = (id: string) => { const e = find(id); return isGen(e) ? e : undefined; };
  const fail = (id: string, e: unknown) => setErrors((x) => ({ ...x, [id]: e instanceof Error ? e.message : tr("Something went wrong") }));
  const sizes = () => ({ min: 240 / scale.current, max: 520 / scale.current });

  /** Uploads pictures and puts them left of a node, each joined to it. */
  const addPictures = async (node: GenElement, files: File[], feeds: "image" | "reference" | undefined, also: BoardElement[] = []) => {
    const added: BoardElement[] = [];
    let z = Date.now();
    for (const [i, f] of files.entries()) {
      // the first of several pictures picked for "Image" is the one to work from; the rest are references
      const use = feeds === "image" && i > 0 ? "reference" : feeds;
      const url = await live.current.upload(f, f.name || `picture-${i + 1}.jpg`);
      const im = await loadImage(url);
      const height = node.width * 0.55, width = height * (im.width / Math.max(1, im.height));
      const spot = spotBefore(node, { width, height }, [...live.current.elements, ...also, ...added]);
      const pic = makeElement("image", spot.x, spot.y, { width, height, fill: "transparent", stroke: "transparent", z: z++ }) as ImageElement;
      pic.src = url;
      added.push(pic, flowLink(pic, node, use, z++));
    }
    live.current.api.add(added);
    return added;
  };

  /** A note to write the prompt on, left of a node and joined to it. */
  const noteFor = (node: GenElement, also: BoardElement[] = []) => {
    const side = node.width * 0.5;
    const spot = spotBefore(node, { width: side, height: side }, [...live.current.elements, ...also]);
    const note = makeElement("sticky", spot.x, spot.y, { width: side, height: side, fontSize: Math.max(8, Math.round(18 * (side / 180))) });
    return [note, flowLink(note, node, undefined, note.z + 1)];
  };

  /** The + button: a new node fed by `sourceId`, alone or with a note or reference pictures going into it too. */
  const start = async (sourceId: string, extra: With) => {
    const source = find(sourceId);
    if (!source) return;
    try {
      const files = extra === "pictures" ? await pickPictures() : [];
      if (extra === "pictures" && !files.length) return;
      const { min, max } = sizes();
      const { node, link } = nodeAfter(source, live.current.elements, min, max);
      const note = extra === "note" ? noteFor(node, [node]) : [];
      live.current.api.add([node, link, ...note]);
      const pics = files.length ? await addPictures(node, files, "reference", [node]) : [];
      live.current.reveal([source, node, ...note, ...pics].filter((e) => e.type !== "connector"));
      live.current.select([note[0]?.id ?? node.id]);
      if (note[0]) setTimeout(() => o.edit(note[0].id), 60);
    } catch (e) {
      live.current.toast(e instanceof Error ? e.message : tr("Something went wrong"));
    }
  };

  /** The node a wire pulled out of `sourceId` would plug into at board point `p`: the topmost one there that it doesn't feed yet. */
  const nodeAt = (sourceId: string, p: { x: number; y: number }, reach = 0): GenElement | undefined => {
    const els = live.current.elements;
    const fed = new Set(els.filter((e): e is ConnectorElement => e.type === "connector" && (e as ConnectorElement).from?.id === sourceId).map((k) => k.to?.id));
    return els.filter((e): e is GenElement => isGen(e) && e.id !== sourceId && !e.locked && !fed.has(e.id)
      && p.x >= e.x - reach && p.x <= e.x + e.width + reach && p.y >= e.y - reach && p.y <= e.y + e.height + reach)
      .sort((a, b) => b.z - a.z)[0];
  };

  /** A wire pulled out of the + button and dropped on a node: the item now goes into that node. */
  const join = (sourceId: string, nodeId: string) => {
    const source = find(sourceId), node = gen(nodeId);
    if (!source || !node || source.id === node.id) return;
    live.current.api.add([flowLink(source, node)]);
  };

  /** A wire pulled out of the + button and dropped on the board: a new node there, fed by the item. */
  const startAt = (sourceId: string, at: { x: number; y: number }) => {
    const source = find(sourceId);
    if (!source) return;
    const { min, max } = sizes();
    const width = Math.round(Math.min(max, Math.max(min, source.type === "gen" ? source.width : Math.max(source.width, source.height))));
    const height = genHeight(width, []);
    const spot = freeSpot({ x: at.x, y: at.y - height / 2, width, height }, live.current.elements, width * 0.06);
    const z = Date.now();
    const node = makeElement("gen", spot.x, spot.y, { width, height, z }) as GenElement;
    live.current.api.add([node, flowLink(source, node, undefined, z + 1)]);
    live.current.reveal([source, node]);
    live.current.select([node.id]);
  };

  /** A node's ports: a note for the prompt, the picture to work from, or reference pictures. */
  const addInput = async (id: string, what: "note" | "image" | "reference") => {
    const node = gen(id);
    if (!node) return;
    try {
      if (what === "note") {
        const note = noteFor(node);
        live.current.api.add(note);
        live.current.reveal([node, note[0]]);
        live.current.select([note[0].id]);
        setTimeout(() => o.edit(note[0].id), 60);
        return;
      }
      const files = await pickPictures();
      if (!files.length) return;
      if (what === "image" && !node.workflow) {
        // the new picture takes over as the one to work from
        const was = genInputs(node, live.current.elements).inputs.filter((i) => i.use === "image");
        live.current.api.updateMany(was.map((i) => ({ id: i.via.id, patch: { meta: { ...i.via.meta, feeds: "reference" as const } } })));
      }
      // a workflow has no references: each picture takes the next free port
      const pics = await addPictures(node, files, node.workflow ? undefined : what);
      live.current.reveal([node, ...pics.filter((e) => e.type !== "connector")]);
    } catch (e) { fail(id, e); }
  };

  /** Says how a joined picture is used: as the picture to work from (the others then become references) or as a reference. */
  const setUse = (id: string, input: GenInput, use: "image" | "reference") => {
    const node = gen(id);
    if (!node) return;
    const all = genInputs(node, live.current.elements).inputs.filter((i) => i.use !== "words");
    live.current.api.updateMany(all.map((i) => ({
      id: i.via.id,
      patch: { meta: { ...i.via.meta, feeds: i.via.id === input.via.id ? use : "reference" } } as Partial<ConnectorElement>,
    })));
  };

  /** A node's camera port: the next screenshot goes into this node. */
  const snipInto = (id: string) => {
    snipFor.current = id;
    live.current.toast(tr("Drag over the part of the board to use, or click an item, a frame or empty space for the whole view."));
    opts.current.pickArea();
  };
  /** Forgets the picture being looked at, if any. */
  const snipDrop = () => {
    snipRun.current++;
    setShot((was) => { if (was?.url) URL.revokeObjectURL(was.url); return null; });
  };
  /** The screenshot tool was put away without adding a picture. */
  const snipCancel = () => { snipFor.current = null; snipDrop(); };

  /**
   * The screenshot tool picked a part of the board: its picture is taken and shown first (see SnipPreview), so what goes on the
   * board is what was seen. Picking another part while one is shown takes that instead.
   */
  const snip = async (rect: Box) => {
    const run = ++snipRun.current;
    const forNode = !!(snipFor.current && gen(snipFor.current));
    setShot((was) => { if (was?.url) URL.revokeObjectURL(was.url); return { rect, forNode }; });
    try {
      const { pixelsPerUnit } = snipPixels(rect);
      if (pixelsPerUnit <= 0) throw new Error(tr("Couldn't take a picture of that part of the board."));
      const raw = await opts.current.capture(rect, pixelsPerUnit);
      if (!raw) throw new Error(tr("Couldn't take a picture of that part of the board."));
      const picture = await onWhite(raw, opts.current.paper);
      const url = URL.createObjectURL(picture);
      const im = await loadImage(url).catch(() => null);
      if (run !== snipRun.current) { URL.revokeObjectURL(url); return; }
      setShot({ rect, forNode, picture, url, width: im?.width, height: im?.height });
    } catch (e) {
      if (run !== snipRun.current) return;
      setShot(null);
      live.current.toast(e instanceof Error ? e.message : tr("Something went wrong"));
    }
  };

  /**
   * Adds the picture being looked at to the board: a picture of its own, ready to start a flow from (the + shows on it), or, when
   * a node's camera port asked for it, a picture joined to that node.
   */
  const snipAdd = async () => {
    const s = shotRef.current;
    if (!s?.picture || s.adding) return;
    const target = snipFor.current ? gen(snipFor.current) : undefined;
    const { rect } = s;
    const c = live.current;
    setShot({ ...s, adding: true });
    try {
      const url = await c.upload(s.picture, "screenshot.jpg");
      // Put away or retaken while it went up: the picture isn't wanted any more.
      if (shotRef.current?.picture !== s.picture) return;
      const z = Date.now();
      const meta = { shot: true };
      let pic: ImageElement, extra: BoardElement[] = [];
      if (target) {
        const height = target.width * 0.55, width = height * (rect.width / rect.height);
        const spot = spotBefore(target, { width, height }, live.current.elements);
        pic = makeElement("image", spot.x, spot.y, { width, height, fill: "transparent", stroke: "transparent", z, meta }) as ImageElement;
        extra = [flowLink(pic, target, undefined, z + 1)];
      } else {
        // beside what it shows, at the same size
        const spot = freeSpot({ x: rect.x + rect.width + 40 / scale.current, y: rect.y, width: rect.width, height: rect.height }, live.current.elements, 12 / scale.current);
        pic = makeElement("image", spot.x, spot.y, { width: rect.width, height: rect.height, fill: "transparent", stroke: "transparent", z, meta }) as ImageElement;
      }
      pic.src = url;
      snipFor.current = null;
      snipDrop();
      opts.current.donePicking();
      live.current.api.add([pic, ...extra]);
      live.current.reveal(target ? [target, pic] : [pic]);
      live.current.select([target ? target.id : pic.id]);
      live.current.toast(target ? tr("Screenshot joined to the node.") : tr("Screenshot added. Press + on it to make an AI image from it."));
    } catch (e) {
      if (shotRef.current?.picture === s.picture) setShot({ ...s, adding: false });
      c.toast(e instanceof Error ? e.message : tr("Something went wrong"));
    }
  };

  const show = (id: string, i: number) => { if (gen(id)) live.current.api.updateMany([{ id, patch: { shown: i } as Partial<BoardElement> }]); };

  /** Says which of the workflow's ports a joined item fills; a picture port's last picture then takes the next free one. */
  const setPort = (id: string, input: ComfyInput, port: string) => {
    const node = gen(id);
    if (!node?.workflow) return;
    const rows = comfyInputs(node, live.current.elements).rows;
    const patches = [{ id: input.via.id, patch: { meta: { ...input.via.meta, port } } as Partial<BoardElement> }];
    for (const r of rows) {
      if (r.via.id === input.via.id || r.port?.key !== port || r.port.kind !== "picture") continue;
      const { port: _, ...meta } = r.via.meta ?? {};
      patches.push({ id: r.via.id, patch: { meta } as Partial<BoardElement> });
    }
    live.current.api.updateMany(patches);
  };

  /** Asks to stop a node's workflow run; the run itself notices (see runWorkflow). */
  const stop = (id: string) => { if (runningRef.current[id]) stopping.current.add(id); };

  /**
   * Runs a node's ComfyUI workflow on Comfy Cloud: what is joined to the node fills the workflow's ports, the run is queued, and
   * the board asks after it every few seconds until it is done. Its pictures are then kept on the node like any other result.
   */
  const runWorkflow = async (id: string) => {
    const g = gen(id);
    if (!g?.workflow || runningRef.current[id]) return;
    const c = live.current;
    const api = `/api/boards/${c.boardId}/comfy/run`;
    setErrors((x) => { const { [id]: _, ...rest } = x; return rest; });
    setRunning((r) => ({ ...r, [id]: "render" }));
    stopping.current.delete(id);
    let marked = false;
    const busyNow = () => c.api.updateMany([{ id, patch: { busy: { by: c.user?.name ?? "", at: Date.now() } } as Partial<BoardElement> }]);
    const said = (data: { error?: string }) => new Error((data.error && tr(data.error)) ?? tr("Something went wrong"));
    try {
      const st = comfyRef.current ?? await comfyRefresh();
      if (!st?.signedIn) throw new Error(tr("Sign in with edit access to render."));
      if (!st.enabled) throw new Error(tr("ComfyUI workflows aren't set up yet. Connect your Comfy Cloud account first."));
      if ((g.pictures?.length ?? 0) >= GEN_MAX_PICTURES) {
        throw new Error(tr("This node is full ({n} pictures). Remove some, or press + to carry on in a new node.", { n: GEN_MAX_PICTURES }));
      }
      const inp = comfyInputs(g, c.elements);
      if (inp.unused) c.toast(tr("The workflow has no port left for some of what is joined to this node."));
      const form = new FormData();
      form.set("workflow", g.workflow.id);
      form.set("texts", JSON.stringify(inp.texts));
      if (g.workflow.keepSeed) form.set("keepSeed", "1");
      for (const [key, el] of inp.pictures) form.set(`picture:${key}`, await pictureBlob(el, RENDER_MAX_SIDE), "picture.jpg");
      busyNow();
      marked = true;
      const res = await fetch(`${api}${query}`, { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw said(data);
      let job = data.run as ComfyRun;
      setRuns((r) => ({ ...r, [id]: job }));
      const started = Date.now();
      let beat = started, misses = 0;
      for (let wait = 2000; !comfyDone(job.status); wait = Math.min(6000, wait * 1.25)) {
        await new Promise((ok) => setTimeout(ok, wait));
        // stopped from the panel, or the node was deleted: the run is called off
        const off = stopping.current.delete(id) || !gen(id);
        if (!off && Date.now() - started > 70 * 60_000) throw new Error(tr("The run is taking too long. Check it on Comfy Cloud."));
        const r = await fetch(`${api}/${job.job}${query}`, off ? { method: "DELETE" } : undefined).catch(() => null);
        if (off) { if (!gen(id)) return; throw new Error(tr("The run was stopped.")); }
        const d = r ? await r.json().catch(() => ({})) : {};
        if (!r?.ok) {
          // a hiccup on the way doesn't end the run
          if ((!r || r.status >= 500 || r.status === 429) && ++misses < 8) continue;
          throw said(d);
        }
        misses = 0;
        job = d.run as ComfyRun;
        setRuns((x) => ({ ...x, [id]: job }));
        // the node shows as working for everyone only while someone keeps saying so
        if (Date.now() - beat > 90_000) { beat = Date.now(); busyNow(); }
      }
      if (job.status !== "succeeded") throw new Error(tr(job.error ?? "Something went wrong"));
      const before = gen(id);
      if (!before) return;
      const room = GEN_MAX_PICTURES - (before.pictures?.length ?? 0);
      if (!job.pictures?.length) throw new Error(tr("The workflow ran but made no picture. It needs a Save Image node at its end."));
      const made: GenPicture[] = [];
      for (const [i, p] of job.pictures.slice(0, room).entries()) {
        const got = await fetch(`${api}/${job.job}/${p.id}${query}`);
        if (!got.ok) throw said(await got.json().catch(() => ({})));
        let blob = await got.blob();
        // very big results go up as JPEG, under the upload limit
        if (blob.size > 20 * 1024 * 1024) {
          const src = URL.createObjectURL(blob);
          try {
            const im = await loadImage(src), cv = canvas(im.width, im.height);
            cv.getContext("2d")!.drawImage(im, 0, 0);
            blob = await toBlob(cv, "image/jpeg");
          } finally { URL.revokeObjectURL(src); }
        }
        const url = await live.current.upload(blob, `comfy-${i + 1}.${blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg"}`);
        const im = await loadImage(url);
        made.push({ src: url, w: im.width, h: im.height });
      }
      const now = gen(id);
      if (!now) return;
      const pictures = [...(now.pictures ?? []), ...made];
      const shown = pictures.length - made.length;
      // the caption a picture gets when it is put on the board: the workflow's first text, as it went in
      const first = now.workflow?.ports.find((p) => p.kind === "text");
      const words = first ? inp.texts[first.key] ?? first.value ?? "" : "";
      live.current.api.updateMany([{ id, patch: { pictures, shown, height: genHeight(now.width, pictures, shown), busy: undefined, made: words.slice(0, 4000) } as Partial<BoardElement> }]);
      marked = false;
      live.current.toast(trn(made.length, "{n} picture made{spent}.", "{n} pictures made{spent}.", { spent: "" }));
      if (job.others) live.current.toast(tr("The workflow also made files that aren't pictures; those stay on Comfy Cloud."));
      comfyRefresh();
    } catch (e) {
      fail(id, e);
    } finally {
      if (marked && gen(id)) live.current.api.updateMany([{ id, patch: { busy: undefined } as Partial<BoardElement> }]);
      setRunning((r) => { const { [id]: _, ...rest } = r; return rest; });
      setRuns((r) => { const { [id]: _, ...rest } = r; return rest; });
    }
  };

  /** Runs a node: makes pictures from what goes into it, or variations or an upscale of the picture it shows. */
  const run = async (id: string, kind: RunKind = "render") => {
    const g = gen(id);
    if (!g || runningRef.current[id]) return;
    if (g.workflow) return kind === "render" ? runWorkflow(id) : undefined;
    const c = live.current;
    setErrors((x) => { const { [id]: _, ...rest } = x; return rest; });
    setRunning((r) => ({ ...r, [id]: kind }));
    let marked = false;
    try {
      const st = statusRef.current ?? await refresh();
      if (!st?.signedIn) throw new Error(tr("Sign in with edit access to render."));
      if (!st.enabled) throw new Error(tr("AI pictures aren't set up yet. Open the AI render plug-in to connect Magnific."));
      const magnific = st.provider === "magnific";
      const count = kind === "upscale" ? 1 : Math.min(4, Math.max(1, g.count ?? 4));
      if ((g.pictures?.length ?? 0) + count > GEN_MAX_PICTURES) {
        throw new Error(tr("This node is full ({n} pictures). Remove some, or press + to carry on in a new node.", { n: GEN_MAX_PICTURES }));
      }
      const form = new FormData();
      form.set("count", String(count));
      if (magnific && kind !== "upscale") {
        form.set("model", modelFor(kind, g.model).id);
        if (g.size) form.set("size", g.size);
      }
      let text: string;
      if (kind === "render") {
        const inp = genInputs(g, c.elements);
        text = genPrompt(g, inp.notes);
        const base = inp.base ? await pictureBlob(inp.base, RENDER_MAX_SIDE) : null;
        const takes = magnific ? modelFor("render", g.model).refs + (base ? 0 : 1) : MAX_REFS;
        // past what the model reads at a time, the references share one picture (a sheet)
        const read = (await Promise.all(inp.references.slice(0, REFS_MAX).map((e) => pictureBlob(e, 1024).catch(() => null)))).filter((b): b is Blob => !!b);
        const { files: refs, sheet } = await packReferences(read, takes, (b) => b);
        if (!base && !text && !refs.length) throw new Error(tr("Join a picture or a note to this node, or write what to make."));
        if (inp.references.length > REFS_MAX) c.toast(tr("Only the first {n} references go in.", { n: REFS_MAX }));
        if (sheet) form.set("sheet", "1");
        form.set("action", "render");
        if (base) form.set("image", base, "image.jpg");
        refs.forEach((r, i) => form.append("reference", r, `reference-${i + 1}.jpg`));
        if (g.style) form.set("style", g.style);
        form.set("fidelity", g.fidelity ?? "balanced");
        let aspect = g.aspect ?? "1:1";
        if (base) { const url = URL.createObjectURL(base); try { const im = await loadImage(url); aspect = nearestRatio(im.width, im.height); } finally { URL.revokeObjectURL(url); } }
        form.set("aspect", aspect);
      } else {
        const pic = shownPicture(g);
        if (!pic) throw new Error(tr("This node has no picture yet."));
        const stored = await fetch(pic.src).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
        if (!stored) throw new Error(tr("Couldn't read that picture."));
        // an upscale gets the stored picture itself when it can go as it is; anything else a copy small enough to send
        const asIs = kind === "upscale" && PICTURE_TYPES.split(",").includes(stored.type) && stored.size < 16 * 1024 * 1024;
        form.set("image", asIs ? stored : await shrink(stored, RENDER_MAX_SIDE), "picture.jpg");
        form.set("action", kind === "variation" ? "vary" : "upscale");
        text = g.made ?? genPrompt(g, []);
        if (g.style) form.set("style", g.style);
        form.set("fidelity", "exact");
        form.set("aspect", nearestRatio(pic.w, pic.h));
      }
      form.set("prompt", text);
      c.api.updateMany([{ id, patch: { busy: { by: c.user?.name ?? "", at: Date.now() } } as Partial<BoardElement> }]);
      marked = true;
      const res = await fetch(`/api/boards/${c.boardId}/render${query}`, { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data.error && tr(data.error)) ?? tr("Something went wrong"));
      const made: GenPicture[] = [];
      for (const [i, uri] of (data.images as string[]).entries()) {
        let blob = await (await fetch(uri)).blob();
        // very big results (an upscale as PNG) go up as JPEG, under the upload limit
        if (blob.size > 20 * 1024 * 1024) {
          const im = await loadImage(uri), cv = canvas(im.width, im.height);
          cv.getContext("2d")!.drawImage(im, 0, 0);
          blob = await toBlob(cv, "image/jpeg");
        }
        const url = await live.current.upload(blob, `ai-${kind}-${i + 1}.${blob.type === "image/png" ? "png" : "jpg"}`);
        const im = await loadImage(url);
        made.push({ src: url, w: im.width, h: im.height, ...(kind !== "render" && { kind }) });
      }
      const now = gen(id);
      if (!now) return; // deleted meanwhile
      const pictures = [...(now.pictures ?? []), ...made];
      const shown = pictures.length - made.length;
      live.current.api.updateMany([{ id, patch: { pictures, shown, height: genHeight(now.width, pictures, shown), busy: undefined, ...(kind === "render" && { made: text }) } as Partial<BoardElement> }]);
      marked = false;
      const cst = data.cost as { credits: number | null; cents: number | null } | undefined;
      const spent = cst ? costLabel({ credits: cst.credits ?? undefined, cents: cst.cents ?? undefined }) : "";
      live.current.toast(trn(made.length, "{n} picture made{spent}.", "{n} pictures made{spent}.", { spent: spent ? ` (${spent})` : "" }));
      refresh();
    } catch (e) {
      fail(id, e);
    } finally {
      if (marked && gen(id)) live.current.api.updateMany([{ id, patch: { busy: undefined } as Partial<BoardElement> }]);
      setRunning((r) => { const { [id]: _, ...rest } = r; return rest; });
    }
  };

  /** Puts the shown picture on the board as a picture of its own, right of the node, with the caption AI pictures get. */
  const toBoard = (id: string) => {
    const g = gen(id), pic = g && shownPicture(g);
    if (!g || !pic) return;
    const c = live.current;
    const height = genLayout(g).main.height || g.width, width = height * (pic.w / Math.max(1, pic.h));
    const fs = Math.max(8, Math.round(height / 40));
    const spot = freeSpot({ x: g.x + g.width + g.width * 0.3, y: g.y, width, height: height + fs * 4 }, c.elements, g.width * 0.04);
    const groupId = newId(), z = Date.now();
    const kind: "render" | "variation" | "upscale" = pic.kind ?? "render", prompt = g.made ?? "";
    const meta = { render: { kind, prompt, of: g.id, ...(g.style && { style: g.style }) } };
    const im = makeElement("image", spot.x, spot.y, { width, height, fill: "transparent", stroke: "transparent", z, groupId, meta }) as ImageElement;
    im.src = pic.src;
    const label = makeElement("text", spot.x, spot.y + height + fs * 0.6, { width, height: fs * 3, text: renderCaption(kind, prompt, g.style), fontSize: fs, z: z + 1, groupId, meta });
    c.api.add([im, label]);
    c.select([im.id, label.id]);
    c.focus([g, im, label]);
  };

  /** Takes the shown picture off the node (it stays in the board's history). */
  const removeShown = (id: string) => {
    const g = gen(id);
    if (!g?.pictures?.length) return;
    const at = Math.min(g.shown ?? 0, g.pictures.length - 1);
    const pictures = g.pictures.filter((_, i) => i !== at);
    const shown = Math.max(0, Math.min(at, pictures.length - 1));
    live.current.api.updateMany([{ id, patch: { pictures, shown, height: genHeight(g.width, pictures, shown) } as Partial<BoardElement> }]);
  };

  return { status, comfy, comfyRefresh, runs, stop, setPort, running, errors, start, nodeAt, join, startAt, addInput, setUse, show, run, toBoard, removeShown, snip, snipInto, snipCancel, snipAdd, shot };
}

export type GenFlowApi = ReturnType<typeof useGenFlow>;

// ── On the board ────────────────────────────────────────────────────────────

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

/** Where the + button's choices sit, in screen pixels above and below it. */
const BRANCH = [-46, 0, 46];

/**
 * The node controls laid over the board for the one selected item: a + button on its right edge that branches out to what can come
 * next (a new AI image node, alone or with a note or reference pictures), and on a node itself the ports on its left edge (prompt
 * note, picture to work from, references) and the buttons over its thumbnails and its Generate button.
 */
export function NodeFlowOverlay({ el, flow }: { el: BoardElement | null; flow: GenFlowApi }) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const id = el?.id;
  useEffect(() => setOpen(false), [id]);
  // Esc or a press anywhere else closes the fan.
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); setOpen(false); } };
    const away = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.("[data-node-flow]")) setOpen(false); };
    window.addEventListener("keydown", esc, true);
    document.addEventListener("pointerdown", away, true);
    return () => { window.removeEventListener("keydown", esc, true); document.removeEventListener("pointerdown", away, true); };
  }, [open]);
  // While a drag on the board moves or resizes the item, its controls step aside and come back where it lands.
  useEffect(() => {
    if (!id) return;
    let from: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { if (e.target instanceof HTMLCanvasElement) from = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => { if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 4) setHidden(true); };
    const up = () => { from = null; setHidden(false); };
    document.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      setHidden(false);
    };
  }, [id]);
  /**
   * A wire being pulled out of the + button, in window pixels: from the button to the pointer, or to the port of the node it
   * is over (`over`, with the box to light up around that node).
   */
  const [pull, setPull] = useState<{ x0: number; y0: number; x: number; y: number; over?: { x: number; y: number; width: number; height: number } } | null>(null);
  const pulling = useRef<{ sx: number; sy: number; ax: number; ay: number; s: number; moved: boolean; target?: string; at?: { x: number; y: number } } | null>(null);
  /** The click that ends a pull doesn't open the fan. */
  const pulled = useRef(false);
  useEffect(() => { pulling.current = null; setPull(null); }, [id]);
  if (!el || hidden || !canFeed(el)) return null;
  const pullStart = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const s = parseFloat(getComputedStyle(e.currentTarget).getPropertyValue("--cam-s")) || 1;
    pulling.current = { sx: e.clientX, sy: e.clientY, ax: r.left + r.width / 2, ay: r.top + r.height / 2, s, moved: false };
    pulled.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const pullMove = (e: React.PointerEvent) => {
    const p = pulling.current;
    if (!p) return;
    if (!p.moved && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 6) return;
    p.moved = true;
    setOpen(false);
    // The button's middle sits 32 pixels right of the item's edge; from there window pixels turn into board units.
    const ox = el.x + el.width, oy = el.y + el.height / 2;
    const at = { x: ox + (e.clientX - (p.ax - 32)) / p.s, y: oy + (e.clientY - p.ay) / p.s };
    const target = flow.nodeAt(el.id, at, 12 / p.s);
    p.target = target?.id; p.at = at;
    const win = (x: number, y: number) => ({ x: p.ax - 32 + (x - ox) * p.s, y: p.ay + (y - oy) * p.s });
    const port = target ? win(target.x, target.y + target.height / 2) : { x: e.clientX, y: e.clientY };
    setPull({ x0: p.ax, y0: p.ay, ...port, over: target && { ...win(target.x, target.y), width: target.width * p.s, height: target.height * p.s } });
  };
  const pullEnd = (e: React.PointerEvent, drop: boolean) => {
    const p = pulling.current;
    pulling.current = null;
    setPull(null);
    if (!p?.moved) return;
    pulled.current = true;
    if (!drop) return;
    if (p.target) flow.join(el.id, p.target);
    else if (p.at && Math.hypot(e.clientX - p.ax, e.clientY - p.ay) > 48) flow.startAt(el.id, p.at);
  };
  const node = isGen(el) ? el : null;
  const cy = el.y + el.height / 2;
  const L = node ? genLayout(node) : null;
  const cam = (px: number) => `calc(${px}px * var(--cam-s))`;
  const busy = !!node && (!!flow.running[node.id] || genBusy(node));
  const choices: { id: With; label: string; hint: string; icon: React.ReactNode }[] = [
    { id: "note", label: tr("With a prompt"), hint: tr("A new AI image from this, with a note to write what to make"), icon: <StickyNote size={15} /> },
    { id: "none", label: tr("AI image"), hint: tr("A new AI image made from this"), icon: <Sparkles size={15} /> },
    { id: "pictures", label: tr("With references"), hint: tr("A new AI image from this, with reference pictures for the look"), icon: <SwatchBook size={15} /> },
  ];
  const ports: { id: "note" | "image" | "reference"; label: string; icon: React.ReactNode }[] = [
    { id: "note", label: tr("Add a note for the prompt"), icon: <StickyNote size={16} /> },
    { id: "image", label: tr("Add the picture to work from"), icon: <ImageUp size={16} /> },
    { id: "reference", label: tr("Add reference pictures"), icon: <SwatchBook size={16} /> },
  ];
  return (
    <div data-node-flow onPointerDown={stop} onDoubleClick={stop} className="pointer-events-none absolute left-0 top-0 z-[6] h-0 w-0">
      {/* A node's ports: a small tool strip on its left edge, in the look of the board's toolbars */}
      {node && (
        <div className="pointer-events-auto absolute flex -translate-x-full -translate-y-1/2 flex-col gap-0.5 rounded-xl border border-slate-200 bg-white p-1 shadow-md" style={worldToScreenStyle(el.x, cy, -14, 0)}>
          {ports.filter((p) => !node.workflow || p.id !== "reference").map((p) => (
            <button key={p.id} title={p.label} aria-label={p.label} onClick={() => flow.addInput(node.id, p.id)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-brand-700 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">{p.icon}</button>
          ))}
          <button title={tr("Add a screenshot of the board")} aria-label={tr("Add a screenshot of the board")} data-testid="port-snip" onClick={() => flow.snipInto(node.id)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-brand-700 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"><Camera size={16} /></button>
        </div>
      )}
      {/* Over the node's own drawing: its thumbnails and its Generate button */}
      {node && L && !node.rotation && L.thumbs.map((t) => (
        <button key={t.i} aria-label={tr("Show picture {n}", { n: t.i + 1 })} title={tr("Show picture {n}", { n: t.i + 1 })} onClick={() => flow.show(node.id, t.i)}
          className="pointer-events-auto absolute cursor-pointer rounded-md hover:bg-white/15" style={{ ...worldToScreenStyle(el.x + t.x, el.y + t.y), width: cam(t.width), height: cam(t.height) }} />
      ))}
      {node && L && !node.rotation && (
        <button data-testid="gen-run" aria-label={tr("Generate")} title={busy ? tr("Working…") : tr("Generate")} disabled={busy} onClick={() => flow.run(node.id)}
          className="pointer-events-auto absolute cursor-pointer rounded-md hover:bg-white/20 disabled:cursor-default"
          style={{ ...worldToScreenStyle(el.x + L.button.x, el.y + L.button.y), width: cam(L.button.width), height: cam(L.button.height) }} />
      )}
      {/* The + button and the branch of choices it opens */}
      <button data-testid="node-plus" title={tr("Add an AI image after this, or drag onto one to join it")} aria-label={tr("Add an AI image after this")} aria-expanded={open}
        onClick={() => { if (pulled.current) { pulled.current = false; return; } setOpen(!open); }}
        onPointerDown={pullStart} onPointerMove={pullMove} onPointerUp={(e) => pullEnd(e, true)} onPointerCancel={(e) => pullEnd(e, false)}
        className="pointer-events-auto absolute flex h-8 w-8 touch-none items-center justify-center rounded-lg bg-brand-600 text-white shadow-md transition hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-100"
        style={worldToScreenStyle(el.x + el.width, cy, 16, -16)}>
        <Plus size={18} className={`transition-transform ${open ? "rotate-45" : ""}`} />
      </button>
      {pull && createPortal(<PulledWire {...pull} />, document.body)}
      {open && (
        <div className="absolute h-0 w-0" style={worldToScreenStyle(el.x + el.width, cy, 48, 0)}>
          <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden>
            {BRANCH.map((dy) => <path key={dy} d={dy ? `M0,0 H14 V${dy - Math.sign(dy) * 6} Q14,${dy} 20,${dy} H30` : "M0,0 H30"} fill="none" stroke={FLOW_LINE} strokeWidth={2} strokeLinecap="round" />)}
          </svg>
          {choices.map((c, i) => (
            <button key={c.id} data-testid={`node-add-${c.id}`} title={c.hint} onClick={() => { setOpen(false); flow.start(el.id, c.id); }}
              className="pointer-events-auto absolute flex h-9 -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white py-1 pl-1 pr-3 text-sm font-medium text-slate-800 shadow-md transition hover:border-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              style={{ left: 30, top: BRANCH[i] }}>
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-50 text-brand-700">{c.icon}</span>
              {c.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The wire being pulled out of a + button, over everything: dashed while it is in the air, solid with a lit node once it would plug in. */
function PulledWire({ x0, y0, x, y, over }: { x0: number; y0: number; x: number; y: number; over?: Box }) {
  const k = Math.max(40, Math.abs(x - x0) * 0.5);
  return (
    <svg data-testid="pulled-wire" className="pointer-events-none fixed inset-0 z-[70] h-full w-full" aria-hidden>
      {over && <rect x={over.x - 4} y={over.y - 4} width={over.width + 8} height={over.height + 8} rx={14} fill="rgba(20,163,139,0.08)" stroke={FLOW_LINE} strokeWidth={2.5} />}
      <path d={`M${x0},${y0} C${x0 + k},${y0} ${x - k},${y} ${x},${y}`} fill="none" stroke={FLOW_LINE} strokeOpacity={0.2} strokeWidth={8} strokeLinecap="round" />
      <path d={`M${x0},${y0} C${x0 + k},${y0} ${x - k},${y} ${x},${y}`} fill="none" stroke={FLOW_LINE} strokeWidth={2.5} strokeLinecap="round" strokeDasharray={over ? undefined : "7 6"} />
      <circle cx={x} cy={y} r={over ? 7 : 5} fill="#ffffff" stroke={FLOW_LINE} strokeWidth={2.5} />
      {over && <circle cx={x} cy={y} r={3} fill={FLOW_LINE} />}
    </svg>
  );
}

// ── The node's panel ────────────────────────────────────────────────────────

const SEG = "px-2 py-1";
const segOn = (on: boolean) => `${SEG} ${on ? "bg-rose-700 text-white" : "hover:bg-slate-50"}`;

/** One thing that goes into a node: its picture or words, and for a picture whether it is the one to work from or a reference. */
function InputRow({ input, onUse }: { input: GenInput; onUse: (use: "image" | "reference") => void }) {
  const src = pictureOf(input.el);
  const kind = feedKind(input.el);
  return (
    <li className="flex items-center gap-2 rounded-md border border-slate-200 p-1.5 text-xs">
      {src ? <img src={src} alt="" className="h-9 w-9 shrink-0 rounded object-cover" />
        : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-slate-100 text-slate-500">{kind === "video" ? <Film size={16} /> : <StickyNote size={16} className="text-amber-500" />}</span>}
      {input.use === "words"
        ? <span className="line-clamp-2 min-w-0 flex-1 text-slate-600">{input.el.type === "embed" ? (input.el as { title?: string }).title : wordsOf(input.el)}</span>
        : (
          <>
            <span className="min-w-0 flex-1 truncate text-slate-600">{kind === "video" ? tr("A frame of the video") : input.el.type === "gen" ? tr("Result of another node") : tr("Picture")}</span>
            <span className="flex shrink-0 overflow-hidden rounded-md border border-slate-200">
              <button className={segOn(input.use === "image")} title={tr("The picture to work from: the new pictures keep its building and view")} onClick={() => onUse("image")}>{tr("Image")}</button>
              <button className={segOn(input.use === "reference")} title={tr("A reference: the new pictures take its materials, light and mood")} onClick={() => onUse("reference")}>{tr("Reference")}</button>
            </span>
          </>
        )}
    </li>
  );
}

/**
 * The panel of the selected AI image node: what goes into it, its own words for the prompt, the look, model, shape and number of
 * pictures, the Generate button, and what can be done with the picture it shows.
 */
export function GenPanel({ node, ctx, flow, query, onOpenRender, onClose }: {
  node: GenElement; ctx: PluginContext; flow: GenFlowApi;
  /** The board's share link, as it goes on requests. */
  query: string;
  /** Opens the AI render plug-in, where an account is connected. */
  onOpenRender?: () => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState(node.text ?? "");
  const lastId = useRef(node.id);
  if (lastId.current !== node.id) { lastId.current = node.id; setDraft(node.text ?? ""); }
  const set = (patch: Partial<GenElement>) => ctx.api.updateMany([{ id: node.id, patch: patch as Partial<BoardElement> }]);
  const { status } = flow;
  const inp = genInputs(node, ctx.elements);
  const magnific = status?.provider === "magnific";
  const count = Math.min(4, Math.max(1, node.count ?? 4));
  const running = flow.running[node.id];
  const busy = !!running || genBusy(node);
  const pic = shownPicture(node);
  const can = !!status?.enabled && status.signedIn && !busy;
  const model = modelFor("render", node.model);
  const takes = magnific ? model.refs + (inp.base ? 0 : 1) : MAX_REFS;
  const price = (kind: RunKind, n: number) => (status?.provider ? costLabel(costOf(status.provider, kind, kind === "render" && inp.references.length > 0, node.model, node.size), n) : "");
  const error = flow.errors[node.id];
  if (node.workflow) {
    return (
      <PluginPanel icon={Sparkles} title={node.workflow.name} onClose={onClose}>
        <MadeWith node={node} ctx={ctx} flow={flow} query={query} />
        <WorkflowBody node={node} ctx={ctx} flow={flow} />
      </PluginPanel>
    );
  }
  return (
    <PluginPanel icon={Sparkles} title={tr("AI image")} onClose={onClose}>
      <MadeWith node={node} ctx={ctx} flow={flow} query={query} />
      {status && !status.signedIn && <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{tr("Sign in with edit access to render.")}</p>}
      {status?.signedIn && !status.enabled && (
        <div className="space-y-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
          <p>{tr("AI pictures aren't set up yet. Open the AI render plug-in to connect Magnific.")}</p>
          {onOpenRender && <button className="btn-outline w-full bg-white" onClick={onOpenRender}>{tr("Open AI render")}</button>}
        </div>
      )}

      <Section title={tr("Goes in")}
        hint={!inp.inputs.length ? tr("Nothing is joined to this node yet. Add a note, a picture or references here, or draw a connector from anything on the board to the node.")
          : inp.base ? tr("The new pictures keep the building and view of the picture marked Image; references give materials, light and mood; notes are the brief.")
            : tr("No picture to work from, so the pictures are made from the words and the references.")}>
        {inp.inputs.length > 0 && (
          <ul className="space-y-1" data-testid="gen-inputs">
            {inp.inputs.map((i) => <InputRow key={i.via.id} input={i} onUse={(use) => flow.setUse(node.id, i, use)} />)}
          </ul>
        )}
        {inp.references.length > takes && (
          <p className="text-[11px] text-slate-500">
            {trn(takes, "{model} reads {n} reference picture at a time, so the references go in together as one sheet.", "{model} reads {n} reference pictures at a time, so the last ones go in together as one sheet.", { model: magnific ? model.name : tr("This model") })}
            {inp.references.length > REFS_MAX ? " " + tr("Only the first {n} references go in.", { n: REFS_MAX }) : ""}
          </p>
        )}
        <div className="grid grid-cols-2 gap-1">
          <button className="btn-outline px-1 text-xs" onClick={() => flow.addInput(node.id, "note")}><StickyNote size={13} /> {tr("Note")}</button>
          <button className="btn-outline px-1 text-xs" onClick={() => flow.addInput(node.id, "image")}><ImageUp size={13} /> {tr("Image")}</button>
          <button className="btn-outline px-1 text-xs" onClick={() => flow.addInput(node.id, "reference")}><SwatchBook size={13} /> {tr("References")}</button>
          <button className="btn-outline px-1 text-xs" onClick={() => flow.snipInto(node.id)}><Camera size={13} /> {tr("Screenshot")}</button>
        </div>
      </Section>

      <Section title={tr("What to make")}>
        <textarea className="input min-h-16 py-1.5" placeholder={tr("Materials, setting, season, people… e.g. timber facade, birch trees, autumn")} aria-label={tr("Prompt")}
          value={draft} maxLength={2000} onChange={(e) => { setDraft(e.target.value); set({ text: e.target.value }); }} />
        <label className="flex items-center gap-2 text-xs text-slate-500">
          <span className="shrink-0">{tr("Look")}</span>
          <select className="input min-w-0 flex-1 py-1 text-xs" aria-label={tr("Look")} value={node.style ?? ""} onChange={(e) => set({ style: e.target.value || undefined })}>
            <option value="">{tr("None (follow the prompt)")}</option>
            {RENDER_STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        {magnific && <ModelPicker use="render" value={model.id} onChange={(id) => set({ model: id })} size={node.size} onSize={(size) => set({ size })} />}
        {inp.base ? (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>{tr("Follow the image")}</span>
            <div className="flex overflow-hidden rounded-md border border-slate-200">
              {FIDELITY.map((f) => (
                <button key={f.id} title={f.prompt} onClick={() => set({ fidelity: f.id as Fidelity })} className={segOn((node.fidelity ?? "balanced") === f.id)}>{f.name}</button>
              ))}
            </div>
          </div>
        ) : (
          <label className="flex items-center gap-2 text-xs text-slate-500">
            <span className="shrink-0">{tr("Format")}</span>
            <select className="input min-w-0 flex-1 py-1 text-xs" aria-label={tr("Format")} value={node.aspect ?? "1:1"} onChange={(e) => set({ aspect: e.target.value })}>
              {GEN_ASPECTS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
        )}
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span>{tr("Pictures")}</span>
          <div className="flex overflow-hidden rounded-md border border-slate-200">
            {[1, 2, 3, 4].map((n) => <button key={n} onClick={() => set({ count: n })} className={`px-2.5 py-1 ${count === n ? "bg-rose-700 text-white" : "hover:bg-slate-50"}`}>{n}</button>)}
          </div>
        </div>
        <button className="btn-primary w-full" data-testid="gen-generate" disabled={!can} onClick={() => flow.run(node.id)}>
          <Sparkles size={15} /> {running === "render" || (busy && !running) ? tr("Generating… (up to a minute)") : trn(count, "Generate {n} picture", "Generate {n} pictures")}
          {!busy && price("render", count) && <span className="text-xs opacity-75">{price("render", count)}</span>}
        </button>
      </Section>

      {pic && (
        <Section title={tr("The picture shown")} divided unfolded hint={tr("Press a thumbnail on the node to show another one. The + on the node's right edge carries the shown picture on into a new node.")}>
          <div className="grid grid-cols-2 gap-1">
            <button className="btn-outline px-1 text-xs" disabled={!can} onClick={() => flow.run(node.id, "variation")} title={price("variation", count)}>
              <Copy size={13} /> {running === "variation" ? tr("Making variations…") : tr("Variations")}
            </button>
            {magnific && (
              <button className="btn-outline px-1 text-xs" disabled={!can} onClick={() => flow.run(node.id, "upscale")}>
                <Maximize2 size={13} /> {running === "upscale" ? tr("Upscaling…") : tr("Upscale 2×")}
              </button>
            )}
            <button className="btn-outline px-1 text-xs" onClick={() => flow.toBoard(node.id)} title={tr("Adds the shown picture to the board as a picture of its own")}>
              <SquareArrowOutUpRight size={13} /> {tr("Put on the board")}
            </button>
            <button className="btn-outline px-1 text-xs" disabled={busy} onClick={() => flow.removeShown(node.id)}><Trash2 size={13} /> {tr("Remove")}</button>
          </div>
        </Section>
      )}

      {error && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700" role="alert">{error}</p>}
      <p className="text-[11px] text-slate-400">
        {tr("What goes into the node is sent to the render service, at most {px} px, like the AI render plug-in.", { px: RENDER_MAX_SIDE })}
        {status?.enabled && status.signedIn && status.left != null ? " " + tr("{left} of {perDay} pictures left today on the studio's account.", { left: status.left, perDay: status.perDay }) : ""}
      </p>
    </PluginPanel>
  );
}

/**
 * The picture the screenshot tool just took, shown before anything is added to the board: Add puts it on the board (Enter), Cancel
 * (or Escape, which puts the tool away) drops it, and dragging on the board again takes another instead.
 */
export function SnipPreview({ shot, high, onAdd, onCancel }: {
  shot: SnipShot;
  /** Sits at the top of the board instead of the bottom, when the part taken is in the lower half of the view. */
  high?: boolean;
  onAdd: () => void; onCancel: () => void;
}) {
  const add = useRef(onAdd);
  add.current = onAdd;
  const ready = !!shot.url && !shot.adding;
  useEffect(() => {
    if (!ready) return;
    const key = (e: KeyboardEvent) => {
      const a = document.activeElement as HTMLElement | null;
      if (e.key !== "Enter" || e.repeat || a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || a?.isContentEditable) return;
      e.preventDefault();
      add.current();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [ready]);
  return (
    <div data-testid="snip-preview" role="dialog" aria-label={tr("Screenshot preview")}
      className={`absolute left-1/2 z-40 flex w-max min-w-[min(20rem,calc(100vw-24px))] max-w-[min(26rem,calc(100vw-24px))] -translate-x-1/2 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-xl ${high ? "top-20" : "bottom-36 sm:bottom-20"}`}>
      <div className="flex min-h-24 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
        {shot.url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={shot.url} alt={tr("Screenshot preview")} data-testid="snip-preview-picture" className="max-h-[min(30vh,16rem)] max-w-full object-contain" draggable={false} />
          : <span className="px-6 py-8 text-sm text-slate-500">{tr("Taking the picture…")}</span>}
      </div>
      <div className="flex items-center gap-2 pl-1">
        <span className="min-w-0 flex-1 text-xs leading-tight text-slate-500">
          {shot.width && shot.height ? <span className="block font-medium text-slate-700">{shot.width} × {shot.height} px</span> : null}
          {tr("Drag on the board to take another")}
        </span>
        <button className="btn-ghost px-2.5 py-1.5" data-testid="snip-cancel" onClick={onCancel}>{tr("Cancel")}</button>
        <button className="btn-primary px-2.5 py-1.5" data-testid="snip-add" disabled={!ready} onClick={onAdd}>
          {shot.adding ? tr("Adding…") : shot.forNode ? tr("Add to node") : tr("Add to board")}
        </button>
      </div>
    </div>
  );
}
