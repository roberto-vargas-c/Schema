import * as Y from "yjs";
import type { BoardElement } from "./types";

type Pt = { x: number; y: number };

/** Space left between what is already on the board and what an app adds. */
const GAP = 200;

/** Where dropElements puts what it adds: right of everything on the board, top-aligned with it. */
export function dropOrigin(doc: Y.Doc) {
  let maxX = -Infinity, minY = Infinity, maxZ = 0;
  doc.getMap<BoardElement>("elements").forEach((e) => {
    if (!e || typeof e.x !== "number") return;
    maxX = Math.max(maxX, e.x + (e.width || 0));
    minY = Math.min(minY, e.y);
    if (e.type !== "frame") maxZ = Math.max(maxZ, e.z || 0);
  });
  return { x: Number.isFinite(maxX) ? maxX + GAP : 0, y: Number.isFinite(minY) ? minY : 0, maxZ };
}

/**
 * Adds elements laid out from (0, 0) to a board document, to the right of everything already on it (top-aligned with it),
 * and above it in stacking order (frames stay behind). Used for what other apps send in, such as Keystone's sheets and views.
 * Returns the area the new elements take.
 */
export function dropElements(doc: Y.Doc, elements: BoardElement[]) {
  const map = doc.getMap<BoardElement>("elements");
  const { x: dx, y: dy, maxZ } = dropOrigin(doc);
  const base = Math.max(maxZ, Date.now());
  let w = 0, h = 0;
  doc.transact(() => {
    elements.forEach((e, i) => {
      w = Math.max(w, e.x + e.width); h = Math.max(h, e.y + e.height);
      const moved = { ...e, x: e.x + dx, y: e.y + dy, z: e.type === "frame" ? e.z : base + i + 1 } as BoardElement & { from?: Pt; to?: Pt };
      // Connectors keep their ends' positions too (used when an end isn't attached to an item).
      if (moved.from && typeof moved.from.x === "number") moved.from = { ...moved.from, x: moved.from.x + dx, y: moved.from.y + dy };
      if (moved.to && typeof moved.to.x === "number") moved.to = { ...moved.to, x: moved.to.x + dx, y: moved.to.y + dy };
      map.set(e.id, moved);
    });
  }, "app");
  return { x: dx, y: dy, width: w, height: h };
}

/** Changes another app asks for: field updates, moves by an offset, and deletions, by element id. */
export type BoardChange = {
  update?: { id: string; patch: Partial<BoardElement> }[];
  move?: { id: string; dx: number; dy: number }[];
  remove?: string[];
};

/**
 * Applies a BoardChange to a board document in one transaction. Ids that aren't on the board are skipped. Deleting an
 * item also deletes the connectors attached to it, as on the board. Returns the ids that changed.
 */
export function changeElements(doc: Y.Doc, change: BoardChange) {
  const map = doc.getMap<BoardElement>("elements");
  const updated: string[] = [], moved: string[] = [], removed: string[] = [];
  doc.transact(() => {
    for (const { id, patch } of change.update ?? []) {
      const cur = map.get(id);
      if (!cur) continue;
      // The id and type never change.
      map.set(id, { ...cur, ...patch, id: cur.id, type: cur.type } as BoardElement);
      updated.push(id);
    }
    for (const { id, dx, dy } of change.move ?? []) {
      const cur = map.get(id) as (BoardElement & { from?: Pt; to?: Pt }) | undefined;
      if (!cur || !Number.isFinite(dx) || !Number.isFinite(dy)) continue;
      const next = { ...cur, x: cur.x + dx, y: cur.y + dy };
      if (next.from && typeof next.from.x === "number") next.from = { ...next.from, x: next.from.x + dx, y: next.from.y + dy };
      if (next.to && typeof next.to.x === "number") next.to = { ...next.to, x: next.to.x + dx, y: next.to.y + dy };
      map.set(id, next as BoardElement);
      moved.push(id);
    }
    const gone = new Set((change.remove ?? []).filter((id) => map.has(id)));
    gone.forEach((id) => { map.delete(id); removed.push(id); });
    if (gone.size) {
      map.forEach((el) => {
        if (el.type !== "connector") return;
        const c = el as BoardElement & { from: { id?: string }; to: { id?: string } };
        if ((c.from?.id && gone.has(c.from.id)) || (c.to?.id && gone.has(c.to.id))) { map.delete(c.id); removed.push(c.id); }
      });
    }
  }, "app");
  return { updated, moved, removed };
}
