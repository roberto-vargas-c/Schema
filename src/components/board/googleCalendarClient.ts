"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BoardElement, CalendarElement, GoogleSent } from "@/lib/board/types";
import { gridRange, pendingGoogle, type GoogleEvent } from "@/lib/board/calendar";
import type { BoardApi } from "./useBoard";
import { tr } from "@/lib/i18n";

/** How a board calendar's Google calendar is linked, as the server knows it. */
export type GoogleLink = {
  /** The calendar notes and task cards are added to. */
  calendarName: string | null; calendarId: string;
  /** Every calendar it shows. */
  calendars: { id: string; name: string; color?: string }[];
  by: string; mine: boolean; broken?: boolean;
};

const withShare = (url: string, share?: string | null) => (share ? `${url}${url.includes("?") ? "&" : "?"}share=${encodeURIComponent(share)}` : url);
const timeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; } };

/**
 * The Google events of each calendar on the board that shows a Google calendar, for the days it shows. Fetched when the board
 * opens, when a calendar shows other days, every few minutes, and when the tab comes back into view.
 */
export function useGoogleEvents(boardId: string, share: string | null | undefined, elements: BoardElement[]) {
  const linked = useMemo(
    () => elements.filter((e): e is CalendarElement => e.type === "calendar" && !!(e as CalendarElement).google),
    [elements],
  );
  // What to fetch, as a stable key: each linked calendar and the days it shows.
  const wants = useMemo(() => linked.map((c) => ({ id: c.id, ...gridRange(c) })), [linked]);
  const key = wants.map((w) => `${w.id}:${w.from}:${w.to}`).join("|");
  const [events, setEvents] = useState<Map<string, GoogleEvent[]>>(new Map());
  const [links, setLinks] = useState<Map<string, GoogleLink | null>>(new Map());
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!wants.length) return;
    let stop = false;
    (async () => {
      for (const w of wants) {
        try {
          const q = new URLSearchParams({ el: w.id, from: w.from, to: w.to, tz: timeZone() });
          const res = await fetch(withShare(`/api/boards/${boardId}/google-calendar?${q}`, share), { cache: "no-store" });
          if (!res.ok || stop) continue;
          const j = (await res.json()) as { link: GoogleLink | null; events: GoogleEvent[] };
          setEvents((m) => new Map(m).set(w.id, j.events ?? []));
          setLinks((m) => new Map(m).set(w.id, j.link));
        } catch { /* offline: keep what's shown */ }
      }
    })();
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId, share, key, tick]);

  useEffect(() => {
    if (!wants.length) return;
    const every = window.setInterval(reload, 5 * 60_000);
    const onShow = () => { if (document.visibilityState === "visible") reload(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { window.clearInterval(every); document.removeEventListener("visibilitychange", onShow); };
  }, [wants.length, reload]);

  return { events, links, reload };
}

/** Sends a calendar's new, changed and removed items to its Google calendar, and remembers what was sent. */
export async function syncToGoogle(boardId: string, share: string | null | undefined, cal: CalendarElement, all: BoardElement[], api: BoardApi) {
  const { put, remove } = pendingGoogle(cal, all);
  if (!put.length && !remove.length) return { sent: 0, failed: 0 };
  const res = await fetch(withShare(`/api/boards/${boardId}/google-calendar/items`, share), {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ elementId: cal.id, put: put.slice(0, 100), remove: remove.slice(0, 100).map((r) => r.eventId) }),
  });
  const j = (await res.json().catch(() => ({}))) as { events?: Record<string, string>; failed?: string[]; error?: string };
  if (!res.ok) throw new Error((j.error && tr(j.error)) ?? tr("Couldn't reach Google Calendar"));
  // Merge into what the calendar has now (it may have changed while this ran).
  const cur = api.get(cal.id) as CalendarElement | undefined;
  if (cur?.google) {
    const sent: Record<string, GoogleSent> = { ...(cur.google.sent ?? {}) };
    for (const p of put) { const ev = j.events?.[p.id]; if (ev) sent[p.id] = { event: ev, date: p.date, title: p.title }; }
    if (!j.error) for (const r of remove.slice(0, 100)) delete sent[r.id];
    api.update(cal.id, { google: { ...cur.google, sent } } as Partial<BoardElement>);
  }
  if (j.error) throw new Error(j.error);
  return { sent: Object.keys(j.events ?? {}).length, failed: j.failed?.length ?? 0 };
}

/**
 * Keeps calendars set to add their items to Google Calendar in step, a few seconds after their items change. Only the person
 * whose Google account the calendar uses does it from their open board, so two people's boards never add the same item twice.
 */
export function useGoogleAutoSync(boardId: string, share: string | null | undefined, elements: BoardElement[], links: Map<string, GoogleLink | null>,
  api: BoardApi, canEdit: boolean, onError: (msg: string) => void) {
  const busy = useRef(false);
  /** After a failure, wait a while before trying again (and saying so again). */
  const pausedUntil = useRef(0);
  const latest = useRef(elements);
  latest.current = elements;
  const due = useMemo(() => {
    if (!canEdit) return "";
    return elements
      .filter((e): e is CalendarElement => e.type === "calendar" && !!(e as CalendarElement).google?.push && (e as CalendarElement).google?.target !== null && !!links.get(e.id)?.mine && !links.get(e.id)?.broken)
      .filter((c) => { const p = pendingGoogle(c, elements); return p.put.length || p.remove.length; })
      .map((c) => c.id).join(",");
  }, [elements, links, canEdit]);
  useEffect(() => {
    if (!due) return;
    const t = window.setTimeout(async () => {
      if (busy.current || Date.now() < pausedUntil.current) return;
      busy.current = true;
      try {
        for (const id of due.split(",")) {
          const cal = latest.current.find((e) => e.id === id) as CalendarElement | undefined;
          if (cal) await syncToGoogle(boardId, share, cal, latest.current, api);
        }
      } catch (e) {
        pausedUntil.current = Date.now() + 2 * 60_000;
        onError(e instanceof Error ? e.message : tr("Couldn't add to Google Calendar"));
      } finally {
        busy.current = false;
      }
    }, 4000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due, elements]);
}
