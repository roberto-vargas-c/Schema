import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { currentUser } from "@/lib/session";
import { APP_URL } from "@/lib/mail";
import { finishGoogleCalendarConnect, readGcalFlow, GoogleCalendarError, GCAL_CALLBACK_PATH, GCAL_FLOW_COOKIE } from "@/lib/googleCalendar";

/** Where Google sends people back after "Connect Google Calendar". Closes the popup, or returns to where they were. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const jar = await cookies();
  const flow = await readGcalFlow(jar.get(GCAL_FLOW_COOKIE)?.value);
  jar.delete({ name: GCAL_FLOW_COOKIE, path: GCAL_CALLBACK_PATH });
  const user = await currentUser();

  let result: { ok: true; email: string | null } | { ok: false; error: string };
  const code = u.searchParams.get("code");
  if (u.searchParams.get("error")) result = { ok: false, error: u.searchParams.get("error") === "access_denied" ? "Google sign-in was cancelled" : "Google sign-in failed" };
  else if (!flow || !code || u.searchParams.get("state") !== flow.state || !user || user.id !== flow.userId) result = { ok: false, error: "That Google sign-in expired. Try again" };
  else {
    try {
      const t = await finishGoogleCalendarConnect(user.id, code, flow.purpose === "drive" ? "drive" : "calendar");
      result = { ok: true, email: t.email };
    } catch (e) {
      console.error("[google-calendar] connect failed", e);
      result = { ok: false, error: e instanceof GoogleCalendarError && e.status === 400 ? e.message : "Google sign-in failed. Try again" };
    }
  }

  if (!flow?.popup) {
    const next = flow?.next ?? "/w";
    const sep = next.includes("?") ? "&" : "?";
    return NextResponse.redirect(`${APP_URL()}${next}${sep}gcal=${result.ok ? "connected" : encodeURIComponent(result.error)}`);
  }
  // Tell the board (which opened this window) and close. JSON-in-script is escaped so it can't break out.
  const msg = JSON.stringify({ type: "schema-gcal-connect", ...result }).replace(/</g, "\\u003c");
  const origin = JSON.stringify(APP_URL());
  const what = flow.purpose === "drive" ? "Google Drive" : "Google Calendar";
  const text = result.ok ? `${what} is connected. You can close this window.` : `Couldn't connect ${what}: ${result.error}`;
  const html = `<!doctype html><meta charset="utf-8"><title>Connect Google</title>
<body style="font:15px system-ui;padding:24px;color:#334155"><p id="t"></p>
<script>
var m = ${msg};
document.getElementById("t").textContent = ${JSON.stringify(text).replace(/</g, "\\u003c")};
try { if (window.opener) { window.opener.postMessage(m, ${origin}); window.close(); } } catch (e) {}
</script></body>`;
  return new NextResponse(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
