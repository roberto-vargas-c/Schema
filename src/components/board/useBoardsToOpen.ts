"use client";

import { useCallback, useEffect, useState } from "react";
import type { BoardToOpen, WorkspaceBoards } from "@/lib/boardsToOpen";

type Answer = { boards: BoardToOpen[]; others: WorkspaceBoards[] };

/**
 * The workspace's boards the person can open, newest first or matching `q` (asked a moment after typing stops). `found` is
 * null while loading; `failed` when the list couldn't be loaded (which is not the same as there being none), with `retry`.
 * With `paused`, nothing is asked. With `withOthers`, `others` has the boards of the person's other workspaces, by workspace.
 */
export function useBoardsToOpen(workspaceId: string, q: string, paused = false, withOthers = false) {
  const [found, setFound] = useState<Answer | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (paused) return;
    let live = true;
    const load = async (retries: number): Promise<Answer> => {
      try {
        const r = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/boards?q=${encodeURIComponent(q)}${withOthers ? "&others=1" : ""}`);
        if (!r.ok) throw new Error(String(r.status));
        const d = (await r.json()) as Partial<Answer>;
        return { boards: d.boards ?? [], others: d.others ?? [] };
      } catch (e) {
        if (!retries || !live) throw e;
        await new Promise((res) => setTimeout(res, 600));
        return load(retries - 1);
      }
    };
    const t = setTimeout(() => {
      load(1).then((b) => { if (live) { setFound(b); setFailed(false); } }).catch(() => { if (live) { setFound(null); setFailed(true); } });
    }, q ? 200 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [q, workspaceId, paused, withOthers, attempt]);
  const retry = useCallback(() => { setFailed(false); setAttempt((n) => n + 1); }, []);
  return { found: failed || !found ? null : found.boards, others: failed || !found ? [] : found.others, failed, retry };
}
