import { NextResponse } from "next/server";
import { currentUser } from "@/lib/session";
import { GoogleCalendarError } from "@/lib/googleCalendar";
import { driveFile, GoogleDriveError } from "@/lib/googleDrive";

/** The name and kind of a Google Drive file (?id=) this person has picked with Schema; 404 for any other file. */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const u = new URL(req.url);
  try {
    const f = await driveFile(user.id, u.searchParams.get("id") ?? "", u.searchParams.get("resourcekey") ?? undefined);
    return NextResponse.json(f, { headers: { "cache-control": "private, max-age=60" } });
  } catch (e) {
    if (e instanceof GoogleDriveError) return NextResponse.json({ error: e.message, notPicked: e.notPicked }, { status: e.status });
    if (e instanceof GoogleCalendarError) return NextResponse.json({ error: e.message, needsConnect: e.needsConnect }, { status: e.status });
    console.error("[google-drive] file", e);
    return NextResponse.json({ error: "Couldn't reach Google" }, { status: 502 });
  }
}
