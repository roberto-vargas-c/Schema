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
  const shown = shownOf(link);
  const info = { calendarName: link.calendarName, calendarId: link.calendarId, calendars: shown, by: link.user.name, mine: r.user?.id === link.userId };
  const from = u.searchParams.get("from") ?? "", to = u.searchParams.get("to") ?? "";
  if (!DAY.test(from) || !DAY.test(to) || to < from || Date.parse(to) - Date.parse(from) > 62 * 86400000) {
    return NextResponse.json({ link: info, events: [] }, { headers: noStore });
  }
  try {
    const tz = validTimeZone(u.searchParams.get("tz"));
    const events = [];
    let needsConnect = false;
    for (const [i, c] of shown.entries()) {
      try {
        // Ids are only unique within a calendar.
        for (const e of await listEvents(link.userId, c.id, from, to, tz)) events.push({ ...e, id: `${i}:${e.id}`, ...(c.color ? { color: c.color } : {}), calendar: c.name });
      } catch (e) {
        if (e instanceof GoogleCalendarError && e.needsConnect) { needsConnect = true; break; }
        // One calendar that can't be read (removed, unshared) doesn't hide the others.
        if (!(e instanceof GoogleCalendarError) || shown.length === 1) throw e;
      }
    }
    if (needsConnect) return NextResponse.json({ link: { ...info, broken: true }, events: [] }, { headers: noStore });
    return NextResponse.json({ link: info, events }, { headers: noStore });
  } catch (e) {
    // The linker's connection is gone: say so to everyone, and how to fix it to the linker.
    if (e instanceof GoogleCalendarError && e.needsConnect) return NextResponse.json({ link: { ...info, broken: true }, events: [] }, { headers: noStore });
    return errorOf(e);
  }
}

type Shown = { id: string; name: string; color?: string };
/** The calendars a link shows: its list, or just the one items go to (links made before several could be shown). */
function shownOf(link: { calendarId: string; calendarName: string | null; shown: unknown }): Shown[] {
  const list = Array.isArray(link.shown) ? (link.shown as Shown[]).filter((c) => c && typeof c.id === "string") : [];
  return list.length ? list : [{ id: link.calendarId, name: link.calendarName ?? link.calendarId }];
}

const linkBody = z.object({
  elementId: z.string().min(1).max(64),
  /** The calendars to show (up to 10). */
  calendarIds: z.array(z.string().min(1).max(300)).min(1).max(10),
  /** The one notes and task cards are added to (one of calendarIds, one the editor can write to); none for no adding. */
  targetId: z.string().min(1).max(300).nullable().optional(),
});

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
    const mine = await listGoogleCalendars(r.user.id);
    const picked = [...new Set(parsed.data.calendarIds)].map((id) => mine.find((c) => c.id === id));
    if (picked.some((c) => !c)) return NextResponse.json({ error: "That calendar isn't in your Google account" }, { status: 404 });
    const shown = picked.map((c) => ({ id: c!.id, name: c!.name, ...(c!.color ? { color: c!.color } : {}) }));
    const target = parsed.data.targetId ? mine.find((c) => c.id === parsed.data.targetId) : undefined;
    if (parsed.data.targetId && (!target || !target.canWrite)) return NextResponse.json({ error: "You can't add events to that calendar" }, { status: 400 });
    const cal = target ?? picked[0]!;
    const data = { userId: r.user.id, calendarId: cal.id, calendarName: cal.name, shown };
    await db.boardGoogleCalendar.upsert({
      where: { boardId_elementId: { boardId: id, elementId: parsed.data.elementId } },
      create: { boardId: id, elementId: parsed.data.elementId, ...data }, update: data,
    });
    return NextResponse.json({ ok: true, calendarName: cal.name, canWrite: !!target, calendars: shown });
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
