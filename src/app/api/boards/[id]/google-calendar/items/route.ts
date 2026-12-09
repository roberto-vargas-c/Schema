import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";
import { APP_URL } from "@/lib/mail";
import { deleteItemEvent, GoogleCalendarError, upsertItemEvent } from "@/lib/googleCalendar";

const body = z.object({
  elementId: z.string().min(1).max(64),
  /** Items to put in (or move in) the Google calendar as all-day events. */
  put: z.array(z.object({
    id: z.string().min(1).max(64), title: z.string().max(500), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), eventId: z.string().max(1024).optional(),
  })).max(100).default([]),
  /** Events to take out (their items left their day or were deleted). */
  remove: z.array(z.string().max(1024)).max(100).default([]),
});

/**
 * Adds a board calendar's notes and task cards to the Google calendar it shows, as all-day events, with the linker's account.
 * Answers with each item's event id, kept on the item so later changes move the same event.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit) return NextResponse.json({ error: "Only editors can add to Google Calendar" }, { status: 403 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const link = await db.boardGoogleCalendar.findUnique({ where: { boardId_elementId: { boardId: id, elementId: parsed.data.elementId } } });
  if (!link) return NextResponse.json({ error: "This calendar isn't connected to Google Calendar" }, { status: 404 });
  const boardUrl = `${APP_URL()}/board/${id}`;
  const events: Record<string, string> = {};
  const failed: string[] = [];
  let firstError: GoogleCalendarError | null = null;
  for (const it of parsed.data.put) {
    try {
      events[it.id] = await upsertItemEvent(link.userId, link.calendarId, { ...it, boardUrl });
    } catch (e) {
      failed.push(it.id);
      if (e instanceof GoogleCalendarError) { firstError ??= e; if (e.needsConnect || e.status === 403) break; }
    }
  }
  for (const ev of parsed.data.remove) {
    try { await deleteItemEvent(link.userId, link.calendarId, ev); } catch (e) { if (e instanceof GoogleCalendarError) firstError ??= e; }
  }
  return NextResponse.json({ events, failed, ...(firstError ? { error: firstError.message, needsConnect: firstError.needsConnect } : {}) });
}
