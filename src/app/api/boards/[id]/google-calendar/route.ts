import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";
import { googleCalendarConnection, GoogleCalendarError, listEvents, listGoogleCalendars, validTimeZone } from "@/lib/googleCalendar";

// A calendar on a board can show one Google calendar: the one an editor picked from their own connected Google account.
// Everyone who can open the board sees its events (read here with the linker's account); nobody else's account is used.

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const noStore = { "cache-control": "no-store" };
const errorOf = (e: unknown) => {
  if (e instanceof GoogleCalendarError) return NextResponse.json({ error: e.message, needsConnect: e.needsConnect }, { status: e.status });
  console.error("[google-calendar]", e);
  return NextResponse.json({ error: "Google Calendar failed" }, { status: 502 });
};

/** The Google calendar a board calendar shows (?el=), and its events from ?from= to ?to= (yyyy-mm-dd) in the viewer's ?tz=. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = new URL(req.url);
  const r = await boardAndAccess(id, u.searchParams.get("share"));
  if (!r?.access.canView) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const el = u.searchParams.get("el") ?? "";
  const link = await db.boardGoogleCalendar.findUnique({ where: { boardId_elementId: { boardId: id, elementId: el } }, include: { user: { select: { name: true } } } });
  if (!link) return NextResponse.json({ link: null, events: [] }, { headers: noStore });
  const info = { calendarName: link.calendarName, by: link.user.name, mine: r.user?.id === link.userId };
  const from = u.searchParams.get("from") ?? "", to = u.searchParams.get("to") ?? "";
  if (!DAY.test(from) || !DAY.test(to) || to < from || Date.parse(to) - Date.parse(from) > 62 * 86400000) {
    return NextResponse.json({ link: info, events: [] }, { headers: noStore });
  }
  try {
    const events = await listEvents(link.userId, link.calendarId, from, to, validTimeZone(u.searchParams.get("tz")));
    return NextResponse.json({ link: info, events }, { headers: noStore });
  } catch (e) {
    // The linker's connection is gone: say so to everyone, and how to fix it to the linker.
    if (e instanceof GoogleCalendarError && e.needsConnect) return NextResponse.json({ link: { ...info, broken: true }, events: [] }, { headers: noStore });
    return errorOf(e);
  }
}

const linkBody = z.object({ elementId: z.string().min(1).max(64), calendarId: z.string().min(1).max(300) });

/** Shows one of the signed-in editor's Google calendars on a board calendar. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ error: "Only editors can connect a calendar" }, { status: 403 });
  const parsed = linkBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  if (!(await googleCalendarConnection(r.user.id))) return NextResponse.json({ error: "Connect Google Calendar first", needsConnect: true }, { status: 401 });
  try {
    // Only a calendar in the editor's own list.
    const cal = (await listGoogleCalendars(r.user.id)).find((c) => c.id === parsed.data.calendarId);
    if (!cal) return NextResponse.json({ error: "That calendar isn't in your Google account" }, { status: 404 });
    const data = { userId: r.user.id, calendarId: cal.id, calendarName: cal.name };
    await db.boardGoogleCalendar.upsert({
      where: { boardId_elementId: { boardId: id, elementId: parsed.data.elementId } },
      create: { boardId: id, elementId: parsed.data.elementId, ...data }, update: data,
    });
    return NextResponse.json({ ok: true, calendarName: cal.name, canWrite: cal.canWrite });
  } catch (e) {
    return errorOf(e);
  }
}

/** Stops showing a Google calendar on a board calendar (?el=). Events already added from the board stay in Google Calendar. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = new URL(req.url);
  const r = await boardAndAccess(id, u.searchParams.get("share"));
  if (!r?.access.canEdit) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  await db.boardGoogleCalendar.deleteMany({ where: { boardId: id, elementId: u.searchParams.get("el") ?? "" } });
  return NextResponse.json({ ok: true });
}
