import { NextResponse } from "next/server";
import { currentUser } from "@/lib/session";
import { GoogleCalendarError } from "@/lib/googleCalendar";
import { GoogleDriveError, sheetRange } from "@/lib/googleDrive";

/**
 * A range (?range=, or the tab ?gid=) of a Google spreadsheet (?id=) as text cells, read with the signed-in person's own Google
 * connection, for a table on a board. At most 60 rows by 20 columns; nothing is stored here.
 */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const u = new URL(req.url);
  try {
    const r = await sheetRange(user.id, u.searchParams.get("id") ?? "", u.searchParams.get("range") ?? "", u.searchParams.get("gid") ?? undefined);
    return NextResponse.json(r, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof GoogleDriveError) return NextResponse.json({ error: e.message, notPicked: e.notPicked }, { status: e.status });
    if (e instanceof GoogleCalendarError) return NextResponse.json({ error: e.message, needsConnect: e.needsConnect }, { status: e.status });
    console.error("[google-drive] sheet", e);
    return NextResponse.json({ error: "Couldn't reach Google Sheets" }, { status: 502 });
  }
}
