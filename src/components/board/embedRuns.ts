"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EmbedElement } from "@/lib/board/types";
import { MAX_RUNNING_EMBEDS, embedSrc, readStamp, safeFrameUrl, type EmbedStamp } from "@/lib/board/htmlEmbed";

// Which embeds this person lets run. An embed is somebody's code (or another site's page), so it starts only after the
// person says so, once per version: the answer is kept in this browser under the embed's token, and a changed embed has
// a new token. What a person adds themselves is allowed as they add it. Nothing here is shared with the board, so
// nobody can switch an embed on for somebody else.

const STORE = "schema.embeds.allowed";
const KEEP = 300;

/** What a person allows: this exact page (its file's key), or this exact address. Null when there is nothing to run. */
export function runToken(el: EmbedElement): string | null {
  if (el.html?.key) return `html:${el.html.key}`;
  const url = el.live ? safeFrameUrl(el.url) : null;
  return url ? `url:${url}` : null;
}

function readAllowed(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function allowRun(token: string) {
  try {
    const list = readAllowed().filter((t) => t !== token);
    list.push(token);
    localStorage.setItem(STORE, JSON.stringify(list.slice(-KEEP)));
  } catch { /* private browsing: allowed for this visit only */ }
}

export type EmbedRuns = {
  /** Whether the embed is running, as the version on the board now. */
  isRunning: (el: EmbedElement) => boolean;
  /** The embed that takes clicks and keys; the others only show. */
  active: string | null;
  /** Starts it (the person asked to) and hands it the pointer. */
  run: (el: EmbedElement) => void;
  stop: (id: string) => void;
  setActive: (id: string | null) => void;
  /** The running embed that takes the whole screen, to explore it (a 3D scene, a big page); the board waits behind it. */
  full: string | null;
  setFull: (id: string | null) => void;
  /** Lets it run from now on without starting it here (what the person just added or changed). */
  allow: (el: EmbedElement) => void;
};

/** The embeds running in this tab. Ones the person allowed before start by themselves, up to MAX_RUNNING_EMBEDS. */
export function useEmbedRuns(embeds: EmbedElement[]): EmbedRuns {
  // Item id → the token it was started as, oldest first.
  const [running, setRunning] = useState<Map<string, string>>(new Map());
  const [active, setActive] = useState<string | null>(null);
  const [full, setFullId] = useState<string | null>(null);
  const stopped = useRef(new Set<string>());
  const allowed = useRef<Set<string> | null>(null);

  const start = useCallback((id: string, token: string) => {
    setRunning((cur) => {
      if (cur.get(id) === token) return cur;
      const next = new Map(cur);
      next.delete(id);
      next.set(id, token);
      while (next.size > MAX_RUNNING_EMBEDS) next.delete(next.keys().next().value as string);
      return next;
    });
  }, []);

  const tokens = embeds.map((e) => `${e.id}=${runToken(e) ?? ""}`).join("|");
  useEffect(() => {
    allowed.current ??= new Set(readAllowed());
    const live = new Map(embeds.map((e) => [e.id, runToken(e)]));
    // Gone from the board, or changed since it was started: it stops, and a changed one asks again.
    setRunning((cur) => {
      const keep = [...cur].filter(([id, token]) => live.get(id) === token);
      return keep.length === cur.size ? cur : new Map(keep);
    });
    for (const e of embeds) {
      const token = live.get(e.id);
      if (token && allowed.current.has(token) && !stopped.current.has(`${e.id} ${token}`)) start(e.id, token);
    }
  }, [tokens]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (active && !running.has(active)) setActive(null); }, [active, running]);
  useEffect(() => { if (full && !running.has(full)) setFullId(null); }, [full, running]);

  return useMemo(() => ({
    isRunning: (el) => { const t = runToken(el); return !!t && running.get(el.id) === t; },
    active,
    setActive,
    full,
    setFull: (id) => { setFullId(id); if (id) setActive(id); },
    allow: (el) => {
      const token = runToken(el);
      if (!token) return;
      allowRun(token);
      (allowed.current ??= new Set(readAllowed())).add(token);
      stopped.current.delete(`${el.id} ${token}`);
      start(el.id, token);
    },
    run: (el) => {
      const token = runToken(el);
      if (!token) return;
      allowRun(token);
      (allowed.current ??= new Set(readAllowed())).add(token);
      stopped.current.delete(`${el.id} ${token}`);
      start(el.id, token);
      setActive(el.id);
    },
    stop: (id) => {
      setRunning((cur) => {
        const token = cur.get(id);
        if (token === undefined) return cur;
        stopped.current.add(`${id} ${token}`);
        const next = new Map(cur);
        next.delete(id);
        return next;
      });
      setActive((a) => (a === id ? null : a));
    },
  }), [running, active, full, start]);
}

// ── The stored page: its code, and who saved it ─────────────────────────────

const files = new Map<string, Promise<{ stamp: EmbedStamp | null; html: string } | null>>();

/** Reads an embed's file from the embed origin, as text (it is never run by this). */
export function loadEmbedFile(origin: string, key: string) {
  const url = embedSrc(origin, key);
  let p = files.get(url);
  if (!p) {
    p = fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" })
      .then(async (r) => (r.ok ? readStamp(await r.text()) : null))
      .catch(() => null);
    files.set(url, p);
    p.then((v) => { if (!v) files.delete(url); });
  }
  return p;
}

/** Who saved the page and when, as the server wrote it; null until it is read (and when it can't be). */
export function useEmbedStamp(origin: string, key: string | undefined, wanted: boolean): EmbedStamp | null {
  const [stamp, setStamp] = useState<EmbedStamp | null>(null);
  useEffect(() => {
    setStamp(null);
    if (!key || !wanted) return;
    let on = true;
    loadEmbedFile(origin, key).then((f) => { if (on) setStamp(f?.stamp ?? null); });
    return () => { on = false; };
  }, [origin, key, wanted]);
  return stamp;
}
