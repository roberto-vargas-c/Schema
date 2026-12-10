import { NextResponse } from "next/server";
import { currentUser } from "@/lib/session";
import { APP_URL } from "@/lib/mail";
import { beginGoogleCalendarConnect, googleCalendarOAuth, GCAL_CALLBACK_PATH, GCAL_FLOW_COOKIE } from "@/lib/googleCalendar";

/** Starts "Connect Google Calendar", or "Connect Google Drive" with ?for=drive. ?popup=1 when opened in a small window that closes itself afterwards. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const rawNext = u.searchParams.get("next") ?? "/w";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") && !rawNext.startsWith("/\\") ? rawNext : "/w";
  const user = await currentUser();
  if (!user) return NextResponse.redirect(`${APP_URL()}/login?next=${encodeURIComponent(next)}`);
  if (!googleCalendarOAuth()) return new NextResponse("Google Calendar isn't set up on this server (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).", { status: 501 });
  const { url, cookie } = await beginGoogleCalendarConnect(user.id, u.searchParams.get("popup") === "1", next, user.email ?? undefined, u.searchParams.get("for") === "drive" ? "drive" : "calendar");
  const res = NextResponse.redirect(url);
  res.cookies.set(GCAL_FLOW_COOKIE, cookie, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: GCAL_CALLBACK_PATH, maxAge: 900,
  });
  return res;
}
