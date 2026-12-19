"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Layers, Plus, Search, X } from "lucide-react";
import { useBoardsToOpen } from "./useBoardsToOpen";
import { tr } from "@/lib/i18n";
import {
  closeBoard, moveOpenBoard, neighbourBoard, openBoard, parseOpenBoards, renameOpenBoard, type OpenBoard,
} from "@/lib/board/openBoards";
import type { Camera } from "./geometry";
import { boardLinkPath } from "@/lib/board/boardLinks";

/*
 * Board tabs: the boards someone has open, so they can go between them without going back to the boards list. Each person's
 * tabs live in this browser (localStorage) and stay in step across its windows. Going to a tab keeps where you were on that
 * board (the camera, in sessionStorage), so switching back and forth lands on the same view.
 */

const listKey = (userId: string) => `schema.openBoards.${userId}`;
/** The board a new tab was opened from, so the new tab goes right after it. */
const OPENED_FROM = "schema.openBoards.from";
/** Set just before going to a tab: that board opens on the view it was left on. */
const TAB_SWITCH = "schema.openBoards.switch";
const cameraKey = (boardId: string) => `schema.boardCamera.${boardId}`;
const TAB_DRAG_TYPE = "application/x-schema-board-tab";

const session = {
  get(k: string) { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } },
  del(k: string) { try { sessionStorage.removeItem(k); } catch { /* private mode */ } },
};

/** Remembers where the board is being looked at, for when its tab is opened again. */
export function useRememberCamera(boardId: string, camera: Camera, ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => session.set(cameraKey(boardId), JSON.stringify(camera)), 300);
    return () => clearTimeout(t);
  }, [boardId, camera, ready]);
}

/** The view to open this board on when it was reached through its tab (null: open it as usual). Use once, at the first fit. */
export function takeTabCamera(boardId: string): Camera | null {
  if (session.get(TAB_SWITCH) !== boardId) return null;
  session.del(TAB_SWITCH);
  try {
    const c = JSON.parse(session.get(cameraKey(boardId)) ?? "null");
    if (c && [c.x, c.y, c.scale].every((n) => typeof n === "number" && Number.isFinite(n)) && c.scale > 0) return c;
  } catch { /* not ours */ }
  return null;
}

/** The person's open boards, with this board's tab kept up to date. Off (no tabs) with no `userId`, like for share-link visitors. */
export function useOpenBoards(userId: string | null, board: { id: string; title: string }) {
  const router = useRouter();
  const [tabs, setTabs] = useState<OpenBoard[]>([]);
  const key = listKey(userId ?? "");
  const write = useCallback((next: OpenBoard[]) => {
    if (!userId) return;
    setTabs(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* private mode */ }
  }, [key, userId]);
  const read = useCallback(() => {
    let raw: string | null = null;
    if (!userId) return [];
    try { raw = localStorage.getItem(key); } catch { /* private mode */ }
    return parseOpenBoards(raw);
  }, [key, userId]);

  // This board is now open: give it a tab (after the one it was opened from) or bring its tab up to date.
  useEffect(() => {
    const from = session.get(OPENED_FROM);
    session.del(OPENED_FROM);
    write(openBoard(read(), { id: board.id, title: board.title }, Date.now(), from));
    // Only on arriving at the board; renames are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.id]);
  useEffect(() => {
    if (!board.title.trim()) return;
    const t = setTimeout(() => {
      const list = read();
      const next = renameOpenBoard(list, board.id, board.title.trim());
      if (next.some((b, i) => b !== list[i])) write(next);
    }, 400);
    return () => clearTimeout(t);
  }, [board.id, board.title, read, write]);
  // Tabs opened or closed in another window of this browser.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === key) setTabs(parseOpenBoards(e.newValue)); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key]);

  /** Goes to a board's tab: on the view it was left on, or on the item `at` (a frame) when given. */
  const go = useCallback((id: string, at?: string) => {
    if (id === board.id) return;
    if (!at) session.set(TAB_SWITCH, id);
    router.push(boardLinkPath({ id, frame: at }));
  }, [board.id, router]);
  /** Opens a board in a new tab, right after this one (on the item `at`, when given), or goes to its tab when it has one. */
  const openNew = useCallback((id: string, at?: string) => {
    if (read().some((b) => b.id === id)) return go(id, at);
    session.set(OPENED_FROM, board.id);
    router.push(boardLinkPath({ id, frame: at }));
  }, [board.id, go, read, router]);
  const close = useCallback((id: string, fallback: string) => {
    const { list, goTo } = closeBoard(read(), id, board.id);
    write(list);
    if (goTo) go(goTo);
    else if (goTo === null) router.push(fallback);
  }, [board.id, go, read, router, write]);
  const move = useCallback((id: string, to: number) => write(moveOpenBoard(read(), id, to)), [read, write]);
  const step = useCallback((dir: 1 | -1) => {
    const id = neighbourBoard(read(), board.id, dir);
    if (id) go(id);
  }, [board.id, go, read]);

  return { tabs, go, openNew, close, move, step };
}

export type OpenBoards = ReturnType<typeof useOpenBoards>;

/** Alt + Shift + → / ← go to the next / previous tab, unless the person is typing. */
export function useTabShortcuts(boards: OpenBoards) {
  const ref = useRef(boards);
  ref.current = boards;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      ref.current.step(e.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
}

/** The tab row, for wide screens: every open board, the one on screen highlighted, and + to open another. */
export function BoardTabStrip({ boards, currentId, workspaceId, fallback }: {
  boards: OpenBoards; currentId: string; workspaceId: string; fallback: string;
}) {
  const { tabs, go, close, move } = boards;
  const [picker, setPicker] = useState(false);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  // Keep the tab on screen in view when the row scrolls.
  useEffect(() => {
    rowRef.current?.querySelector<HTMLElement>("[aria-selected=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [currentId, tabs.length]);
  const single = tabs.length < 2;
  return (
    <div className={`relative hidden min-w-0 items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-lg xl:flex ${single ? "" : "flex-1"}`}>
      {!single && (
        <div ref={rowRef} role="tablist" aria-label="Open boards" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none]"
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(null); }}>
          {tabs.map((t, i) => {
            const on = t.id === currentId;
            return (
              <div key={t.id} role="tab" aria-selected={on} title={t.title || "Untitled board"} draggable
                className={`group relative flex h-8 min-w-[6rem] max-w-[12rem] flex-1 basis-[12rem] cursor-pointer items-center gap-1 rounded-lg pl-2.5 pr-1 text-sm ${
                  on ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-100"}`}
                onClick={() => go(t.id)}
                onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); close(t.id, fallback); } }}
                onDragStart={(e) => { e.dataTransfer.setData(TAB_DRAG_TYPE, t.id); e.dataTransfer.effectAllowed = "move"; }}
                onDragOver={(e) => {
                  if (!e.dataTransfer.types.includes(TAB_DRAG_TYPE)) return;
                  e.preventDefault(); e.stopPropagation();
                  const r = e.currentTarget.getBoundingClientRect();
                  setDragOver(e.clientX < r.left + r.width / 2 ? i : i + 1);
                }}
                onDrop={(e) => {
                  const id = e.dataTransfer.getData(TAB_DRAG_TYPE);
                  if (!id) return;
                  e.preventDefault(); e.stopPropagation();
                  const from = tabs.findIndex((b) => b.id === id);
                  const at = dragOver ?? i;
                  if (from >= 0) move(id, at > from ? at - 1 : at);
                  setDragOver(null);
                }}
                onDragEnd={() => setDragOver(null)}>
                {dragOver === i && <span className="absolute -left-[3px] top-1 bottom-1 w-0.5 rounded bg-brand-500" />}
                {dragOver === i + 1 && i === tabs.length - 1 && <span className="absolute -right-[3px] top-1 bottom-1 w-0.5 rounded bg-brand-500" />}
                <span className="min-w-0 flex-1 truncate">{t.title || "Untitled board"}</span>
                <button type="button" aria-label={`Close ${t.title || "board"}`} title="Close tab"
                  className={`shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 ${on ? "" : "opacity-0 focus:opacity-100 group-hover:opacity-100"}`}
                  onClick={(e) => { e.stopPropagation(); close(t.id, fallback); }}>
                  <X size={13} />
                </button>
              </div>
            );
          })}
        </div>
      )}
      <button type="button" className={`btn-ghost shrink-0 ${single ? "px-2 py-1.5 text-sm" : "p-1.5"}`} title="Open another board in a tab"
        aria-label="Open another board" aria-expanded={picker} onClick={() => setPicker((o) => !o)}>
        <Plus size={16} />{single && <span>Open board</span>}
      </button>
      {picker && <BoardPicker boards={boards} currentId={currentId} workspaceId={workspaceId} showTabs={false} fallback={fallback}
        className={`absolute top-12 w-80 ${single ? "left-0" : "right-0"}`} onClose={() => setPicker(false)} />}
    </div>
  );
}

/** The tabs button, for phones and narrower screens: the open boards and a way to open another, in one list. */
export function BoardTabsButton({ boards, currentId, workspaceId, fallback }: {
  boards: OpenBoards; currentId: string; workspaceId: string; fallback: string;
}) {
  const [open, setOpen] = useState(false);
  const count = boards.tabs.length;
  return (
    <div className="relative shrink-0 xl:hidden">
      <button type="button" className={`btn-ghost relative p-1.5 ${open ? "bg-slate-100" : ""}`} title="Open boards" aria-label={`Open boards (${count})`}
        aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Layers size={17} />
        {count > 1 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-semibold leading-none text-white">
            {count}
          </span>
        )}
      </button>
      {open && <BoardPicker boards={boards} currentId={currentId} workspaceId={workspaceId} showTabs fallback={fallback}
        className="fixed left-3 right-3 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] sm:absolute sm:left-0 sm:right-auto sm:top-11 sm:w-80"
        onClose={() => setOpen(false)} />}
    </div>
  );
}

/** The open boards (when `showTabs`) and the workspace's boards to open, searchable. */
function BoardPicker({ boards, currentId, workspaceId, showTabs, fallback, className, onClose }: {
  boards: OpenBoards; currentId: string; workspaceId: string; showTabs: boolean; fallback: string; className: string; onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const { found, failed, retry } = useBoardsToOpen(workspaceId, q);
  const ref = useRef<HTMLDivElement>(null);
  // A tap or click outside, or Escape, closes it.
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || (t as HTMLElement).closest?.("[aria-expanded=true]")) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down, true); window.removeEventListener("keydown", key); };
  }, [onClose]);

  const openIds = new Set(boards.tabs.map((t) => t.id));
  const others = (found ?? []).filter((b) => !openIds.has(b.id));
  return (
    <div ref={ref} className={`card m-pop z-40 flex max-h-[min(70vh,32rem)] flex-col p-1.5 ${className}`}>
      {showTabs && boards.tabs.length > 0 && (
        <>
          <p className="px-2 pb-1 pt-1 text-xs font-medium text-slate-500">Open boards</p>
          <ul className="mb-1 max-h-[40%] shrink-0 overflow-y-auto">
            {boards.tabs.map((t) => {
              const on = t.id === currentId;
              return (
                <li key={t.id} className={`flex items-center gap-1 rounded-lg ${on ? "bg-brand-50" : "hover:bg-slate-100"}`}>
                  <button type="button" className={`min-w-0 flex-1 truncate px-2.5 py-2 text-left text-sm ${on ? "font-medium text-brand-700" : "text-slate-700"}`}
                    onClick={() => { onClose(); boards.go(t.id); }}>
                    {t.title || "Untitled board"}
                  </button>
                  <button type="button" className="shrink-0 rounded p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                    aria-label={`Close ${t.title || "board"}`} title="Close tab"
                    onClick={() => { if (t.id === currentId) onClose(); boards.close(t.id, fallback); }}>
                    <X size={15} />
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mx-1 mb-1 h-px shrink-0 bg-slate-200" />
        </>
      )}
      <div className="relative shrink-0 px-1 pb-1 pt-1">
        <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input autoFocus={!showTabs} className="input w-full py-1.5 pl-8 text-sm" placeholder="Open another board…" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && others[0]) { onClose(); boards.openNew(others[0].id); } }} />
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {failed && (
          <li className="flex items-center gap-2 px-3 py-2 text-sm text-slate-500" role="alert">
            <span className="min-w-0 flex-1">{tr("Couldn't load the boards.")}</span>
            <button type="button" className="btn-outline shrink-0 px-2 py-1 text-xs" onClick={retry}>{tr("Try again")}</button>
          </li>
        )}
        {found === null && !failed && <li className="px-3 py-2 text-sm text-slate-500">Loading…</li>}
        {found && !others.length && (
          <li className="px-3 py-2 text-sm text-slate-500">{q ? "No other boards match." : "Every board you can open is already open."}</li>
        )}
        {others.map((b) => (
          <li key={b.id}>
            <button type="button" className="flex w-full min-w-0 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-slate-100"
              onClick={() => { onClose(); boards.openNew(b.id); }}>
              <Plus size={14} className="shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1 truncate text-slate-700">{b.title || "Untitled board"}</span>
              {b.folder && <span className="max-w-[40%] shrink-0 truncate text-xs text-slate-400">{b.folder}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
