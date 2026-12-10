import "server-only";
import { googleCalendarOAuth, googleDriveToken, GoogleCalendarError } from "./googleCalendar";
import { cellsFromValues, cleanRange, isCellRange, quoteSheet, SHEET_TABLE_MAX } from "./board/googleFiles";

// Google Drive on boards. People pick files in Google's own picker (in their browser, with a short-lived token from here), which
// is also what lets Schema read those files' names and, for a spreadsheet, a range of cells. Files themselves are never fetched
// here: the board shows them in a frame that Google serves straight to each person's browser.
// GOOGLE_DRIVE_API / GOOGLE_SHEETS_API only exist so tests can point this at a local stand-in.
const DRIVE_API = process.env.GOOGLE_DRIVE_API ?? "https://www.googleapis.com/drive/v3";
const SHEETS_API = process.env.GOOGLE_SHEETS_API ?? "https://sheets.googleapis.com/v4";

export class GoogleDriveError extends Error {
  /** `notPicked`: Google says the file doesn't exist for this app, which is also what it says about a file the person can open but hasn't picked yet. */
  constructor(msg: string, public status = 502, public notPicked = false) { super(msg); }
}

/**
 * What the picker in the browser needs: an access token of the person's, the Cloud project's number (so picking a file lets
 * this app read it), and the browser API key if one is set (GOOGLE_PICKER_API_KEY).
 */
export async function pickerSetup(userId: string) {
  const o = googleCalendarOAuth();
  if (!o) throw new GoogleCalendarError("Google isn't set up on this server", 501);
  const { token, expiresAt } = await googleDriveToken(userId);
  // A Google OAuth client id starts with its project's number.
  const appId = process.env.GOOGLE_CLOUD_PROJECT_NUMBER ?? /^(\d{6,})-/.exec(o.clientId)?.[1] ?? null;
  return { token, expiresAt: expiresAt?.toISOString() ?? null, appId, apiKey: process.env.GOOGLE_PICKER_API_KEY ?? null };
}

async function get<T>(userId: string, url: string): Promise<T> {
  const { token } = await googleDriveToken(userId);
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}`, accept: "application/json" }, signal: AbortSignal.timeout(15000) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (j as { error?: { message?: string } }).error?.message;
    if (res.status === 404) throw new GoogleDriveError("Pick this file from Google Drive first, so Schema may read it", 404, true);
    if (res.status === 401) throw new GoogleCalendarError("The Google connection expired. Connect it again", 401, true);
    if (res.status === 403 && /has not been used|is disabled|not enabled/i.test(msg ?? "")) throw new GoogleDriveError("This Google API isn't turned on for this server yet", 501);
    if (res.status === 403) throw new GoogleDriveError("Google refused this", 403);
    if (res.status === 429) throw new GoogleDriveError("Google is busy. Try again in a minute", 429);
    if (res.status === 400) throw new GoogleDriveError("Google couldn't read that range", 400);
    throw new GoogleDriveError(`Google answered ${res.status}`);
  }
  return j as T;
}

const FILE_ID = /^[A-Za-z0-9_-]{10,200}$/;

/** A file's name and kind, if this person has picked it (or made it) with Schema. */
export async function driveFile(userId: string, id: string, resourceKey?: string) {
  if (!FILE_ID.test(id)) throw new GoogleDriveError("That isn't a Google file", 400);
  const q = new URLSearchParams({ fields: "id,name,mimeType", supportsAllDrives: "true" });
  const { token } = await googleDriveToken(userId);
  const res = await fetch(`${DRIVE_API}/files/${id}?${q}`, {
    headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(resourceKey ? { "X-Goog-Drive-Resource-Keys": `${id}/${resourceKey}` } : {}) },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new GoogleDriveError("Pick this file from Google Drive first, so Schema may read it", res.status === 404 ? 404 : 502, res.status === 404);
  const j = (await res.json()) as { name?: string; mimeType?: string };
  return { name: (j.name ?? "").slice(0, 200), mimeType: j.mimeType ?? "" };
}

/**
 * A range of a spreadsheet as text cells, as the person sees them (formatted). `range` may be cells ("A1:D20"), a tab with cells
 * ("Costs!A1:D20"), a tab's name, or empty for the tab `gid` (the first tab without one). At most 60 rows by 20 columns.
 */
export async function sheetRange(userId: string, id: string, rawRange: string, gid?: string) {
  if (!FILE_ID.test(id)) throw new GoogleDriveError("That isn't a Google spreadsheet", 400);
  const typed = cleanRange(rawRange);
  if (typed === null) throw new GoogleDriveError("That doesn't look like a range. Try A1:D20 or Sheet1!A1:D20", 400);
  type Meta = { properties?: { title?: string }; sheets?: { properties?: { sheetId?: number; title?: string } }[] };
  const meta = await get<Meta>(userId, `${SHEETS_API}/spreadsheets/${id}?fields=${encodeURIComponent("properties.title,sheets.properties(sheetId,title)")}`);
  const tabs = (meta.sheets ?? []).map((s) => ({ gid: String(s.properties?.sheetId ?? ""), title: s.properties?.title ?? "" })).filter((s) => s.title);
  if (!tabs.length) throw new GoogleDriveError("That spreadsheet has no tabs", 400);
  const tab = tabs.find((t) => t.gid === gid) ?? tabs[0];
  const whole = `A1:${columnName(SHEET_TABLE_MAX.cols + 1)}${SHEET_TABLE_MAX.rows + 1}`;
  // Cells without a tab are read from the tab the link pointed at; a bare word is a tab's name.
  const range = !typed ? `${quoteSheet(tab.title)}!${whole}`
    : typed.includes("!") ? typed
    : isCellRange(typed) && !tabs.some((t) => t.title === typed) ? `${quoteSheet(tab.title)}!${typed}`
    : `${quoteSheet(typed.replace(/^'(.*)'$/, "$1"))}!${whole}`;
  const q = new URLSearchParams({ valueRenderOption: "FORMATTED_VALUE", majorDimension: "ROWS" });
  const v = await get<{ range?: string; values?: unknown }>(userId, `${SHEETS_API}/spreadsheets/${id}/values/${encodeURIComponent(range)}?${q}`);
  const { cells, cut } = cellsFromValues(v.values);
  return { title: (meta.properties?.title ?? "").slice(0, 200), range: typed ? range : quoteSheet(tab.title), cells, cut };
}

/** 1 → A, 27 → AA. */
function columnName(n: number) {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
