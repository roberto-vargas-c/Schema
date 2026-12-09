"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Unlink } from "lucide-react";
import type { BoardElement, CalendarElement } from "@/lib/board/types";
import { pendingGoogle } from "@/lib/board/calendar";
import { syncToGoogle, type GoogleLink } from "./googleCalendarClient";
import type { BoardApi } from "./useBoard";
import { tr, trj, trn } from "@/lib/i18n";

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
  /** The calendars ticked to show, and the one notes and task cards go to ("" for none). */
  const [pick, setPick] = useState<string[] | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  /** Changing which calendars a linked calendar shows. */
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);

  const loadCalendars = useCallback(async () => {
    try {
      const res = await fetch("/api/google-calendar/calendars", { cache: "no-store" });
      const j = (await res.json()) as Calendars & { error?: string };
      if (!res.ok) throw new Error((j.error && tr(j.error)) ?? tr("Couldn't reach Google Calendar"));
      setCals(j);
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : tr("Couldn't reach Google Calendar"), bad: true });
    }
  }, []);
  const needCalendars = canEdit && signedIn && (!linked || editing || (link?.mine && link.broken));
  // Start from what it shows now, or from the person's main calendar.
  useEffect(() => {
    if (!cals || pick) return;
    const ids = new Set(cals.calendars.map((c) => c.id));
    const now = linked && link ? link.calendars.map((c) => c.id).filter((id) => ids.has(id)) : [];
    const main = cals.calendars.find((c) => c.primary) ?? cals.calendars[0];
    setPick(now.length ? now : main ? [main.id] : []);
    const writable = (id: string) => cals.calendars.some((c) => c.id === id && c.canWrite);
    const was = linked && link && el.google?.target !== null && writable(link.calendarId) ? link.calendarId : "";
    setTarget(linked ? was : main && main.canWrite ? main.id : "");
  }, [cals, pick, linked, link, el.google?.target]);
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
    if (!cals || !pick?.length) return;
    const tgt = target && pick.includes(target) ? cals.calendars.find((c) => c.id === target && c.canWrite) : undefined;
    setBusy("link");
    setNote(null);
    try {
      const res = await fetch(withShare(`/api/boards/${boardId}/google-calendar`, shareToken), {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ elementId: el.id, calendarIds: pick, targetId: tgt?.id ?? null }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((j.error && tr(j.error)) ?? tr("Couldn't connect those calendars"));
      const names = pick.map((id) => cals.calendars.find((c) => c.id === id)?.name ?? "").filter(Boolean);
      // Items added to another calendar before stay there; this one starts its own record.
      const sameTarget = !!tgt && linked && link?.calendarId === tgt.id && el.google?.target !== null;
      api.update(el.id, {
        google: {
          name: names.join(", ").slice(0, 200), target: tgt?.name ?? null,
          push: tgt ? el.google?.push ?? true : false, sent: sameTarget ? el.google?.sent ?? {} : {},
        },
      } as Partial<BoardElement>);
      setEditing(false);
      reload();
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : tr("Couldn't connect those calendars"), bad: true });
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
      setNote({ text: r.sent ? tr("Added {sent} to Google Calendar.", { sent: r.sent }) : tr("Google Calendar is up to date.") });
      reload();
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : tr("Couldn't add to Google Calendar"), bad: true });
    } finally {
      setBusy(null);
    }
  };

  const pending = linked ? pendingGoogle(el, all) : null;
  const waiting = pending ? pending.put.length + pending.remove.length : 0;
  const btn = "inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  const primary = "inline-flex items-center gap-1.5 rounded-lg bg-[#1a73e8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1765cc] disabled:opacity-50";

  const toggle = (id: string, on: boolean) => {
    setPick((p) => { const next = on ? [...new Set([...(p ?? []), id])] : (p ?? []).filter((x) => x !== id); return next.slice(0, 10); });
    if (!on && target === id) setTarget("");
  };
  const writable = cals?.calendars.filter((c) => c.canWrite && pick?.includes(c.id)) ?? [];
  const picker = cals && pick && (
    <>
      <p className="text-xs text-slate-600">{tr("Tick the calendars to show (up to 10). Everyone who can open this board will see their events.")}</p>
      <ul className="mt-2 max-h-44 space-y-0.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1">
        {cals.calendars.map((c) => (
          <li key={c.id}>
            <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs text-slate-700 hover:bg-slate-50">
              <input type="checkbox" checked={pick.includes(c.id)} disabled={!pick.includes(c.id) && pick.length >= 10}
                onChange={(e) => toggle(c.id, e.target.checked)} />
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: c.color || "#1a73e8" }} />
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              {c.primary && <span className="shrink-0 text-[10px] text-slate-400">{tr("main")}</span>}
              {!c.canWrite && <span className="shrink-0 text-[10px] text-slate-400">{tr("read only")}</span>}
            </label>
          </li>
        ))}
      </ul>
      <label className="mt-2 flex items-center gap-2 text-xs text-slate-700">
        <span className="shrink-0">{tr("Add notes and task cards to")}</span>
        <select className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs" value={target && pick.includes(target) ? target : ""}
          onChange={(e) => setTarget(e.target.value)} aria-label={tr("Calendar to add notes and task cards to")}>
          <option value="">{tr("No calendar")}</option>
          {writable.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <div className="mt-2 flex items-center gap-2">
        <button className={primary} disabled={!!busy || !pick.length} onClick={show}>
          {busy === "link" ? <Loader2 size={13} className="animate-spin" /> : null} {linked ? tr("Save") : tr("Show")}
        </button>
        {editing && <button className={btn} disabled={!!busy} onClick={() => { setEditing(false); setPick(null); }}>{tr("Cancel")}</button>}
      </div>
    </>
  );

  let body: React.ReactNode;
  if (el.google && link === undefined) {
    body = <p className="text-xs text-slate-500">{tr("Loading Google Calendar…")}</p>;
  } else if (linked && editing) {
    body = picker ?? <p className="text-xs text-slate-500">{tr("Loading your calendars…")}</p>;
  } else if (linked) {
    const canAdd = el.google!.target !== null;
    body = (
      <>
        <p className="text-xs text-slate-600">
          {tr("Showing")}{" "}{link!.mine ? tr("from your Google account") : tr("from {by}'s Google account", { by: link!.by })}{tr(". Everyone who can open this board sees these events.")}
        </p>
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {link!.calendars.map((c) => (
            <li key={c.id} className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-700">
              <span className="h-2 w-2 rounded-full" style={{ background: c.color || "#1a73e8" }} />{c.name}
            </li>
          ))}
        </ul>
        {link!.broken && (
          <p className="mt-2 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
            {link!.mine ? tr("Your Google Calendar connection expired, so its events can't show.") : tr("{by}'s Google Calendar connection expired. They can connect it again from this panel.", { by: link!.by })}
            {link!.mine && <button className="ml-1 font-medium underline" onClick={connect}>{tr("Connect again")}</button>}
          </p>
        )}
        {canEdit && (
          <>
            {canAdd ? (
              <label className="mt-2 flex items-start gap-2 text-xs text-slate-700">
                <input type="checkbox" className="mt-0.5" checked={!!el.google!.push}
                  onChange={(e) => api.update(el.id, { google: { ...el.google!, push: e.target.checked } } as Partial<BoardElement>)} />
                <span>{trj("Add the notes and task cards on its days to {calendar}, as all-day events", { calendar: <b className="font-medium">{link!.calendarName}</b> })}
                  {link!.mine ? " " + tr("(kept up to date while you have the board open)") : ""}</span>
              </label>
            ) : (
              <p className="mt-2 text-xs text-slate-500">{tr("Notes and task cards aren't added to Google Calendar.")}</p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {link!.mine && (
                <button className={btn} disabled={!!busy} onClick={() => { setPick(null); setEditing(true); }}>{tr("Change calendars")}</button>
              )}
              {el.google!.push && canAdd && (
                <button className={btn} disabled={!!busy || !waiting || link!.broken} onClick={syncNow}>
                  {busy === "sync" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                  {waiting ? trn(waiting, "Add {n} change now", "Add {n} changes now") : tr("Up to date")}
                </button>
              )}
              <button className={btn} disabled={!!busy} onClick={unlink}><Unlink size={13} />{" "}{tr("Stop showing it")}</button>
            </div>
          </>
        )}
      </>
    );
  } else if (!signedIn) {
    body = <p className="text-xs text-slate-500">{tr("Sign in to show a Google calendar here.")}</p>;
  } else if (!canEdit) {
    body = <p className="text-xs text-slate-500">{tr("An editor of this board can show a Google calendar here.")}</p>;
  } else if (!cals) {
    body = <p className="text-xs text-slate-500">{tr("Checking Google Calendar…")}</p>;
  } else if (!cals.available) {
    body = <p className="text-xs text-slate-500">{tr("Google Calendar isn't set up on this server yet. The site's admin needs to turn on the Google Calendar API for its Google sign-in client.")}</p>;
  } else if (!cals.connected) {
    body = (
      <>
        <p className="text-xs text-slate-600">{cals.expired ? tr("Your Google Calendar connection expired.") : tr("Show the events of one of your Google calendars on this calendar, and add its notes and task cards to it.")}</p>
        <button className={`${primary} mt-2`} disabled={!!busy} onClick={connect}>
          {busy === "connect" ? <Loader2 size={13} className="animate-spin" /> : null}{" "}{tr("Connect Google Calendar")}
        </button>
      </>
    );
  } else {
    body = (
      <>
        {picker}
        <p className="mt-1.5 text-[11px] text-slate-400">{tr("Connected as")}{" "}{cals.email ?? tr("your Google account")}.</p>
      </>
    );
  }

  return (
    <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-3">
      <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-slate-800"><GoogleMark />{" "}{tr("Google Calendar")}</div>
      {body}
      {note && <p className={`mt-2 text-xs ${note.bad ? "text-rose-600" : "text-slate-600"}`}>{note.text}</p>}
    </div>
  );
}
