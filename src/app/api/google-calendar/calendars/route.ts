import { NextResponse } from "next/server";
import { currentUser } from "@/lib/session";
import { disconnectGoogleCalendar, googleCalendarConnection, googleCalendarOAuth, GoogleCalendarError, listGoogleCalendars } from "@/lib/googleCalendar";

/** Whether Google Calendar is set up here, whether this person connected it, and their calendars. */
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const headers = { "cache-control": "no-store" };
  if (!googleCalendarOAuth()) return NextResponse.json({ available: false, connected: false, calendars: [] }, { headers });
  const conn = await googleCalendarConnection(user.id);
  if (!conn) return NextResponse.json({ available: true, connected: false, calendars: [] }, { headers });
  try {
    return NextResponse.json({ available: true, connected: true, email: conn.email, calendars: await listGoogleCalendars(user.id) }, { headers });
  } catch (e) {
    if (e instanceof GoogleCalendarError && e.needsConnect) return NextResponse.json({ available: true, connected: false, expired: true, calendars: [] }, { headers });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Google Calendar failed" }, { status: 502 });
  }
}

/** Disconnects Google Calendar (calendars on boards that read it stop showing its events). */
export async function DELETE() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  await disconnectGoogleCalendar(user.id);
  return NextResponse.json({ ok: true });
}
