"use client";

import { useEffect, useState } from "react";
import { Loader2, Table2, X } from "lucide-react";
import { GOOGLE_ICONS, GOOGLE_KINDS, googleFileFromUrl, type GoogleKind, type GoogleRef } from "@/lib/board/googleFiles";
import { connectGoogleInPopup, drivePicturesAsImages, driveSetup, isDrivePicture, pickFromDrive, readSheetRange, setDrivePicturesAsImages, SheetError, type DriveSetup, type PickedFile, type SheetCells } from "./googleDriveClient";
import { currentLocale, tr } from "@/lib/i18n";

/** A Google kind's mark: white lines on a square of its color. */
export function GoogleKindIcon({ kind, size = 22 }: { kind: GoogleKind; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" aria-hidden className="shrink-0">
      <rect width="22" height="22" rx="5" fill={GOOGLE_KINDS[kind].color} />
      <path d={GOOGLE_ICONS[kind]} fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Google Drive's triangle, for buttons. */
export function DriveMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M8.6 3.5h6.8l6.1 10.6-3.4 5.9H5.9l-3.4-5.9z" />
      <path d="M8.6 3.5l6.1 10.6M15.4 3.5L9.3 14.1M2.5 14.1h19" opacity=".55" />
    </svg>
  );
}

const KINDS_SHOWN: GoogleKind[] = ["document", "spreadsheet", "presentation", "form", "drawing", "file", "map"];

/** Connects Google Drive if needed (in a small window), then opens Google's picker. Null when the person backed out. */
async function connectAndPick(setup: DriveSetup | null, onlyFile?: string): Promise<{ files: PickedFile[]; setup: DriveSetup } | { error: string } | null> {
  let s = setup ?? (await driveSetup());
  if (s.error) return { error: s.error };
  if (!s.connected || !s.token) {
    const r = await connectGoogleInPopup("drive");
    if (!r.ok) return r.error ? { error: r.error } : null;
    s = await driveSetup();
    if (!s.connected || !s.token) return { error: s.error ?? "Couldn't connect Google Drive" };
  }
  try {
    const files = await pickFromDrive(s, { locale: currentLocale(), onlyFile, title: onlyFile ? tr("Choose the spreadsheet to let Schema read it") : tr("Add from Google Drive") });
    return { files, setup: s };
  } catch {
    return { error: "Couldn't open Google's file picker. Check that nothing blocks apis.google.com, or paste the file's link instead" };
  }
}

/**
 * "Add from Google": pick files in Google Drive (after connecting it once), or paste the link of a Doc, Sheet, Slides deck,
 * Form, Drawing, Drive file or map.
 */
export function GoogleDialog({ signedIn, onAdd, onClose }: {
  signedIn: boolean; onAdd: (files: PickedFile[]) => void; onClose: () => void;
}) {
  const [setup, setSetup] = useState<DriveSetup | null>(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** Pictures go on the board as normal images (copied from Drive) and not live from Google. */
  const [asImages, setAsImages] = useState(false);
  useEffect(() => { setAsImages(drivePicturesAsImages()); }, []);
  useEffect(() => { if (signedIn) void driveSetup().then(setSetup); else setSetup({ available: false, connected: false }); }, [signedIn]);

  const pick = async () => {
    setBusy(true);
    setNote(null);
    const r = await connectAndPick(setup);
    setBusy(false);
    if (!r) return;
    if ("error" in r) { setNote(tr(r.error)); void driveSetup().then(setSetup); return; }
    setSetup(r.setup);
    if (r.files.length) { onAdd(asImages ? r.files.map((f) => (isDrivePicture(f) ? { ...f, asImage: true } : f)) : r.files); onClose(); }
  };
  const addLink = () => {
    const ref = googleFileFromUrl(link);
    if (!ref) { setNote(tr("That isn't a link to a Google file. Copy it from the address bar or from Share → Copy link in Google")); return; }
    onAdd([{ ref, title: "", url: link.trim() }]);
    onClose();
  };
  const typed = link.trim() ? googleFileFromUrl(link) : null;

  return (
    <div className="m-scrim fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="card max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-b-xl" data-testid="google-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{tr("Add from Google")}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{tr("Docs, Sheets, Slides, Forms, Drawings, PDFs and other Drive files, and maps: live on the board.")}</p>
          </div>
          <button className="btn-ghost -mr-2 -mt-1 p-1.5" onClick={onClose} aria-label={tr("Close")}><X size={16} /></button>
        </div>
        <div className="flex flex-wrap gap-1.5" aria-hidden>
          {KINDS_SHOWN.map((k) => <GoogleKindIcon key={k} kind={k} size={24} />)}
        </div>

        {setup === null ? (
          <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={14} className="animate-spin" />{" "}{tr("Checking Google Drive…")}</p>
        ) : setup.available ? (
          <div className="space-y-1.5">
            <button className="btn-primary w-full justify-center" disabled={busy} onClick={pick}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <DriveMark />}{" "}
              {setup.connected ? tr("Pick from Google Drive") : tr("Connect Google Drive and pick")}
            </button>
            <p className="text-xs text-slate-500">
              {setup.connected && setup.email ? tr("Connected as {email}. Schema only sees the files you pick.", { email: setup.email })
                : tr("Schema only sees the files you pick, never the rest of your Drive.")}
            </p>
            <label className="flex cursor-pointer items-start gap-2 pt-1 text-sm text-slate-700">
              <input type="checkbox" className="mt-0.5" checked={asImages} data-testid="drive-pictures-as-images"
                onChange={(e) => { setAsImages(e.target.checked); setDrivePicturesAsImages(e.target.checked); }} />
              <span>{tr("Add pictures as normal images")}
                <span className="block text-xs text-slate-500">{tr("They are copied onto the board, so everyone on it sees them and you can crop and resize them. Other files stay live from Google.")}</span>
              </span>
            </label>
          </div>
        ) : signedIn ? (
          <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-500">{tr("Picking from Google Drive isn't set up on this server yet. Pasting a link works.")}</p>
        ) : null}

        <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); if (link.trim()) addLink(); }}>
          <label className="label" htmlFor="google-link">{tr("Or paste a Google link")}</label>
          <div className="flex gap-2">
            <input id="google-link" className="input min-w-0 flex-1" placeholder="https://docs.google.com/…" value={link} inputMode="url" autoComplete="off"
              onChange={(e) => { setLink(e.target.value); setNote(null); }} />
            <button className="btn-outline shrink-0" disabled={!link.trim()}>{tr("Add")}</button>
          </div>
          {typed && <p className="flex items-center gap-1.5 text-xs text-slate-600"><GoogleKindIcon kind={typed.kind} size={16} />{" "}{tr(GOOGLE_KINDS[typed.kind].label)}</p>}
        </form>
        {note && <p className="rounded-lg bg-rose-50 p-2.5 text-xs text-rose-700" role="alert">{note}</p>}
        <p className="text-xs text-slate-500">{tr("Sharing stays in Google's hands: people on the board see a file only if it's shared with them in Google. Everyone else sees how to request access.")}</p>
      </div>
    </div>
  );
}

/**
 * "Range as a table": reads a range of a Google spreadsheet with the person's own Google connection and hands back its cells.
 * Schema may only read spreadsheets the person picked in Google's picker, so one added by its link is picked once here.
 */
export function SheetRangeDialog({ sheet, title, onCells, onClose }: {
  sheet: GoogleRef; title: string; onCells: (c: SheetCells, typedRange: string) => void; onClose: () => void;
}) {
  const [range, setRange] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** What is in the way: Drive isn't connected, or this spreadsheet hasn't been picked. */
  const [fix, setFix] = useState<"connect" | "pick" | null>(null);

  const read = async () => {
    setBusy(true);
    setNote(null);
    setFix(null);
    try {
      onCells(await readSheetRange(sheet.id, range, sheet.gid), range.trim());
      onClose();
    } catch (e) {
      const err = e as SheetError;
      if (err.needsConnect) { setFix("connect"); setNote(tr("Connect Google Drive, so Schema can read the cells with your Google account.")); }
      else if (err.notPicked) { setFix("pick"); setNote(tr("Schema can't read this spreadsheet with your Google account yet. Choose it once in Google Drive to allow it.")); }
      else setNote(tr(err.message || "Couldn't reach Google Sheets"));
    } finally {
      setBusy(false);
    }
  };
  const allow = async () => {
    setBusy(true);
    const r = await connectAndPick(null, sheet.id);
    setBusy(false);
    if (!r) return;
    if ("error" in r) { setNote(tr(r.error)); return; }
    if (fix === "connect" || r.files.some((f) => f.ref.id === sheet.id)) await read();
  };

  return (
    <div className="m-scrim fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <form className="card w-full max-w-md space-y-3 rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-b-xl" data-testid="sheet-range-dialog" onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); void read(); }}>
        <div className="flex items-center gap-2">
          <GoogleKindIcon kind="spreadsheet" />
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{tr("Range as a table")}</h2>
          <button type="button" className="btn-ghost -mr-2 p-1.5" onClick={onClose} aria-label={tr("Close")}><X size={16} /></button>
        </div>
        <p className="truncate text-sm text-slate-600">{title || tr("Google Sheets")}</p>
        <div className="space-y-1">
          <label className="label" htmlFor="sheet-range">{tr("Range")}</label>
          <input id="sheet-range" autoFocus className="input" placeholder={tr("A1:F20, or Costs!A1:F20. Empty for the whole tab")} value={range} autoComplete="off"
            onChange={(e) => setRange(e.target.value)} />
          <p className="text-xs text-slate-500">{tr("Up to 60 rows and 20 columns become a table on the board. It keeps these values until you refresh it.")}</p>
        </div>
        {note && <p className={`rounded-lg p-2.5 text-xs ${fix ? "bg-amber-50 text-amber-800" : "bg-rose-50 text-rose-700"}`} role="alert">{note}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>{tr("Cancel")}</button>
          {fix ? (
            <button type="button" className="btn-primary" disabled={busy} onClick={allow}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <DriveMark />}{" "}{fix === "connect" ? tr("Connect Google Drive") : tr("Choose it in Google Drive")}
            </button>
          ) : (
            <button className="btn-primary" disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Table2 size={16} />}{" "}{tr("Add as a table")}</button>
          )}
        </div>
      </form>
    </div>
  );
}
