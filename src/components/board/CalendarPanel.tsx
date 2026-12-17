"use client";

import { useEffect, useMemo, useState } from "react";
import { X, Crosshair, ChevronLeft, ChevronRight, CalendarDays, SquareKanban, ExternalLink } from "lucide-react";
import type { BoardElement, CalendarElement, CardElement } from "@/lib/board/types";
import { agenda, eventsByDay, inPeriod, itemLabel, periodLabel, periodStart as startFor, shortDay, stepPeriod, today, type GoogleEvent } from "@/lib/board/calendar";
import { CARD_STATUS } from "./ElementNode";
import { GoogleSection } from "./GoogleCalendarSection";
import type { GoogleLink } from "./googleCalendarClient";
import type { BoardApi } from "./useBoard";
import { tr } from "@/lib/i18n";

/**
 * Side panel for a calendar on the board: its days as an agenda (the items on each day and the task cards due), to step
 * through months or weeks and switch between them, and to jump to an item. Editors can name it and pick the first day of the week.
 */
export function CalendarPanel({ el, all, canEdit, signedIn, boardId, shareToken, api, google, onChange, onClose, onLocate, onShow }: {
  el: CalendarElement;
  all: BoardElement[];
  canEdit: boolean;
  signedIn: boolean;
  boardId: string;
  shareToken?: string | null;
  api: BoardApi;
  /** The Google calendar it shows (undefined until known), its events, and a way to fetch them again. */
  google: { link: GoogleLink | null | undefined; events: GoogleEvent[] | undefined; reload: () => void };
  /** Changes the calendar (and moves the items on its days to match). */
  onChange: (patch: Partial<CalendarElement>) => void;
  onClose: () => void;
  onLocate: () => void;
  /** Flies to an item and selects it. */
  onShow: (id: string) => void;
}) {
  const [title, setTitle] = useState(el.title ?? "");
  useEffect(() => setTitle(el.title ?? ""), [el.title]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const gByDay = useMemo(() => {
    const ids = new Set(all.map((e) => e.id));
    return eventsByDay(google.events, (x) => ids.has(x));
  }, [google.events, all]);
  const days = useMemo(() => agenda(el, all).map((d) => ({ ...d, google: gByDay.get(d.day) ?? [] })), [el, all, gByDay]);
  const now = today();
  const busy = days.filter((d) => d.items.length || d.due.length || d.google.length);
  const showsToday = inPeriod(el, now);
  const saveTitle = () => {
    const t = title.trim().slice(0, 80);
    if (t !== (el.title ?? "")) onChange({ title: t || undefined });
  };
  const { step, goToday, setView } = calendarActions(el, onChange);
  const seg = (on: boolean) => `rounded-md px-2.5 py-1 text-xs font-medium transition ${on ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`;

  return (
    <aside className="m-panel absolute bottom-3 left-3 right-3 top-16 z-30 flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl sm:left-auto sm:w-[min(420px,calc(100vw-24px))]"
      onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <div className="border-b border-slate-200 px-4 pb-3 pt-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><CalendarDays size={20} /></div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-lg font-semibold text-slate-900">{periodLabel(el)}</div>
            {canEdit ? (
              <input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle} placeholder={tr("Add a name (optional)")}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} aria-label={tr("Calendar name")}
                className="-ml-1 w-full rounded-md bg-transparent px-1 py-0.5 text-sm text-slate-600 outline-none placeholder:text-slate-400 hover:bg-slate-50 focus:bg-slate-100" />
            ) : el.title ? <div className="truncate text-sm text-slate-600">{el.title}</div> : null}
          </div>
          <div className="flex items-center gap-0.5">
            <button className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" title={tr("Show it on the board")} onClick={onLocate}><Crosshair size={17} /></button>
            <button className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" title={tr("Close (Esc)")} onClick={onClose}><X size={17} /></button>
          </div>
        </div>
        {canEdit && <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-slate-200">
            <button className="rounded-l-lg p-1.5 text-slate-600 hover:bg-slate-100" title={el.view === "week" ? tr("Previous week") : tr("Previous month")} onClick={() => step(-1)}><ChevronLeft size={17} /></button>
            <button className={`border-x border-slate-200 px-2.5 py-1 text-xs font-medium ${showsToday ? "text-slate-400" : "text-slate-700 hover:bg-slate-100"}`} onClick={goToday} disabled={showsToday}>{tr("Today")}</button>
            <button className="rounded-r-lg p-1.5 text-slate-600 hover:bg-slate-100" title={el.view === "week" ? tr("Next week") : tr("Next month")} onClick={() => step(1)}><ChevronRight size={17} /></button>
          </div>
          <div className="flex rounded-lg bg-slate-100 p-0.5">
            <button className={seg(el.view !== "week")} onClick={() => setView("month")}>{tr("Month")}</button>
            <button className={seg(el.view === "week")} onClick={() => setView("week")}>{tr("Week")}</button>
          </div>
          {canEdit && (
            <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-600">
              {tr("Week starts")}
              <select className="rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs" value={el.weekStart ?? 1}
                onChange={(e) => onChange({ weekStart: Number(e.target.value) === 0 ? 0 : 1 })}>
                <option value={1}>{tr("Monday")}</option>
                <option value={0}>{tr("Sunday")}</option>
              </select>
            </label>
          )}
        </div>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {!busy.length ? (
          <div className="mt-6 text-center text-sm text-slate-500">
            <p className="font-medium text-slate-700">{tr("Nothing on these days yet")}</p>
            <p className="mt-1">{canEdit ? tr("Drag sticky notes, task cards or pictures onto a day. A task card dropped on a day takes it as its due date, and cards due anywhere on the board show on their day.") : tr("Items put on its days and task cards due show here.")}</p>
          </div>
        ) : (
          <ol className="space-y-3">
            {busy.map((d) => (
              <li key={d.day}>
                <div className={`mb-1 text-xs font-semibold uppercase tracking-wide ${d.day === now ? "text-brand-700" : "text-slate-500"}`}>
                  {shortDay(d.day)}{d.day === now ? " " + tr("· Today") : ""}
                </div>
                <ul className="space-y-1">
                  {d.google.map((g) => (
                    <li key={`g-${g.id}`}>
                      <a href={g.link} target="_blank" rel="noopener noreferrer" title={tr("Open in Google Calendar")}
                        className="flex w-full items-center gap-2 rounded-lg border border-blue-100 bg-blue-50/60 px-2.5 py-1.5 text-left text-sm hover:bg-blue-50">
                        <span className="h-3.5 w-1 shrink-0 rounded-full" style={{ background: g.color || "#1a73e8" }} title={g.calendar} />
                        {g.time && <span className="shrink-0 tabular-nums text-xs text-slate-500">{g.time}</span>}
                        <span className="min-w-0 flex-1 truncate text-slate-800">{g.title}</span>
                        {g.link && <ExternalLink size={13} className="shrink-0 text-slate-400" />}
                      </a>
                    </li>
                  ))}
                  {d.items.map((e) => {
                    const card = e.type === "card" ? (e as CardElement) : null;
                    const st = card ? CARD_STATUS[card.status] ?? CARD_STATUS.todo : null;
                    return (
                      <li key={e.id}>
                        <button className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-left text-sm hover:border-slate-300 hover:bg-slate-50" onClick={() => onShow(e.id)}>
                          {card ? <SquareKanban size={15} className="shrink-0" style={{ color: st!.color }} />
                            : <span className="h-3.5 w-3.5 shrink-0 rounded-sm border border-black/10" style={{ background: e.type === "sticky" ? e.fill : "#e2e8f0" }} />}
                          <span className={`min-w-0 flex-1 truncate ${card?.status === "done" ? "text-slate-400 line-through" : "text-slate-800"}`}>{itemLabel(e)}</span>
                          {st && <span className="shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-medium" style={{ color: st.color, background: st.bg }}>{tr(st.label)}</span>}
                        </button>
                      </li>
                    );
                  })}
                  {d.due.map((c) => {
                    const st = CARD_STATUS[c.status] ?? CARD_STATUS.todo;
                    return (
                      <li key={c.id}>
                        <button className="flex w-full items-center gap-2 rounded-lg border border-dashed border-slate-300 px-2.5 py-1.5 text-left text-sm hover:bg-slate-50" onClick={() => onShow(c.id)}
                          title={tr("A task card due this day, elsewhere on the board")}>
                          <SquareKanban size={15} className="shrink-0" style={{ color: st.color }} />
                          <span className={`min-w-0 flex-1 truncate ${c.done ? "text-slate-400 line-through" : "text-slate-800"}`}>{c.text}</span>
                          <span className="shrink-0 text-[11px] text-slate-500">{tr("due")}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </div>
      <GoogleSection el={el} all={all} canEdit={canEdit} signedIn={signedIn} boardId={boardId} shareToken={shareToken} api={api}
        link={google.link} reload={google.reload} />
    </aside>
  );
}

/** Stepping a calendar, going back to today, and switching between month and week (a week is shorter: the calendar's height changes to suit). */
export function calendarActions(el: CalendarElement, onChange: (patch: Partial<CalendarElement>) => void) {
  return {
    step: (dir: number) => onChange({ start: stepPeriod(el, dir) }),
    goToday: () => onChange({ start: startFor(el.view, today(), el.weekStart) }),
    setView: (view: CalendarElement["view"]) => {
      if (view === el.view) return;
      // Keep showing today when it is on screen, else the first day shown.
      const anchor = inPeriod(el, today()) ? today() : el.start;
      const ratio = view === "week" ? 640 / 1400 : 1060 / 1400;
      onChange({ view, start: startFor(view, anchor, el.weekStart), height: Math.round(el.width * ratio) });
    },
  };
}
