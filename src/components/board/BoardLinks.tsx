"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Frame, LayoutDashboard, Search, Waypoints, X } from "lucide-react";
import { BoardThumb } from "@/components/BoardThumb";
import type { BoardRef, LinkedBoardInfo } from "@/lib/board/boardLinks";
import { boardFrames, linkedBoardInfo } from "./boardLinkCards";
import { useBoardsToOpen } from "./useBoardsToOpen";
import type { BoardToOpen } from "@/lib/boardsToOpen";
import { tr, trn } from "@/lib/i18n";

/**
 * Picks the board a board link opens, and optionally the frame on it to land on. Lists the workspace's boards the person can
 * open, then those of their other workspaces (searchable); once one is picked, its picture and its frames. With `initial`, changes where an existing link goes.
 */
export function BoardLinkDialog({ workspaceId, currentId, initial, onPick, onClose }: {
  workspaceId: string; currentId: string; initial?: BoardRef;
  onPick: (ref: BoardRef) => void; onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [board, setBoard] = useState<{ id: string; title: string } | null>(initial ? { id: initial.id, title: "" } : null);
  const [frame, setFrame] = useState<string>(initial?.frame ?? "");
  const [info, setInfo] = useState<LinkedBoardInfo | null>(null);
  const [frames, setFrames] = useState<{ id: string; title: string }[] | null>(null);

  const list = useBoardsToOpen(workspaceId, q, !!board, true);
  const found = list.found?.filter((b) => b.id !== currentId) ?? null;
  const first = found?.[0] ?? list.others[0]?.boards[0];
  const nothing = !!found && !found.length && !list.others.length;

  useEffect(() => {
    if (!board) { setInfo(null); setFrames(null); return; }
    let live = true;
    void linkedBoardInfo({ id: board.id }, true).then((i) => { if (live) setInfo(i); });
    void boardFrames(board.id).then((f) => { if (live) setFrames(f); });
    return () => { live = false; };
  }, [board]);

  const title = board?.title || (info && !info.locked ? info.title : "") || tr("Untitled board");
  const pick = (b: BoardToOpen) => { setBoard({ id: b.id, title: b.title }); setFrame(""); };

  return (
    <div className="m-scrim fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-3 sm:p-4" onClick={onClose}>
      <div className="card flex max-h-[min(85vh,40rem)] w-full max-w-md flex-col" onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") onClose(); }} onPaste={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
          {board && !initial && (
            <button className="btn-ghost -ml-1 p-1" aria-label={tr("Back")} title={tr("Back")} onClick={() => setBoard(null)}><ArrowLeft size={16} /></button>
          )}
          <Waypoints size={18} className="text-brand-600" />
          <h2 className="text-lg font-semibold">{initial ? tr("Change the board link") : tr("Link another board")}</h2>
          <button className="btn-ghost ml-auto p-1" onClick={onClose} aria-label={tr("Close")}><X size={16} /></button>
        </div>

        {!board ? (
          <>
            <div className="relative px-4 pb-2 pt-3">
              <Search size={15} className="pointer-events-none absolute left-6 top-1/2 mt-0.5 -translate-y-1/2 text-slate-400" />
              <input autoFocus className="input w-full pl-8" placeholder={tr("Search boards…")} value={q} onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && first) pick(first); }} />
            </div>
            <p className="px-4 pb-1 text-xs text-slate-500">{tr("The card shows the board's name and picture to people who can open it, and a locked card to everyone else.")}</p>
            <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
              {list.failed && (
                <li className="flex items-center gap-2 px-3 py-2 text-sm text-slate-500" role="alert">
                  <span className="min-w-0 flex-1">{tr("Couldn't load the boards.")}</span>
                  <button type="button" className="btn-outline shrink-0 px-2 py-1 text-xs" onClick={list.retry}>{tr("Try again")}</button>
                </li>
              )}
              {found === null && !list.failed && <li className="px-3 py-2 text-sm text-slate-500">{tr("Loading…")}</li>}
              {nothing && <li className="px-3 py-2 text-sm text-slate-500">{q ? tr("No boards match.") : tr("There are no other boards to link yet.")}</li>}
              {!!found?.length && list.others.length > 0 && <li className="px-2.5 pb-1 pt-2 text-xs font-medium text-slate-500">{tr("This workspace")}</li>}
              {found?.map((b) => <BoardChoice key={b.id} board={b} onPick={pick} />)}
              {list.others.map((g) => (
                <li key={g.workspace.id}>
                  <p className="truncate px-2.5 pb-1 pt-3 text-xs font-medium text-slate-500" title={g.workspace.name}>{g.workspace.name}</p>
                  <ul>{g.boards.map((b) => <BoardChoice key={b.id} board={b} onPick={pick} />)}</ul>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className="flex items-center gap-3 px-4 pt-3">
              {info && !info.locked
                ? <BoardThumb boardId={board.id} version={info.version} cover={info.cover} className="h-16 w-24 shrink-0 rounded-lg border border-slate-200" />
                : <div className="h-16 w-24 shrink-0 rounded-lg border border-slate-200 bg-slate-50" />}
              <div className="min-w-0">
                <p className="truncate font-medium">{info?.locked ? tr("Locked board") : title}</p>
                <p className="text-xs text-slate-500">{tr("Where should the link open?")}</p>
              </div>
            </div>
            <ul className="mt-2 min-h-0 flex-1 overflow-y-auto px-2 pb-2" role="radiogroup" aria-label={tr("Where should the link open?")}>
              <FrameChoice on={!frame} onClick={() => setFrame("")} icon={<LayoutDashboard size={15} />} label={tr("The whole board")} />
              {frames === null && <li className="px-3 py-2 text-sm text-slate-500">{tr("Loading…")}</li>}
              {frames?.map((f, i) => (
                <FrameChoice key={f.id} on={frame === f.id} onClick={() => setFrame(f.id)} icon={<Frame size={15} />}
                  label={f.title || tr("Frame {n}", { n: i + 1 })} />
              ))}
              {frames && !frames.length && <li className="px-3 py-1.5 text-xs text-slate-400">{tr("This board has no frames to open on.")}</li>}
            </ul>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">
              <button className="btn-outline" onClick={onClose}>{tr("Cancel")}</button>
              <button className="btn-primary" disabled={!!info?.locked}
                onClick={() => { onPick(frame ? { id: board.id, frame } : { id: board.id }); onClose(); }}>
                {initial ? tr("Save") : tr("Add link")}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function BoardChoice({ board: b, onPick }: { board: BoardToOpen; onPick: (b: BoardToOpen) => void }) {
  return (
    <li>
      <button type="button" className="flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100" onClick={() => onPick(b)}>
        <BoardThumb boardId={b.id} version={b.version} cover={b.cover} className="h-9 w-14 shrink-0 rounded-md border border-slate-200" />
        <span className="min-w-0 flex-1 truncate text-slate-700">{b.title || tr("Untitled board")}</span>
        {b.folder && <span className="max-w-[40%] shrink-0 truncate text-xs text-slate-400">{b.folder}</span>}
      </button>
    </li>
  );
}

function FrameChoice({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <li>
      <button type="button" role="radio" aria-checked={on} onClick={onClick}
        className={`flex w-full min-w-0 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm ${on ? "bg-brand-50 font-medium text-brand-700" : "text-slate-700 hover:bg-slate-100"}`}>
        <span className={on ? "text-brand-600" : "text-slate-400"}>{icon}</span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
      </button>
    </li>
  );
}

type Backlink = { id: string; title: string; cover: string | null; version: number };

/**
 * "Linked from": the boards with a link to this one, that this person can open. Shown in the top bar only when there are any;
 * picking one opens it in a tab.
 */
export function LinkedFromButton({ boardId, share, onOpen }: { boardId: string; share: string | null; onOpen: (id: string) => void }) {
  const [boards, setBoards] = useState<Backlink[]>([]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    const load = () => {
      const q = share ? `?share=${encodeURIComponent(share)}` : "";
      fetch(`/api/boards/${encodeURIComponent(boardId)}/backlinks${q}`)
        .then((r) => (r.ok ? (r.json() as Promise<{ boards: Backlink[] }>) : { boards: [] }))
        .then((d) => { if (live) setBoards(d.boards ?? []); })
        .catch(() => { /* none shown */ });
    };
    load();
    // Asked again when the person comes back to this window (a link may have been added on another board meanwhile).
    const again = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", again);
    return () => { live = false; document.removeEventListener("visibilitychange", again); };
  }, [boardId, share]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down, true); window.removeEventListener("keydown", key); };
  }, [open]);
  if (!boards.length) return null;
  const label = trn(boards.length, "Linked from {n} board", "Linked from {n} boards");
  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" className={`btn-ghost relative p-1.5 ${open ? "bg-slate-100" : ""}`} title={label} aria-label={label} aria-expanded={open}
        data-testid="linked-from" onClick={() => setOpen((o) => !o)}>
        <Waypoints size={17} />
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-semibold leading-none text-white">
          {boards.length}
        </span>
      </button>
      {open && (
        <div className="card m-pop fixed left-3 right-3 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] z-40 flex max-h-[min(70vh,28rem)] flex-col p-1.5 sm:absolute sm:left-0 sm:right-auto sm:top-11 sm:w-80">
          <p className="px-2 pb-1 pt-1 text-xs font-medium text-slate-500">{tr("Boards that link here")}</p>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {boards.map((b) => (
              <li key={b.id}>
                <button type="button" className="flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100"
                  onClick={() => { setOpen(false); onOpen(b.id); }}>
                  <BoardThumb boardId={b.id} version={b.version} cover={b.cover} className="h-9 w-14 shrink-0 rounded-md border border-slate-200" />
                  <span className="min-w-0 flex-1 truncate text-slate-700">{b.title || tr("Untitled board")}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
