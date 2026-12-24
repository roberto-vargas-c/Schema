import type { BoardElement } from "@/lib/board/types";
import { bounds, contains } from "./geometry";

type Patch = { id: string; patch: Partial<BoardElement> };
const GAP = 24;

/** Lays items out in a grid, in reading order, starting at their current top-left corner. */
export function tidyGrid(items: BoardElement[], origin?: { x: number; y: number }): Patch[] {
  if (!items.length) return [];
  const sorted = [...items].sort((a, b) => (Math.abs(a.y - b.y) > Math.min(a.height, b.height) / 2 ? a.y - b.y : a.x - b.x));
  const cols = Math.ceil(Math.sqrt(sorted.length));
  const cw = Math.max(...sorted.map((e) => e.width)) + GAP, ch = Math.max(...sorted.map((e) => e.height)) + GAP;
  const x0 = origin?.x ?? Math.min(...items.map((e) => e.x)), y0 = origin?.y ?? Math.min(...items.map((e) => e.y));
  return sorted.map((e, i) => ({ id: e.id, patch: { x: x0 + (i % cols) * cw, y: y0 + Math.floor(i / cols) * ch } }));
}

/** One grid per fill color, side by side, largest group first. */
export function clusterByColor(items: BoardElement[]): Patch[] {
  if (!items.length) return [];
  const groups = new Map<string, BoardElement[]>();
  for (const e of items) groups.set(e.fill, [...(groups.get(e.fill) ?? []), e]);
  const x0 = Math.min(...items.map((e) => e.x)), y0 = Math.min(...items.map((e) => e.y));
  let x = x0;
  const out: Patch[] = [];
  for (const g of [...groups.values()].sort((a, b) => b.length - a.length)) {
    const patches = tidyGrid(g, { x, y: y0 });
    out.push(...patches);
    const cols = Math.ceil(Math.sqrt(g.length));
    x += cols * (Math.max(...g.map((e) => e.width)) + GAP) + 3 * GAP;
  }
  return out;
}

/** Adds every member of a selected item's group. */
export function withGroups(ids: string[], all: BoardElement[]): string[] {
  const byId = new Map(all.map((e) => [e.id, e]));
  const groups = new Set(ids.map((id) => byId.get(id)?.groupId).filter((g): g is string => !!g));
  if (!groups.size) return ids;
  return Array.from(new Set([...ids, ...all.filter((e) => e.groupId && groups.has(e.groupId)).map((e) => e.id)]));
}

export const makeGroupId = () => `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** For copies: maps each original group id to one new id, so a copied group is its own group. */
export function groupRemapper() {
  const map = new Map<string, string>();
  return (g?: string) => {
    if (!g) return undefined;
    if (!map.has(g)) map.set(g, makeGroupId());
    return map.get(g);
  };
}

/**
 * A frame that is aligned, spaced or tidied takes along what lies inside it, as a dragged one does: adds the moves of
 * those items to the frames' own. Items given a move of their own (they were selected too) keep it.
 */
export function withFrameContents(patches: Patch[], all: BoardElement[]): Patch[] {
  const byId = new Map(all.map((e) => [e.id, e]));
  const taken = new Set(patches.map((p) => p.id));
  const out = [...patches];
  for (const { id, patch } of patches) {
    const f = byId.get(id);
    if (!f || f.type !== "frame") continue;
    const dx = (patch.x ?? f.x) - f.x, dy = (patch.y ?? f.y) - f.y;
    if (!dx && !dy) continue;
    const fb = bounds(f);
    for (const k of all) {
      if (taken.has(k.id) || k.type === "connector" || k.type === "frame" || !contains(fb, bounds(k))) continue;
      taken.add(k.id);
      out.push({ id: k.id, patch: { x: k.x + dx, y: k.y + dy } });
    }
  }
  return out;
}
