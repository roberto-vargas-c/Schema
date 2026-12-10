import * as Y from "yjs";
import { makeElement, type BoardElement, type ConnectorElement, type ElementType, type ImageElement, type PluginMeta, type TopicElement } from "@/lib/board/types";
import { groupRemapper } from "./arrange";
import { bounds, contains, type Rect } from "./geometry";

// Copying board items. The items travel on the system clipboard, so they paste on any board, in any tab or window:
// as our own clipboard type (read back by the same browser) and inside the HTML copy (which every browser keeps).

/** Clipboard type for a copy of board items. */
export const SCHEMA_CLIP = "application/x-schema-elements";
const HTML_MARK = /<!--schema-elements:([A-Za-z0-9+/=]+)-->/;

/** A document's body (Yjs XML), as plain data: text with its formatting, or an element with attributes and children. */
export type DocNode = { t: unknown[] } | { n: string; a?: Record<string, string>; c: DocNode[] };

/** What a copy holds: the board it came from, its items, and the content of any documents among them. */
export type Clip = { v: 1; board: string; elements: BoardElement[]; docs: Record<string, DocNode[]> };

const TYPES = new Set<ElementType>([
  "sticky", "rect", "ellipse", "diamond", "text", "connector", "pen", "image", "frame", "dimension", "area", "wall", "cloud", "symbol",
  "card", "table", "topic", "shape", "embed", "video", "model", "sticker", "doc", "folder", "calendar", "gen",
]);

/**
 * What a copy of `selection` takes: the selected items, everything inside a selected frame, and connectors between any two of those
 * (so a copied diagram keeps its arrows).
 */
export function itemsToCopy(selection: string[], elements: BoardElement[]): BoardElement[] {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const out = new Map<string, BoardElement>();
  for (const id of selection) { const e = byId.get(id); if (e) out.set(id, e); }
  const frames = [...out.values()].filter((e) => e.type === "frame").map(bounds);
  if (frames.length) {
    for (const e of elements) {
      if (out.has(e.id) || e.type === "connector" || e.type === "frame") continue;
      const b = bounds(e);
      if (frames.some((f) => contains(f, b))) out.set(e.id, e);
    }
  }
  for (const e of elements) {
    if (e.type !== "connector" || out.has(e.id)) continue;
    const c = e as ConnectorElement;
    if (c.from.id && c.to.id && out.has(c.from.id) && out.has(c.to.id)) out.set(e.id, e);
  }
  // Keep the board's stacking order, so pasted items overlap the same way.
  return [...out.values()].sort((a, b) => a.z - b.z);
}

/**
 * What an Alt-drag (Option-drag on a Mac) copies: the dragged items (`ids`), everything inside a dragged frame, and connectors
 * between any two of those. A selected connector goes along only when it joins copied items (on its own it isn't dragged), and
 * locked items, which don't move, stay behind. Connectors from a copied item to one left behind aren't copied: they stay on the original.
 */
export function itemsToDragCopy(ids: string[], elements: BoardElement[]): BoardElement[] {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const picked = ids.filter((id) => { const e = byId.get(id); return !!e && e.type !== "connector" && !e.locked; });
  return picked.length ? itemsToCopy(picked, elements) : [];
}

/** Bounding box of items, connectors and strokes included. */
export function itemsBox(items: BoardElement[]): Rect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of items) {
    if (e.type === "connector") {
      const c = e as ConnectorElement;
      for (const p of [c.from, c.to]) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
      continue;
    }
    x0 = Math.min(x0, e.x, e.x + e.width); y0 = Math.min(y0, e.y, e.y + e.height);
    x1 = Math.max(x1, e.x, e.x + e.width); y1 = Math.max(y1, e.y, e.y + e.height);
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
}

/**
 * Fresh copies of `src`, moved by (dx, dy): new ids, connectors between copied items attached to the copies (an end whose item
 * wasn't copied stays where it was, unattached), mind map branches pointing at the copied root, plug-in links (a tag and what it
 * names, a stamp and its sheet, a map and its caption) pointing at the copies, copied groups as new groups, and the copies stacked
 * in the same order on top of everything.
 */
export function copyItems(src: BoardElement[], dx: number, dy: number): BoardElement[] {
  const idMap = new Map<string, string>();
  for (const e of src) idMap.set(e.id, makeElement(e.type, 0, 0).id);
  const newGroupId = groupRemapper();
  const top = Date.now();
  const ordered = [...src].sort((a, b) => a.z - b.z);
  const zOf = new Map(ordered.map((e, i) => [e.id, top + i]));
  const re = (id: string | undefined) => (id ? idMap.get(id) : undefined);
  return src.map((e) => {
    const c = {
      ...e, id: idMap.get(e.id)!, groupId: newGroupId(e.groupId), x: e.x + dx, y: e.y + dy,
      z: e.type === "frame" ? e.z : zOf.get(e.id)!,
    } as BoardElement;
    delete c.privateOwner;
    if (c.type === "connector") {
      const k = c as ConnectorElement;
      // An end that stays attached keeps its connection point (side), so the copy is routed like the original.
      const end = (p: ConnectorElement["from"]) => {
        const id = re(p.id);
        return id && p.side ? { id, side: p.side, x: p.x + dx, y: p.y + dy } : { id, x: p.x + dx, y: p.y + dy };
      };
      Object.assign(k, { from: end(k.from), to: end(k.to) });
    }
    if (c.type === "topic") {
      const t = c as TopicElement;
      // A branch copied without its root becomes the root of its own map.
      t.root = re(t.root) ?? (t.level === 0 ? t.id : t.root);
    }
    if (c.meta) c.meta = remapMeta(c.meta, re);
    const img = c as ImageElement;
    if (c.type === "image" && img.siteMap?.captionId) img.siteMap = { ...img.siteMap, captionId: re(img.siteMap.captionId) };
    return c;
  });
}

function remapMeta(m: PluginMeta, re: (id: string | undefined) => string | undefined): PluginMeta {
  const out: PluginMeta = { ...m };
  if (m.tagOf) out.tagOf = re(m.tagOf) ?? m.tagOf;
  if (m.stamp) out.stamp = { ...m.stamp, of: re(m.stamp.of) ?? m.stamp.of };
  if (m.render?.of) out.render = { ...m.render, of: re(m.render.of) ?? m.render.of };
  return out;
}

// ── Documents ──────────────────────────────────────────────────────────────

/** A document's body as plain data. */
export function docToData(from: Y.XmlFragment | Y.XmlElement): DocNode[] {
  return from.toArray().flatMap((node): DocNode[] => {
    if (node instanceof Y.XmlText) return [{ t: node.toDelta() }];
    if (node instanceof Y.XmlElement) return [{ n: node.nodeName, a: node.getAttributes() as Record<string, string>, c: docToData(node) }];
    return [];
  });
}

/** Writes a document's body into an empty, already attached fragment. */
export function dataToDoc(nodes: DocNode[], to: Y.XmlFragment | Y.XmlElement) {
  nodes.forEach((node) => {
    if (!node || typeof node !== "object") return;
    if ("t" in node && Array.isArray(node.t)) {
      const t = new Y.XmlText();
      to.insert(to.length, [t]);
      t.applyDelta(node.t.filter((d) => d && typeof d === "object" && typeof (d as { insert?: unknown }).insert === "string"));
    } else if ("n" in node && typeof node.n === "string" && /^[a-zA-Z][\w-]*$/.test(node.n)) {
      const el = new Y.XmlElement(node.n);
      to.insert(to.length, [el]);
      for (const [k, v] of Object.entries(node.a ?? {})) if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") el.setAttribute(k, v as string);
      if (Array.isArray(node.c)) dataToDoc(node.c, el);
    }
  });
}

// ── Clipboard ──────────────────────────────────────────────────────────────

const toB64 = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const fromB64 = (b: string) => new TextDecoder().decode(Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0)));

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

/** Puts a copy on the clipboard: our own type, the HTML copy (with the items in a comment, and their text for other apps), and plain text. */
export function writeClip(dt: DataTransfer, clip: Clip) {
  const json = JSON.stringify(clip);
  const texts = clip.elements.map((e) => e.text ?? "").filter(Boolean);
  dt.setData("text/plain", texts.join("\n"));
  dt.setData("text/html", `<!--schema-elements:${toB64(json)}-->${texts.map((t) => `<p>${escapeHtml(t)}</p>`).join("")}`);
  try { dt.setData(SCHEMA_CLIP, json); } catch { /* the HTML copy carries it */ }
}

/** The copy of board items on the clipboard, if there is one. Anything that doesn't look like board items is left out. */
export function readClip(dt: Pick<DataTransfer, "getData">): Clip | null {
  let raw = "";
  try { raw = dt.getData(SCHEMA_CLIP); } catch { /* not readable here */ }
  if (!raw) {
    const m = HTML_MARK.exec(dt.getData("text/html") ?? "");
    if (m) try { raw = fromB64(m[1]); } catch { return null; }
  }
  if (!raw) return null;
  return parseClip(raw);
}

export function parseClip(raw: string): Clip | null {
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!data || typeof data !== "object") return null;
  const d = data as Partial<Clip>;
  if (d.v !== 1 || !Array.isArray(d.elements)) return null;
  const num = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  const elements = d.elements.filter((e): e is BoardElement => {
    if (!e || typeof e !== "object" || typeof e.id !== "string" || !TYPES.has(e.type)) return false;
    if (![e.x, e.y, e.width, e.height].every(num)) return false;
    if (e.type === "connector") {
      const c = e as ConnectorElement;
      return !!c.from && !!c.to && [c.from.x, c.from.y, c.to.x, c.to.y].every(num);
    }
    return true;
  });
  if (!elements.length) return null;
  const docs: Record<string, DocNode[]> = {};
  if (d.docs && typeof d.docs === "object") for (const [k, v] of Object.entries(d.docs)) if (Array.isArray(v)) docs[k] = v;
  return { v: 1, board: typeof d.board === "string" ? d.board : "", elements, docs };
}
