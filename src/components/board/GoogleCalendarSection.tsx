"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Unlink } from "lucide-react";
import type { BoardElement, CalendarElement } from "@/lib/board/types";
import { pendingGoogle } from "@/lib/board/calendar";
import { syncToGoogle, type GoogleLink } from "./googleCalendarClient";
import type { BoardApi } from "./useBoard";

type Calendars = { available: boolean; connected: boolean; expired?: boolean; email?: string; calendars: { id: string; name: string; color?: string; primary: boolean; canWrite: boolean }[] };

const withShare = (url: string, share?: string | null) => (share ? `${url}${url.includes("?") ? "&" : "?"}share=${encodeURIComponent(share)}` : url);

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden className="shrink-0">
      <rect x="3" y="4" width="18" height="17" rx="2.5" fill="#fff" stroke="#1a73e8" strokeWidth="1.6" />
      <rect x="3" y="4" width="18" height="5" rx="2.5" fill="#1a73e8" />
      <text x="12" y="18.2" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#1a73e8" fontFamily="system-ui, sans-serif">31</text>
    </svg>
  );
}

/** Opens Google's sign-in in a small window; resolves when it reports back (or the window is closed). */
function connectInPopup(): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const next = window.location.pathname + window.location.search;
    const w = window.open(`/api/google-calendar/connect?popup=1&next=${encodeURIComponent(next)}`, "schema-gcal", "width=520,height=680");
    if (!w) { window.location.href = `/api/google-calendar/connect?next=${encodeURIComponent(next)}`; return; }
    let done = false;
    const finish = (r: { ok: boolean; error?: string }) => { if (done) return; done = true; window.removeEventListener("message", onMsg); window.clearInterval(poll); resolve(r); };
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.type !== "schema-gcal-connect") return;
      finish({ ok: !!e.data.ok, error: e.data.error });
    };
    window.addEventListener("message", onMsg);
    const poll = window.setInterval(() => { if (w.closed) finish({ ok: false }); }, 700);
  });
}

/**
 * The Google Calendar part of a calendar's panel: connect a Google account and pick which of its calendars this one shows;
 * then whether its notes and task cards are added to that calendar too, and stop showing it.
 */
export function GoogleSection({ el, all, canEdit, signedIn, boardId, shareToken, api, link, reload }: {
  el: CalendarElement; all: BoardElement[]; canEdit: boolean; signedIn: boolean; boardId: string; shareToken?: string | null; api: BoardApi;
  link: GoogleLink | null | undefined; reload: () => void;
}) {
  const linked = !!el.google && !!link;
  const [cals, setCals] = useState<Calendars | null>(null);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);

  const loadCalendars = useCallback(async () => {
    try {
      const res = await fetch("/api/google-calendar/calendars", { cache: "no-store" });
      const j = (await res.json()) as Calendars & { error?: string };
      if (!res.ok) throw new Error(j.error ?? "Couldn't reach Google Calendar");
      setCals(j);
      const own = j.calendars.find((c) => c.primary) ?? j.calendars[0];
      setPick((p) => p || own?.id || "");
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : "Couldn't reach Google Calendar", bad: true });
    }
  }, []);
  const needCalendars = canEdit && signedIn && (!linked || (link?.mine && link.broken));
  useEffect(() => { if (needCalendars && !cals) void loadCalendars(); }, [needCalendars, cals, loadCalendars]);

  const connect = async () => {
    setNote(null);
    setBusy("connect");
    const r = await connectInPopup();
    setBusy(null);
    if (!r.ok && r.error) setNote({ text: r.error, bad: true });
    await loadCalendars();
    if (link?.broken) reload();
  };
  const show = async () => {
    const cal = cals?.calendars.find((c) => c.id === pick);
    if (!cal) return;
    setBusy("link");
    setNote(null);
    try {
      const res = await fetch(withShare(`/api/boards/${boardId}/google-calendar`, shareToken), {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ elementId: el.id, calendarId: cal.id }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Couldn't connect that calendar");
      // A calendar shown before keeps no record of events added to another one.
      api.update(el.id, { google: { name: cal.name, push: el.google?.push ?? cal.canWrite, sent: {} } } as Partial<BoardElement>);
      if (!cal.canWrite) setNote({ text: "You can only read this calendar, so notes and task cards can't be added to it." });
      reload();
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : "Couldn't connect that calendar", bad: true });
    } finally {
      setBusy(null);
    }
  };
  const unlink = async () => {
    setBusy("unlink");
    try {
      await fetch(withShare(`/api/boards/${boardId}/google-calendar?el=${encodeURIComponent(el.id)}`, shareToken), { method: "DELETE" });
      api.update(el.id, { google: undefined } as Partial<BoardElement>);
      reload();
    } finally {
      setBusy(null);
    }
  };
  const syncNow = async () => {
    setBusy("sync");
    setNote(null);
    try {
      const r = await syncToGoogle(boardId, shareToken, el, all, api);
      setNote({ text: r.sent ? `Added ${r.sent} to Google Calendar.` : "Google Calendar is up to date." });
      reload();
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : "Couldn't add to Google Calendar", bad: true });
    } finally {
      setBusy(null);
    }
  };

  const pending = linked ? pendingGoogle(el, all) : null;
  const waiting = pending ? pending.put.length + pending.remove.length : 0;
  const btn = "inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  const primary = "inline-flex items-center gap-1.5 rounded-lg bg-[#1a73e8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1765cc] disabled:opacity-50";

  let body: React.ReactNode;
  if (el.google && link === undefined) {
    body = <p className="text-xs text-slate-500">Loading Google Calendar…</p>;
  } else if (linked) {
    body = (
      <>
        <p className="text-xs text-slate-600">
          Showing <b className="font-medium text-slate-800">{link!.calendarName ?? el.google!.name}</b>
          {link!.mine ? " from your Google account." : ` from ${link!.by}'s Google account.`} Everyone who can open this board sees its events.
        </p>
        {link!.broken && (
          <p className="mt-2 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
            {link!.mine ? "Your Google Calendar connection expired, so its events can't show." : `${link!.by}'s Google Calendar connection expired. They can connect it again from this panel.`}
            {link!.mine && <button className="ml-1 font-medium underline" onClick={connect}>Connect again</button>}
          </p>
        )}
        {canEdit && (
          <>
            <label className="mt-2 flex items-start gap-2 text-xs text-slate-700">
              <input type="checkbox" className="mt-0.5" checked={!!el.google!.push}
                onChange={(e) => api.update(el.id, { google: { ...el.google!, push: e.target.checked } } as Partial<BoardElement>)} />
              <span>Also add the notes and task cards on its days to this Google calendar, as all-day events
                {link!.mine ? " (kept up to date while you have the board open)" : ""}</span>
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {el.google!.push && (
                <button className={btn} disabled={!!busy || !waiting || link!.broken} onClick={syncNow}>
                  {busy === "sync" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                  {waiting ? `Add ${waiting} change${waiting > 1 ? "s" : ""} now` : "Up to date"}
                </button>
              )}
              <button className={btn} disabled={!!busy} onClick={unlink}><Unlink size={13} /> Stop showing it</button>
            </div>
          </>
        )}
      </>
    );
  } else if (!signedIn) {
    body = <p className="text-xs text-slate-500">Sign in to show a Google calendar here.</p>;
  } else if (!canEdit) {
    body = <p className="text-xs text-slate-500">An editor of this board can show a Google calendar here.</p>;
  } else if (!cals) {
    body = <p className="text-xs text-slate-500">Checking Google Calendar…</p>;
  } else if (!cals.available) {
    body = <p className="text-xs text-slate-500">Google Calendar isn&apos;t set up on this server yet. The site&apos;s admin needs to turn on the Google Calendar API for its Google sign-in client.</p>;
  } else if (!cals.connected) {
    body = (
      <>
        <p className="text-xs text-slate-600">{cals.expired ? "Your Google Calendar connection expired." : "Show the events of one of your Google calendars on this calendar, and add its notes and task cards to it."}</p>
        <button className={`${primary} mt-2`} disabled={!!busy} onClick={connect}>
          {busy === "connect" ? <Loader2 size={13} className="animate-spin" /> : null} Connect Google Calendar
        </button>
      </>
    );
  } else {
    body = (
      <>
        <p className="text-xs text-slate-600">Pick which calendar this one shows. Everyone who can open this board will see its events.</p>
        <div className="mt-2 flex items-center gap-2">
          <select className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Google calendar">
            {cals.calendars.map((c) => <option key={c.id} value={c.id}>{c.name}{c.primary ? " (main)" : ""}{c.canWrite ? "" : " (read only)"}</option>)}
          </select>
          <button className={primary} disabled={!!busy || !pick} onClick={show}>
            {busy === "link" ? <Loader2 size={13} className="animate-spin" /> : null} Show
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-slate-400">Connected as {cals.email ?? "your Google account"}.</p>
      </>
    );
  }

  return (
    <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-3">
      <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-slate-800"><GoogleMark /> Google Calendar</div>
      {body}
      {note && <p className={`mt-2 text-xs ${note.bad ? "text-rose-600" : "text-slate-600"}`}>{note.text}</p>}
    </div>
  );
}
