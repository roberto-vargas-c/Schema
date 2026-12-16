"use client";

import { useCallback, useEffect, useState } from "react";
import type { BoardToOpen } from "@/lib/boardsToOpen";

/**
 * The workspace's boards the person can open, newest first or matching `q` (asked a moment after typing stops). `found` is
 * null while loading; `failed` when the list couldn't be loaded (which is not the same as there being none), with `retry`.
 * With `paused`, nothing is asked.
 */
export function useBoardsToOpen(workspaceId: string, q: string, paused = false) {
  const [found, setFound] = useState<BoardToOpen[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (paused) return;
    let live = true;
    const load = async (retries: number): Promise<BoardToOpen[]> => {
      try {
        const r = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/boards${q ? `?q=${encodeURIComponent(q)}` : ""}`);
        if (!r.ok) throw new Error(String(r.status));
        return ((await r.json()) as { boards: BoardToOpen[] }).boards ?? [];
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
  }, [q, workspaceId, paused, attempt]);
  const retry = useCallback(() => { setFailed(false); setAttempt((n) => n + 1); }, []);
  return { found: failed ? null : found, failed, retry };
}
