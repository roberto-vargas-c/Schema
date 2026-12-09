/**
 * The boards someone has open as tabs (src/components/board/BoardTabs.tsx). Kept in the browser (localStorage, one list per
 * person), so the tabs come back on the next visit and stay the same across windows. These are the pure list rules.
 */

export type OpenBoard = {
  id: string;
  title: string;
  /** When it was last the board on screen (ms), to know which tab to drop when there are too many. */
  at: number;
};

/** More than this and the tab used longest ago is closed. */
export const MAX_OPEN_BOARDS = 12;

/** Reads a stored list, dropping anything malformed and any repeat of a board. */
export function parseOpenBoards(raw: string | null): OpenBoard[] {
  if (!raw) return [];
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const out: OpenBoard[] = [];
  for (const d of data) {
    if (!d || typeof d !== "object") continue;
    const { id, title, at } = d as Record<string, unknown>;
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, title: typeof title === "string" ? title : "", at: typeof at === "number" && Number.isFinite(at) ? at : 0 });
  }
  return out;
}

/**
 * The board now on screen: updates its tab (title, last used) or opens one for it, right after `after` (the tab it was
 * opened from) when given, otherwise at the end. Over the limit, the tab used longest ago (never this one) is closed.
 */
export function openBoard(list: OpenBoard[], board: { id: string; title: string }, now: number, after?: string | null): OpenBoard[] {
  const i = list.findIndex((b) => b.id === board.id);
  if (i >= 0) {
    const next = list.slice();
    next[i] = { id: board.id, title: board.title || list[i].title, at: now };
    return next;
  }
  const tab: OpenBoard = { id: board.id, title: board.title, at: now };
  const from = after ? list.findIndex((b) => b.id === after) : -1;
  let next = from >= 0 ? [...list.slice(0, from + 1), tab, ...list.slice(from + 1)] : [...list, tab];
  while (next.length > MAX_OPEN_BOARDS) {
    const oldest = next.reduce((o, b) => (b.id !== board.id && (!o || b.at < o.at) ? b : o), null as OpenBoard | null);
    if (!oldest) break;
    next = next.filter((b) => b.id !== oldest.id);
  }
  return next;
}

/** Closes a tab. Returns the new list and, when the closed tab was the one on screen, the tab to show instead (null: none left). */
export function closeBoard(list: OpenBoard[], id: string, currentId: string): { list: OpenBoard[]; goTo: string | null | undefined } {
  const i = list.findIndex((b) => b.id === id);
  if (i < 0) return { list, goTo: undefined };
  const next = list.filter((b) => b.id !== id);
  if (id !== currentId) return { list: next, goTo: undefined };
  // Like a browser: the tab to the right, or the one to the left when it was the last.
  const neighbour = next[i] ?? next[i - 1] ?? null;
  return { list: next, goTo: neighbour ? neighbour.id : null };
}

/** Renames a board's tab (after the board was renamed). */
export function renameOpenBoard(list: OpenBoard[], id: string, title: string): OpenBoard[] {
  return list.map((b) => (b.id === id && title && b.title !== title ? { ...b, title } : b));
}

/** Moves a tab to sit at `to` (an index in the list as it will be after the move). */
export function moveOpenBoard(list: OpenBoard[], id: string, to: number): OpenBoard[] {
  const i = list.findIndex((b) => b.id === id);
  if (i < 0) return list;
  const next = list.filter((b) => b.id !== id);
  const at = Math.max(0, Math.min(next.length, to));
  next.splice(at, 0, list[i]);
  return next;
}

/** The tab next to the one on screen (`step` 1 is the next, -1 the previous), wrapping around. */
export function neighbourBoard(list: OpenBoard[], currentId: string, step: 1 | -1): string | null {
  if (list.length < 2) return null;
  const i = list.findIndex((b) => b.id === currentId);
  if (i < 0) return null;
  return list[(i + step + list.length) % list.length].id;
}
