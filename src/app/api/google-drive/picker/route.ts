import { NextResponse } from "next/server";
import { currentUser } from "@/lib/session";
import { googleCalendarOAuth, googleDriveConnection, GoogleCalendarError } from "@/lib/googleCalendar";
import { pickerSetup } from "@/lib/googleDrive";

/**
 * Whether Google Drive is set up here and whether this person connected it, and if so what Google's file picker needs to open in
 * their browser: a short-lived access token of their own, the project number and the browser API key.
 */
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const headers = { "cache-control": "no-store" };
  if (!googleCalendarOAuth()) return NextResponse.json({ available: false, connected: false }, { headers });
  const conn = await googleDriveConnection(user.id);
  if (!conn) return NextResponse.json({ available: true, connected: false }, { headers });
  try {
    return NextResponse.json({ available: true, connected: true, email: conn.email, ...(await pickerSetup(user.id)) }, { headers });
  } catch (e) {
    if (e instanceof GoogleCalendarError && e.needsConnect) return NextResponse.json({ available: true, connected: false, expired: true }, { headers });
    console.error("[google-drive] picker", e);
    return NextResponse.json({ error: "Couldn't reach Google" }, { status: 502 });
  }
}
