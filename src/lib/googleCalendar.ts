import "server-only";
import { randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { db } from "./db";
import { APP_URL } from "./mail";
import { open, seal } from "./auth/secretBox";

// "Connect Google Calendar" and "Connect Google Drive": Google's OAuth 2.0 authorization code flow with offline access, so a calendar on a board can show
// the events of one of its linker's Google calendars to everyone who opens the board, and add notes and task cards to it.
// It uses the same Google OAuth client as Google sign-in (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET); that client needs the
// Google Calendar API turned on and <APP_URL>/api/google-calendar/callback as a redirect URI.
// GOOGLE_OAUTH_URL / GOOGLE_TOKEN_URL / GOOGLE_CALENDAR_API / GOOGLE_USERINFO_URL only exist so tests can point this at a local stand-in.
const AUTHORIZE_URL = process.env.GOOGLE_OAUTH_URL ?? "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = process.env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const CALENDAR_API = process.env.GOOGLE_CALENDAR_API ?? "https://www.googleapis.com/calendar/v3";
const USERINFO_URL = process.env.GOOGLE_USERINFO_URL ?? "https://openidconnect.googleapis.com/v1/userinfo";

/**
 * One Google connection per person, asked for bit by bit: a board calendar asks for the calendar scopes, the Google Drive
 * picker for the Drive one, and Google adds each to what was granted before (include_granted_scopes).
 * Calendar: read the list of calendars, and read and write events (not calendar settings or sharing).
 * Drive: `drive.file` only, which covers the files a person picks in Google's own picker and nothing else in their Drive. It is
 * a "non-sensitive" scope; reading or listing the whole Drive (drive.readonly, drive.metadata.readonly) is "restricted" and
 * would put the app through Google's yearly security assessment.
 */
export type GooglePurpose = "calendar" | "drive";
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const SCOPES: Record<GooglePurpose, string[]> = {
  calendar: ["openid", "email", "https://www.googleapis.com/auth/calendar.calendarlist.readonly", CALENDAR_SCOPE],
  drive: ["openid", "email", DRIVE_SCOPE],
};
/** What a connection may do. One made before Drive was offered has no list of scopes: it has the calendar ones. */
export function grants(scopes: string | null | undefined, purpose: GooglePurpose) {
  if (scopes == null) return purpose === "calendar";
  return scopes.split(/\s+/).includes(purpose === "calendar" ? CALENDAR_SCOPE : DRIVE_SCOPE);
}

export const GCAL_CALLBACK_PATH = "/api/google-calendar/callback";
export const GCAL_FLOW_COOKIE = "schema_gcal_oauth";
export const gcalRedirectUrl = () => `${APP_URL()}${GCAL_CALLBACK_PATH}`;

export function googleCalendarOAuth() {
  const clientId = process.env.GOOGLE_CLIENT_ID, clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export class GoogleCalendarError extends Error {
  constructor(msg: string, public status = 502, public needsConnect = false) { super(msg); }
}

const flowKey = () => new TextEncoder().encode(`gcal-oauth-state:${process.env.AUTH_SECRET}`);
export type GcalFlow = { state: string; userId: string; popup: boolean; next: string; purpose?: GooglePurpose };

export async function beginGoogleCalendarConnect(userId: string, popup: boolean, next: string, loginHint?: string, purpose: GooglePurpose = "calendar") {
  const o = googleCalendarOAuth();
  if (!o) throw new GoogleCalendarError("Google Calendar isn't set up on this server", 501);
  const flow: GcalFlow = { state: randomBytes(16).toString("base64url"), userId, popup, next, purpose };
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    response_type: "code", client_id: o.clientId, redirect_uri: gcalRedirectUrl(), scope: SCOPES[purpose].join(" "), state: flow.state,
    // A refresh token, so events keep showing after the hour an access token lasts.
    access_type: "offline", prompt: "consent", include_granted_scopes: "true",
    ...(loginHint ? { login_hint: loginHint } : {}),
  }).toString();
  const cookie = await new SignJWT({ ...flow }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("15m").sign(flowKey());
  return { url: url.toString(), cookie };
}

export async function readGcalFlow(cookie: string | undefined): Promise<GcalFlow | null> {
  if (!cookie) return null;
  try { return (await jwtVerify(cookie, flowKey())).payload as unknown as GcalFlow; } catch { return null; }
}

type TokenResponse = { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string };

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const o = googleCalendarOAuth();
  if (!o) throw new GoogleCalendarError("Google Calendar isn't set up on this server", 501);
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ ...params, client_id: o.clientId, client_secret: o.clientSecret }),
    signal: AbortSignal.timeout(10000),
  });
  const j = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || !j.access_token) throw new GoogleCalendarError(j.error_description ?? j.error ?? `Google answered ${res.status}`, res.status >= 500 ? 502 : 400);
  return j;
}

const expiry = (t: TokenResponse) => (t.expires_in ? new Date(Date.now() + t.expires_in * 1000) : null);

/** Finishes the sign-in: trades the code for tokens and saves them for this person. */
export async function finishGoogleCalendarConnect(userId: string, code: string, purpose: GooglePurpose = "calendar") {
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: gcalRedirectUrl() });
  // People can untick a permission on Google's consent page.
  if (t.scope && !grants(t.scope, purpose)) {
    throw new GoogleCalendarError(purpose === "drive" ? "Google didn't give access to the files you pick. Try again and allow it"
      : "Google didn't give access to your calendar. Try again and allow it", 400);
  }
  let email: string | null = null;
  try {
    const res = await fetch(USERINFO_URL, { headers: { authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(8000) });
    if (res.ok) email = ((await res.json()) as { email?: string }).email?.slice(0, 200) ?? null;
  } catch { /* the address is only shown to the person */ }
  const prev = await db.googleCalendarConnection.findUnique({ where: { userId } });
  const data = {
    email, accessTokenEnc: seal(t.access_token!), expiresAt: expiry(t),
    // Google lists everything granted so far, earlier consents included.
    scopes: t.scope?.slice(0, 2000) ?? prev?.scopes ?? SCOPES[purpose].join(" "),
    // Google sends a refresh token only on the first consent of a grant; keep the one we have otherwise.
    refreshTokenEnc: t.refresh_token ? seal(t.refresh_token) : prev?.refreshTokenEnc ?? null,
  };
  await db.googleCalendarConnection.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return { email };
}

type Conn = { id: string; accessTokenEnc: string; refreshTokenEnc: string | null; expiresAt: Date | null };

async function refresh(c: Conn): Promise<string | null> {
  if (!c.refreshTokenEnc) return null;
  try {
    const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: open(c.refreshTokenEnc) });
    await db.googleCalendarConnection.update({
      where: { id: c.id },
      data: { accessTokenEnc: seal(t.access_token!), refreshTokenEnc: t.refresh_token ? seal(t.refresh_token) : c.refreshTokenEnc, expiresAt: expiry(t) },
    });
    return t.access_token!;
  } catch {
    return null;
  }
}

/** A usable access token for this person, refreshed first when it's about to expire. */
async function tokenFor(userId: string): Promise<{ token: string; conn: Conn }> {
  const c = await db.googleCalendarConnection.findUnique({ where: { userId } });
  if (!c || !grants(c.scopes, "calendar")) throw new GoogleCalendarError("Connect Google Calendar first", 401, true);
  let token: string | null = null;
  if (c.expiresAt && c.expiresAt.getTime() < Date.now() + 60_000) token = await refresh(c);
  else { try { token = open(c.accessTokenEnc); } catch { token = null; } }
  if (!token) token = await refresh(c);
  if (!token) throw new GoogleCalendarError("The Google Calendar connection expired. Connect it again", 401, true);
  return { token, conn: c };
}

/** Calls the Calendar API as this person, refreshing the token once if Google says it expired. */
async function api<T>(userId: string, path: string, init: RequestInit = {}): Promise<T> {
  let { token, conn } = await tokenFor(userId);
  const call = (t: string) => fetch(`${CALENDAR_API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${t}`, accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
    signal: AbortSignal.timeout(15000),
  });
  let res = await call(token);
  if (res.status === 401) {
    const t = await refresh(conn);
    if (!t) throw new GoogleCalendarError("The Google Calendar connection expired. Connect it again", 401, true);
    token = t;
    res = await call(token);
  }
  if (res.status === 204) return undefined as T;
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (j as { error?: { message?: string } }).error?.message;
    if (res.status === 403 || res.status === 401) throw new GoogleCalendarError(msg ?? "Google Calendar refused this", 403, res.status === 401);
    if (res.status === 404) throw new GoogleCalendarError("Google couldn't find that calendar", 404);
    if (res.status === 429) throw new GoogleCalendarError("Google Calendar is busy. Try again in a minute", 429);
    throw new GoogleCalendarError(msg ?? `Google Calendar answered ${res.status}`);
  }
  return j as T;
}

/** The person's Google connection, if it covers calendars. */
export async function googleCalendarConnection(userId: string) {
  const c = await db.googleCalendarConnection.findUnique({ where: { userId }, select: { email: true, scopes: true } });
  return c && grants(c.scopes, "calendar") ? { email: c.email } : null;
}

/** The person's Google connection, if it covers the files they pick from Google Drive. */
export async function googleDriveConnection(userId: string) {
  const c = await db.googleCalendarConnection.findUnique({ where: { userId }, select: { email: true, scopes: true } });
  return c && grants(c.scopes, "drive") ? { email: c.email } : null;
}

/** A Google access token for this person that covers Drive's picked files, with when it stops working. */
export async function googleDriveToken(userId: string): Promise<{ token: string; expiresAt: Date | null }> {
  const c = await db.googleCalendarConnection.findUnique({ where: { userId } });
  if (!c || !grants(c.scopes, "drive")) throw new GoogleCalendarError("Connect Google Drive first", 401, true);
  // The picker in the browser keeps it for a while: hand out one with at least ten minutes left.
  let token: string | null = null;
  if (c.expiresAt && c.expiresAt.getTime() > Date.now() + 10 * 60_000) { try { token = open(c.accessTokenEnc); } catch { token = null; } }
  if (token) return { token, expiresAt: c.expiresAt };
  token = await refresh(c);
  if (!token) throw new GoogleCalendarError("The Google connection expired. Connect it again", 401, true);
  const fresh = await db.googleCalendarConnection.findUnique({ where: { userId }, select: { expiresAt: true } });
  return { token, expiresAt: fresh?.expiresAt ?? null };
}

export type GoogleCalendarSummary = { id: string; name: string; color?: string; primary: boolean; canWrite: boolean };

/** The person's calendars, their own first. */
export async function listGoogleCalendars(userId: string): Promise<GoogleCalendarSummary[]> {
  type Item = { id: string; summary?: string; summaryOverride?: string; backgroundColor?: string; primary?: boolean; accessRole?: string; hidden?: boolean };
  const out: GoogleCalendarSummary[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < 5; i++) {
    const q = new URLSearchParams({ maxResults: "250", ...(pageToken ? { pageToken } : {}) });
    const page = await api<{ items?: Item[]; nextPageToken?: string }>(userId, `/users/me/calendarList?${q}`);
    for (const c of page.items ?? []) {
      if (c.hidden) continue;
      out.push({
        id: c.id, name: (c.summaryOverride || c.summary || c.id).slice(0, 120), color: c.backgroundColor, primary: !!c.primary,
        canWrite: c.accessRole === "owner" || c.accessRole === "writer",
      });
    }
    pageToken = page.nextPageToken;
    if (!pageToken) break;
  }
  return out.sort((a, b) => Number(b.primary) - Number(a.primary) || Number(b.canWrite) - Number(a.canWrite) || a.name.localeCompare(b.name));
}

export async function disconnectGoogleCalendar(userId: string) {
  const c = await db.googleCalendarConnection.findUnique({ where: { userId } });
  if (!c) return false;
  await db.googleCalendarConnection.delete({ where: { id: c.id } });
  // Calendars on boards that read this account stop showing its events.
  await db.boardGoogleCalendar.deleteMany({ where: { userId } });
  try {
    // Best effort: also revoke the grant at Google.
    const token = c.refreshTokenEnc ? open(c.refreshTokenEnc) : open(c.accessTokenEnc);
    await fetch(`${REVOKE_URL}?token=${encodeURIComponent(token)}`, { method: "POST", signal: AbortSignal.timeout(5000) });
  } catch { /* already removed here */ }
  return true;
}

/** An event as a board calendar shows it: all-day events by their dates, timed ones by their day and start time. */
export type CalendarEvent = {
  id: string; title: string; start: string; end: string; allDay: boolean; time?: string; link?: string;
  /** Set on events that Schema added from a board item: the item's id. */
  item?: string;
};

type GEvent = {
  id: string; status?: string; summary?: string; htmlLink?: string;
  start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string };
  extendedProperties?: { private?: Record<string, string> };
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Events of a calendar between two days (inclusive, yyyy-mm-dd), read as the person who linked it. `tz` is the viewer's time
 * zone, so timed events fall on the day and hour they see.
 */
export async function listEvents(userId: string, calendarId: string, from: string, to: string, tz: string): Promise<CalendarEvent[]> {
  if (!DAY.test(from) || !DAY.test(to)) throw new GoogleCalendarError("Bad dates", 400);
  const out: CalendarEvent[] = [];
  let pageToken: string | undefined;
  // A day early and late, so the viewer's time zone can't cut an event off the ends.
  const pad = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString();
  for (let i = 0; i < 4; i++) {
    const q = new URLSearchParams({
      timeMin: pad(from, -1), timeMax: pad(to, 2), singleEvents: "true", orderBy: "startTime", maxResults: "500", timeZone: tz,
      ...(pageToken ? { pageToken } : {}),
    });
    const page = await api<{ items?: GEvent[]; nextPageToken?: string }>(userId, `/calendars/${encodeURIComponent(calendarId)}/events?${q}`);
    for (const e of page.items ?? []) {
      if (e.status === "cancelled" || !e.start) continue;
      const allDay = !!e.start.date;
      const start = allDay ? e.start.date! : localDay(e.start.dateTime!, tz);
      // An all-day event's end date is the day after it ends.
      const end = allDay ? addDay(e.end?.date ?? e.start.date!, -1) : localDay(e.end?.dateTime ?? e.start.dateTime!, tz);
      if (end < from || start > to) continue;
      out.push({
        id: e.id, title: (e.summary || "(No title)").slice(0, 200), start, end: end < start ? start : end, allDay,
        ...(allDay ? {} : { time: localTime(e.start.dateTime!, tz) }),
        ...(e.htmlLink?.startsWith("https://www.google.com/calendar/") || e.htmlLink?.startsWith("https://calendar.google.com/") ? { link: e.htmlLink } : {}),
        ...(e.extendedProperties?.private?.schemaItem ? { item: e.extendedProperties.private.schemaItem } : {}),
      });
    }
    pageToken = page.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

function addDay(d: string, n: number) {
  return new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}
function localDay(iso: string, tz: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${g("year")}-${g("month")}-${g("day")}`;
}
function localTime(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}
export function validTimeZone(tz: string | null | undefined) {
  if (!tz) return "UTC";
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); return tz; } catch { return "UTC"; }
}

/**
 * Puts a board item in the calendar as an all-day event on its day: creates it, or moves and renames the one added before.
 * Answers with the event's id.
 */
export async function upsertItemEvent(userId: string, calendarId: string, item: { id: string; title: string; date: string; eventId?: string; boardUrl: string }) {
  if (!DAY.test(item.date)) throw new GoogleCalendarError("Bad date", 400);
  const body = {
    summary: item.title.slice(0, 300) || "Untitled",
    description: `From a Schema board: ${item.boardUrl}`,
    start: { date: item.date }, end: { date: addDay(item.date, 1) },
    transparency: "transparent",
    extendedProperties: { private: { schemaItem: item.id } },
    source: { title: "Schema board", url: item.boardUrl },
  };
  const cal = `/calendars/${encodeURIComponent(calendarId)}/events`;
  if (item.eventId) {
    try {
      const e = await api<GEvent>(userId, `${cal}/${encodeURIComponent(item.eventId)}`, { method: "PATCH", body: JSON.stringify(body) });
      return e.id;
    } catch (err) {
      // Deleted in Google Calendar meanwhile: add it again.
      if (!(err instanceof GoogleCalendarError) || err.status !== 404) throw err;
    }
  }
  const e = await api<GEvent>(userId, cal, { method: "POST", body: JSON.stringify(body) });
  return e.id;
}

/** Takes an item's event out of the calendar (it left its day, or was deleted). */
export async function deleteItemEvent(userId: string, calendarId: string, eventId: string) {
  try {
    await api(userId, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, { method: "DELETE" });
  } catch (err) {
    if (err instanceof GoogleCalendarError && (err.status === 404 || err.message.includes("deleted"))) return;
    throw err;
  }
}
