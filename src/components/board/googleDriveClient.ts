"use client";

import { googleFileFromMime, googlePictureLike, type GoogleRef } from "@/lib/board/googleFiles";

/** Opens Google's sign-in in a small window; resolves when it reports back (or the window is closed). */
export function connectGoogleInPopup(purpose: "calendar" | "drive"): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const next = window.location.pathname + window.location.search;
    const q = `${purpose === "drive" ? "for=drive&" : ""}next=${encodeURIComponent(next)}`;
    const w = window.open(`/api/google-calendar/connect?popup=1&${q}`, "schema-gcal", "width=520,height=680");
    if (!w) { window.location.href = `/api/google-calendar/connect?${q}`; return; }
    let done = false;
    const finish = (r: { ok: boolean; error?: string }) => { if (done) return; done = true; window.removeEventListener("message", onMsg); window.clearInterval(poll); resolve(r); };
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.type !== "schema-gcal-connect") return;
      finish({ ok: !!e.data.ok, error: e.data.error });
    };
    window.addEventListener("message", onMsg);
    const poll = window.setInterval(() => { if (w.closed) finish({ ok: false }); }, 700);
  });
}

/** What /api/google-drive/picker answers. */
export type DriveSetup = {
  available: boolean; connected: boolean; expired?: boolean; email?: string | null;
  token?: string; expiresAt?: string | null; appId?: string | null; apiKey?: string | null; error?: string;
};

export async function driveSetup(): Promise<DriveSetup> {
  try {
    const res = await fetch("/api/google-drive/picker", { cache: "no-store" });
    const j = (await res.json().catch(() => ({}))) as DriveSetup;
    // Signed out (a visitor on a shared board): Drive can't be connected.
    if (res.status === 401) return { available: false, connected: false };
    if (!res.ok) return { available: true, connected: false, error: j.error ?? "Couldn't reach Google" };
    return j;
  } catch {
    return { available: true, connected: false, error: "Couldn't reach Google" };
  }
}

/** `asImage`: a picture to copy onto the board as a normal image, not shown live from Google. */
export type PickedFile = { ref: GoogleRef; title: string; url?: string; mimeType?: string; asImage?: boolean };

type PickerDoc = { id: string; name?: string; mimeType?: string; url?: string; resourceKey?: string };
type PickerApi = {
  PickerBuilder: new () => PickerBuilder;
  DocsView: new (viewId?: unknown) => DocsView;
  ViewId: Record<string, unknown>; DocsViewMode: Record<string, unknown>; Feature: Record<string, unknown>; Action: Record<string, string>;
};
type DocsView = {
  setIncludeFolders(v: boolean): DocsView; setSelectFolderEnabled(v: boolean): DocsView; setMode(m: unknown): DocsView; setEnableDrives(v: boolean): DocsView;
  setFileIds(ids: string): DocsView; setLabel?(l: string): DocsView; setOwnedByMe?(v: boolean): DocsView;
};
type PickerBuilder = {
  addView(v: unknown): PickerBuilder; setOAuthToken(t: string): PickerBuilder; setDeveloperKey(k: string): PickerBuilder; setAppId(id: string): PickerBuilder;
  setCallback(cb: (data: { action: string; docs?: PickerDoc[] }) => void): PickerBuilder; enableFeature(f: unknown): PickerBuilder; setLocale(l: string): PickerBuilder;
  setTitle(t: string): PickerBuilder; setOrigin(o: string): PickerBuilder; setMaxItems(n: number): PickerBuilder; build(): { setVisible(v: boolean): void };
};

let pickerLoading: Promise<PickerApi> | null = null;
/** Loads Google's picker (https://apis.google.com/js/api.js) once. */
function loadPicker(): Promise<PickerApi> {
  pickerLoading ??= new Promise<PickerApi>((resolve, reject) => {
    const w = window as unknown as { gapi?: { load(name: string, cb: { callback: () => void; onerror: () => void; timeout: number; ontimeout: () => void }): void }; google?: { picker?: PickerApi } };
    const ready = () => {
      w.gapi!.load("picker", {
        callback: () => (w.google?.picker ? resolve(w.google.picker) : reject(new Error("picker"))),
        onerror: () => reject(new Error("picker")), timeout: 15000, ontimeout: () => reject(new Error("picker")),
      });
    };
    if (w.gapi) { ready(); return; }
    const s = document.createElement("script");
    s.src = "https://apis.google.com/js/api.js";
    s.async = true;
    s.onload = ready;
    s.onerror = () => reject(new Error("picker"));
    document.head.appendChild(s);
  }).catch((e) => { pickerLoading = null; throw e; });
  return pickerLoading;
}

/**
 * Opens Google's file picker over the board and resolves with the files picked (none when it is closed). Picking a file is
 * also what lets Schema read its name, and a spreadsheet's cells, with the `drive.file` permission. With `onlyFile`, it shows
 * just that file, to let Schema read one that was added by its link.
 */
export async function pickFromDrive(setup: DriveSetup, opts: { locale?: string; title?: string; onlyFile?: string } = {}): Promise<PickedFile[]> {
  if (!setup.token) throw new Error("Connect Google Drive first");
  const p = await loadPicker();
  return new Promise<PickedFile[]>((resolve) => {
    const list = (id: unknown) => {
      // Opens as a grid of thumbnails, which is what helps with pictures and drawings; the picker's own button (top right)
      // switches to the list. A single file to confirm stays a list.
      const v = new p.DocsView(id).setMode(opts.onlyFile ? p.DocsViewMode.LIST : p.DocsViewMode.GRID);
      if (opts.onlyFile) v.setFileIds(opts.onlyFile);
      return v;
    };
    const b = new p.PickerBuilder().setOAuthToken(setup.token!).setOrigin(window.location.origin).setMaxItems(20)
      .setCallback((data) => {
        if (data.action === p.Action.PICKED) {
          const out: PickedFile[] = [];
          for (const d of data.docs ?? []) {
            const ref = googleFileFromMime(d.id, d.mimeType, d.resourceKey);
            if (ref) out.push({ ref, title: (d.name ?? "").slice(0, 200), url: d.url, mimeType: d.mimeType });
          }
          resolve(out);
        } else if (data.action === p.Action.CANCEL) resolve([]);
      });
    if (setup.apiKey) b.setDeveloperKey(setup.apiKey);
    if (setup.appId) b.setAppId(setup.appId);
    if (opts.locale) b.setLocale(opts.locale);
    if (opts.title) b.setTitle(opts.title);
    if (opts.onlyFile) b.addView(list(p.ViewId.DOCS));
    else {
      b.enableFeature(p.Feature.MULTISELECT_ENABLED).enableFeature(p.Feature.SUPPORT_DRIVES);
      b.addView(list(p.ViewId.DOCS).setIncludeFolders(true).setSelectFolderEnabled(true));
      b.addView(list(p.ViewId.DOCUMENTS)).addView(list(p.ViewId.SPREADSHEETS)).addView(list(p.ViewId.PRESENTATIONS));
      b.addView(list(p.ViewId.DOCS).setEnableDrives(true).setIncludeFolders(true));
    }
    b.build().setVisible(true);
  });
}

const PICTURES_KEY = "schema.drivePictures";
/** Whether pictures picked from Drive go on the board as normal images (this person's choice, kept in this browser). */
export function drivePicturesAsImages(): boolean {
  try { return localStorage.getItem(PICTURES_KEY) === "image"; } catch { return false; }
}
export function setDrivePicturesAsImages(on: boolean) {
  try { localStorage.setItem(PICTURES_KEY, on ? "image" : "live"); } catch { /* private mode */ }
}

export const isDrivePicture = (f: Pick<PickedFile, "ref" | "title" | "mimeType">) => googlePictureLike(f.ref, f.mimeType, f.title);

export class DriveDownloadError extends Error {
  constructor(msg: string, public notPicked = false) { super(msg); }
}

/**
 * A Drive file's bytes, fetched in this browser from Google with the person's own connection (never through Schema's
 * servers). Google only hands over files this person picked with Schema.
 */
export async function downloadDriveFile(f: Pick<PickedFile, "ref" | "title" | "mimeType">, setup?: DriveSetup | null): Promise<File> {
  const s = setup?.token ? setup : await driveSetup();
  if (!s.token) throw new DriveDownloadError("Connect Google Drive first", true);
  const { id, resourceKey } = f.ref;
  let res: Response;
  try {
    res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, {
      headers: { authorization: `Bearer ${s.token}`, ...(resourceKey ? { "X-Goog-Drive-Resource-Keys": `${id}/${resourceKey}` } : {}) },
    });
  } catch {
    throw new DriveDownloadError("Couldn't reach Google");
  }
  if (res.status === 404 || res.status === 401 || res.status === 403) throw new DriveDownloadError("Google didn't hand over this file", true);
  if (!res.ok) throw new DriveDownloadError("Couldn't reach Google");
  const blob = await res.blob();
  const type = f.mimeType || (blob.type.startsWith("image/") ? blob.type : "") || mimeFromName(f.title);
  return new File([blob], f.title || "picture", { type });
}

function mimeFromName(name: string) {
  const ext = /\.(\w+)$/.exec(name)?.[1]?.toLowerCase() ?? "";
  return ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "svg" ? "image/svg+xml" : ext ? `image/${ext}` : "";
}

/** A file's name from Google, when this person has picked it before; null otherwise. */
export async function driveFileName(ref: GoogleRef): Promise<string | null> {
  if (!ref.id || ref.published || ref.kind === "map") return null;
  try {
    const res = await fetch(`/api/google-drive/file?id=${encodeURIComponent(ref.id)}${ref.resourceKey ? `&resourcekey=${encodeURIComponent(ref.resourceKey)}` : ""}`);
    if (!res.ok) return null;
    return ((await res.json()) as { name?: string }).name || null;
  } catch { return null; }
}

export type SheetCells = { title: string; range: string; cells: string[][]; cut: boolean };
export class SheetError extends Error {
  constructor(msg: string, public notPicked = false, public needsConnect = false) { super(msg); }
}

/** A range of a spreadsheet as cells, read with this person's Google connection. */
export async function readSheetRange(file: string, range: string, gid?: string): Promise<SheetCells> {
  const q = new URLSearchParams({ id: file, range, ...(gid ? { gid } : {}) });
  const res = await fetch(`/api/google-drive/sheet?${q}`, { cache: "no-store" });
  const j = (await res.json().catch(() => ({}))) as SheetCells & { error?: string; notPicked?: boolean; needsConnect?: boolean };
  if (!res.ok) throw new SheetError(j.error ?? "Couldn't reach Google Sheets", !!j.notPicked, !!j.needsConnect);
  return j;
}
