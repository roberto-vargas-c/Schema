// AI image nodes: a node-based way to make pictures on the board. Pictures, videos and notes are joined by connectors to an AI
// image node; running the node sends them to the render service and keeps the pictures it makes on the node. A node can feed
// the next one, so a board reads as a flow from references and words to results. Kept free of React so it can be tested.
import { makeElement, type BoardElement, type ConnectorElement, type EmbedElement, type GenElement, type GenPicture, type ImageElement } from "./types";

/** The width a node's layout is designed at; everything on it scales with its real width. */
export const GEN_WIDTH = 360;
/** The most pictures a node keeps. */
export const GEN_MAX_PICTURES = 16;
/** Thumbnails in a row under the big picture. */
const PER_ROW = 4;
/** A run counts as still going for this long; after that the node stops showing it (the tab that started it was closed). */
export const GEN_BUSY_MS = 4 * 60_000;
/** The color of the lines between the nodes of a flow. */
export const FLOW_LINE = "#14a38b";

/** Shapes to pick from for a node with no picture to work from. */
export const GEN_ASPECTS = ["1:1", "4:3", "3:2", "16:9", "3:4", "2:3", "9:16"];

type Box = { x: number; y: number; width: number; height: number };

export const isGen = (e: BoardElement | undefined | null): e is GenElement => !!e && e.type === "gen";
export const genBusy = (g: GenElement, now = Date.now()) => !!g.busy && now - g.busy.at < GEN_BUSY_MS;
/** The picture a node shows big; undefined when it has made none. */
export const shownPicture = (g: GenElement): GenPicture | undefined => g.pictures?.[Math.min(Math.max(0, g.shown ?? 0), (g.pictures?.length ?? 1) - 1)];

/**
 * Where a node's parts sit, in its own coordinates: the big picture, the thumbnails under it (only with more than one picture),
 * and the foot with the picture count and the Generate button.
 */
export function genLayout(g: { width: number; height: number; pictures?: GenPicture[] }) {
  const u = g.width / GEN_WIDTH;
  const n = g.pictures?.length ?? 0;
  const pad = 12 * u, gap = 8 * u, foot = 48 * u;
  const side = (g.width - pad * 2 - gap * (PER_ROW - 1)) / PER_ROW;
  const rows = n > 1 ? Math.ceil(n / PER_ROW) : 0;
  const strip = rows ? rows * side + (rows - 1) * gap + pad : 0;
  const main = { x: 0, y: 0, width: g.width, height: Math.max(0, g.height - strip - foot) };
  const thumbs: (Box & { i: number })[] = [];
  for (let i = 0; i < (rows ? n : 0); i++) {
    thumbs.push({ i, x: pad + (i % PER_ROW) * (side + gap), y: main.height + pad + Math.floor(i / PER_ROW) * (side + gap), width: side, height: side });
  }
  const bw = 112 * u, bh = 30 * u;
  const button = { x: g.width - pad - bw, y: g.height - foot + (foot - bh) / 2, width: bw, height: bh };
  return { u, pad, radius: 14 * u, main, thumbs, footY: g.height - foot, foot, button };
}

/** The height a node of this width takes so its big picture shows whole (4:3 while it has none). */
export function genHeight(width: number, pictures: GenPicture[], shown = 0): number {
  const p = pictures[Math.min(Math.max(0, shown), pictures.length - 1)];
  const ratio = p && p.w > 0 && p.h > 0 ? Math.min(3, Math.max(1 / 3, p.w / p.h)) : 4 / 3;
  const L = genLayout({ width, height: 0, pictures });
  const strip = L.thumbs.length ? L.thumbs[L.thumbs.length - 1].y + L.thumbs[0].height - L.thumbs[0].y + L.pad : 0;
  return Math.round(width / ratio + strip + L.foot);
}

/** The words on a note, text box or shape, as plain text. */
export const wordsOf = (e: BoardElement) => (e.text ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** What an item brings to a node: a picture (its own, a node's shown result, a link's preview), a video's frame, or words. */
export function feedKind(e: BoardElement | undefined): "picture" | "video" | "words" | null {
  if (!e) return null;
  if (e.type === "image") return (e as ImageElement).animated || !(e as ImageElement).src ? null : "picture";
  if (e.type === "gen") return shownPicture(e as GenElement) ? "picture" : null;
  if (e.type === "video") return "video";
  if (e.type === "embed") return (e as EmbedElement).image ? "picture" : wordsOf({ ...e, text: (e as EmbedElement).title } as BoardElement) ? "words" : null;
  if (e.type === "connector" || e.type === "frame" || e.type === "pen") return null;
  return wordsOf(e) ? "words" : null;
}

/** Items a flow can start from (the + button shows on them): anything that brings a picture, a frame or words, and nodes themselves. */
export const canFeed = (e: BoardElement | undefined) => !!e && (e.type === "gen" || feedKind(e) !== null
  || e.type === "sticky" || e.type === "text"); // an empty note can be joined first and written on after

/** The address of the picture an item brings; null for a video (a frame is taken from it) and for words. */
export function pictureOf(e: BoardElement): string | null {
  if (e.type === "image") return (e as ImageElement).src || null;
  if (e.type === "gen") return shownPicture(e as GenElement)?.src ?? null;
  if (e.type === "embed") return (e as EmbedElement).image ?? null;
  return null;
}

export type GenInput = { el: BoardElement; via: ConnectorElement; use: "image" | "reference" | "words" };

/**
 * What a node works from: every item joined to it by a connector that points at it (or, with no arrow heads, starts at the item).
 * Words go to the prompt. One picture is the picture to work from (image to image): the first whose connector says so, else the
 * first whose connector doesn't say it is a reference. The other pictures are references for the look.
 */
export function genInputs(g: GenElement, elements: BoardElement[]) {
  const byId = new Map(elements.map((e) => [e.id, e]));
  return inputsFrom(g, elements.filter((e): e is ConnectorElement => e.type === "connector"), byId);
}

/** The item a connector brings from and the item it goes into: along its arrow (or, with no arrow heads, from its start). */
const wireEnds = (k: ConnectorElement) => (k.arrowStart && !k.arrowEnd ? [k.to?.id, k.from?.id] : [k.from?.id, k.to?.id]);

function inputsFrom(g: GenElement, connectors: ConnectorElement[], byId: Map<string, BoardElement>) {
  const found: { el: BoardElement; via: ConnectorElement; kind: "picture" | "video" | "words" }[] = [];
  const seen = new Set<string>();
  const links = connectors.slice().sort((a, b) => a.z - b.z);
  for (const k of links) {
    const [src, dst] = wireEnds(k);
    if (!src || dst !== g.id || src === g.id || seen.has(src)) continue;
    const el = byId.get(src), kind = feedKind(el);
    if (!el || !kind) continue;
    seen.add(src);
    found.push({ el, via: k, kind });
  }
  const pics = found.filter((f) => f.kind !== "words");
  const base = pics.find((f) => f.via.meta?.feeds === "image") ?? pics.find((f) => f.via.meta?.feeds !== "reference");
  const inputs: GenInput[] = found.map((f) => ({ el: f.el, via: f.via, use: f.kind === "words" ? "words" : f === base ? "image" : "reference" }));
  return {
    inputs,
    base: base?.el,
    references: inputs.filter((i) => i.use === "reference").map((i) => i.el),
    notes: inputs.filter((i) => i.use === "words").map((i) => (i.el.type === "embed" ? (i.el as EmbedElement).title ?? "" : wordsOf(i.el))).filter(Boolean),
  };
}

/** What a line into a node brings: the picture to work from, a reference, words, or nothing yet (an empty note, say). */
export type WireFeed = "image" | "reference" | "words" | "empty";
/**
 * A wire: the node it goes into, what it brings, and its place among the node's wires (`of` of them) counted from the top
 * (`row`) and from the left (`col`) by where they come from, so they plug in side by side and don't cross on the way.
 */
export type FlowWire = { node: GenElement; feed: WireFeed; row: number; col: number; of: number };

/**
 * The lines that go into AI image nodes, by connector id: each joins an item to a node, pointing at the node. They are drawn
 * as wires (see FlowWire) showing what they bring. Empty on a board with no node.
 */
export function flowWires(elements: BoardElement[]): Map<string, FlowWire> {
  const wires = new Map<string, FlowWire>();
  if (!elements.some((e) => e.type === "gen")) return wires;
  const byId = new Map(elements.map((e) => [e.id, e]));
  const into = new Map<string, ConnectorElement[]>();
  for (const e of elements) {
    if (e.type !== "connector") continue;
    const k = e as ConnectorElement;
    const [src, dst] = wireEnds(k);
    const node = dst ? byId.get(dst) : undefined;
    if (!isGen(node) || !src || src === dst || !byId.has(src)) continue;
    wires.set(k.id, { node, feed: "empty", row: 0, col: 0, of: 1 });
    into.set(node.id, [...(into.get(node.id) ?? []), k]);
  }
  for (const [id, links] of into) {
    // a ComfyUI workflow has no references: every picture goes into one of its ports
    const comfy = !!(byId.get(id) as GenElement).workflow;
    for (const i of inputsFrom(byId.get(id) as GenElement, links, byId).inputs) wires.get(i.via.id)!.feed = comfy && i.use === "reference" ? "image" : i.use;
    const source = (k: ConnectorElement) => byId.get(wireEnds(k)[0]!)!;
    const ranked = (at: (e: BoardElement) => number) => links.slice().sort((a, b) => at(source(a)) - at(source(b)) || a.z - b.z);
    ranked((e) => e.y + e.height / 2).forEach((k, i) => Object.assign(wires.get(k.id)!, { row: i, of: links.length }));
    ranked((e) => e.x + e.width / 2).forEach((k, i) => { wires.get(k.id)!.col = i; });
  }
  return wires;
}

/**
 * A wire's curve with its end moved to its own place on the node's side: wires into one node plug in side by side, spread
 * around the middle of the side they arrive at. `points` are the eight numbers of the curve as routed to that middle.
 */
export function pluggedIn(points: number[], wire: FlowWire): number[] {
  if (wire.of < 2 || points.length < 8) return points;
  const across = Math.abs(points[4] - points[6]) >= Math.abs(points[5] - points[7]); // arrives from the left or the right
  const side = across ? wire.node.height : wire.node.width;
  const step = Math.min((26 * wire.node.width) / GEN_WIDTH, (side * 0.6) / (wire.of - 1));
  const d = ((across ? wire.row : wire.col) - (wire.of - 1) / 2) * step;
  const p = points.slice();
  if (across) { p[5] += d; p[7] += d; } else { p[4] += d; p[6] += d; }
  return p;
}

/** Whether a connector between these two items is a wire into an AI image node (it is then always drawn as a smooth curve). */
export function isFlowWire(c: ConnectorElement, from: BoardElement | undefined, to: BoardElement | undefined): boolean {
  if (!from || !to || from.id === to.id) return false;
  return (c.arrowStart && !c.arrowEnd ? from : to).type === "gen";
}

/** The whole prompt of a node: the notes joined to it, then its own words. */
export const genPrompt = (g: GenElement, notes: string[]) => [...notes, (g.text ?? "").trim()].filter(Boolean).join(". ").slice(0, 4000);

const hits = (a: Box, b: Box) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

/** `box` moved down until it sits on empty space (frames and connectors don't count), keeping `margin` clear around it. */
export function freeSpot(box: Box, elements: BoardElement[], margin: number): Box {
  const obstacles = elements.filter((e) => e.type !== "frame" && e.type !== "connector");
  const at = { ...box };
  for (let i = 0; i < 300; i++) {
    const padded = { x: at.x - margin, y: at.y - margin, width: at.width + margin * 2, height: at.height + margin * 2 };
    const hit = obstacles.find((e) => hits(e, padded));
    if (!hit) break;
    at.y = hit.y + hit.height + margin + 0.5;
  }
  return at;
}

/** A line of a flow: a curved wire in the brand color, from the right side of what goes in to the left side of the node it goes into. */
export function flowLink(from: BoardElement, to: BoardElement, feeds?: "image" | "reference", z = Date.now()): ConnectorElement {
  return Object.assign(makeElement("connector", 0, 0, { z }) as ConnectorElement, {
    width: 0, height: 0, stroke: FLOW_LINE, weight: 2, arrowEnd: true, arrowStart: false, style: "curved" as const,
    from: { id: from.id, side: "r" as const, x: from.x + from.width, y: from.y + from.height / 2 },
    to: { id: to.id, side: "l" as const, x: to.x, y: to.y + to.height / 2 },
    ...(feeds && { meta: { feeds } }),
  });
}

/**
 * A new node to the right of `source`, on empty space, and the line joining them. Its size follows the source's, kept between
 * `min` and `max` board units wide (what reads well at the current zoom).
 */
export function nodeAfter(source: BoardElement, elements: BoardElement[], min: number, max: number, feeds?: "image" | "reference") {
  const like = source.type === "gen" ? source.width : Math.max(source.width, source.height);
  const width = Math.round(Math.min(max, Math.max(min, like)));
  const height = genHeight(width, []);
  const gap = width * 0.55;
  const spot = freeSpot({ x: source.x + source.width + gap, y: source.y + source.height / 2 - height / 2, width, height }, elements, width * 0.06);
  const z = Date.now();
  const node = makeElement("gen", spot.x, spot.y, { width, height, z }) as GenElement;
  return { node, link: flowLink(source, node, feeds, z + 1) };
}

/** Where a new item that goes into `node` lands: to its left, on empty space. */
export function spotBefore(node: BoardElement, size: { width: number; height: number }, elements: BoardElement[]): Box {
  const gap = node.width * 0.45;
  return freeSpot({ x: node.x - gap - size.width, y: node.y + node.height / 2 - size.height / 2, ...size }, elements, node.width * 0.05);
}
