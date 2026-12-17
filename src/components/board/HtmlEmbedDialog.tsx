"use client";

import { useEffect, useRef, useState } from "react";
import { Code2, Link2, Sparkles, Upload, X, ShieldCheck } from "lucide-react";
import { EMBED_PREVIEW_KEY, HTML_EMBED_MAX_BYTES, HTML_SANDBOX, embedSrc, htmlTitle, runnable, utf8Bytes } from "@/lib/board/htmlEmbed";
import { looksLikeReactArtifact, reactArtifactPage } from "@/lib/board/claudeArtifact";
import { KeystonePicker } from "./KeystonePicker";
import { tr } from "@/lib/i18n";

export type EmbedDraft = { title: string; html: string; prompt?: string };
export type EmbedDialogTab = "link" | "html" | "ai";

/**
 * Shows code that isn't saved yet. The frame opens a page on the embed origin that waits for the code in a message
 * (htmlEmbed.ts, previewShell), so a preview runs shut in exactly like a saved embed, never as part of the app.
 */
function EmbedPreview({ html, origin, dark }: { html: string; origin: string; dark: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null);
  // The code as last sent; a change reloads the frame (a little after the typing stops) and sends it again.
  const [shown, setShown] = useState({ html, n: 0 });
  useEffect(() => {
    if (html === shown.html) return;
    const t = setTimeout(() => setShown((s) => ({ html, n: s.n + 1 })), 600);
    return () => clearTimeout(t);
  }, [html, shown.html]);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || (e.data as { type?: string } | null)?.type !== "schema:embed-ready") return;
      // The page has an opaque origin (its sandbox), so it can't be named as the target; the frame's window is.
      ref.current?.contentWindow?.postMessage({ type: "schema:embed-preview", html: runnable(shown.html) }, "*");
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [shown]);
  if (!html.trim()) {
    return <div className="flex h-full items-center justify-center p-6 text-center text-sm text-slate-400">{tr("The preview shows here.")}</div>;
  }
  return (
    <iframe key={shown.n} ref={ref} src={`${embedSrc(origin, EMBED_PREVIEW_KEY)}?n=${shown.n}#theme=${dark ? "dark" : "light"}`} title={tr("Preview")} className="h-full w-full"
      sandbox={HTML_SANDBOX} referrerPolicy="no-referrer" allow="" {...{ credentialless: "" }}
      style={{ border: 0, colorScheme: dark ? "dark" : "light", background: dark ? "#1c232d" : "#ffffff" }} />
  );
}

/**
 * Adds an embed, or opens the code of one. Three ways in: a link (a link card, a video, a Claude artifact, a site's
 * embed code), HTML pasted or uploaded, or a description the board AI turns into a small widget. Code is shown next
 * to its preview before it goes on the board; with `readOnly` (viewers) it can only be read.
 */
export function HtmlEmbedDialog({
  tab: firstTab, initial, editing, readOnly, ai, boardId, q, origin, dark, by, onLink, onSave, onClose,
}: {
  tab: EmbedDialogTab; initial?: EmbedDraft; editing: boolean; readOnly: boolean;
  /** Whether the board AI is set up. */
  ai: boolean; boardId: string; q: string; origin: string; dark: boolean;
  /** Who saved the code that is open, as the server recorded it. */
  by?: string | null;
  onLink: (url: string) => void;
  /** Saves the code and puts it on the board; rejects with a message to show. */
  onSave: (draft: EmbedDraft) => Promise<void>;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<EmbedDialogTab>(firstTab);
  const [link, setLink] = useState("");
  const [title, setTitle] = useState(initial?.title ?? "");
  // A Claude artifact written as a React component (.jsx, .tsx) is no page: it gets one around it, and says so.
  const [wrapped, setWrapped] = useState(() => !!initial?.html && looksLikeReactArtifact(initial.html));
  const [html, setHtml] = useState(() => (initial?.html && looksLikeReactArtifact(initial.html) ? reactArtifactPage(initial.html) : initial?.html ?? ""));
  /** Takes pasted, typed or uploaded code; a component becomes a page. Returns what is kept. */
  const takeCode = (text: string): string => {
    const component = looksLikeReactArtifact(text);
    const page = component ? reactArtifactPage(text) : text;
    setHtml(page);
    if (component) setWrapped(true);
    return page;
  };
  const [prompt, setPrompt] = useState("");
  const [asked, setAsked] = useState(initial?.prompt);
  const [busy, setBusy] = useState<"ai" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bytes = utf8Bytes(html);
  const tooBig = bytes > HTML_EMBED_MAX_BYTES;

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > HTML_EMBED_MAX_BYTES) { setError(tr("The code must be under {v0} KB", { v0: HTML_EMBED_MAX_BYTES / 1024 })); return; }
    const text = await file.text();
    const page = takeCode(text);
    setError(null); setAsked(undefined);
    const fromFile = file.name.replace(/\.[a-z0-9]+$/i, "");
    if (!title.trim()) setTitle(page === text ? htmlTitle(text) ?? fromFile : htmlTitle(page) && htmlTitle(page) !== "Claude artifact" ? htmlTitle(page)! : fromFile);
  };

  const askAi = async () => {
    setBusy("ai"); setError(null);
    try {
      const change = tab === "html" && html.trim() ? html : undefined;
      const res = await fetch(`/api/boards/${boardId}/ai${q}`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "widget", prompt, ...(change ? { html: change } : {}) }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; title?: string; html?: string };
      if (!res.ok || !data.html) throw new Error((data.error && tr(data.error)) ?? tr("Something went wrong"));
      setHtml(data.html);
      if (!change || !title.trim()) setTitle(data.title ?? "");
      setAsked(change ? asked : prompt);
      setPrompt("");
      setTab("html");
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Something went wrong"));
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setBusy("save"); setError(null);
    try {
      await onSave({ title: title.trim() || htmlTitle(html) || tr("HTML embed"), html, prompt: asked });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Something went wrong"));
      setBusy(null);
    }
  };

  const tabs: [EmbedDialogTab, string, typeof Link2][] = editing
    ? []
    : [["link", tr("Link"), Link2], ["html", tr("HTML"), Code2], ...(ai ? [["ai", tr("Ask AI"), Sparkles] as [EmbedDialogTab, string, typeof Link2]] : [])];
  const wide = tab !== "link";

  return (
    <div className="m-scrim fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-3 sm:p-4" onClick={onClose}>
      <div className={`card flex max-h-full w-full flex-col ${wide ? "max-w-5xl" : "max-w-md"}`} onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") onClose(); }} onPaste={(e) => e.stopPropagation()} onCopy={(e) => e.stopPropagation()} onCut={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
          <h2 className="text-lg font-semibold">{readOnly ? tr("Embed code") : editing ? tr("Edit embed") : tr("Add an embed")}</h2>
          {tabs.length > 0 && (
            <div className="ml-auto flex gap-0.5 rounded-lg bg-slate-100 p-0.5 text-sm" role="tablist">
              {tabs.map(([k, label, Icon]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setError(null); }}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 ${tab === k ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}>
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>
          )}
          <button className={`btn-ghost p-1 ${tabs.length ? "" : "ml-auto"}`} onClick={onClose} aria-label={tr("Close")}><X size={16} /></button>
        </div>

        {tab === "link" && (
          <form className="space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); if (link.trim()) { onLink(link); onClose(); } }}>
            <input autoFocus className="input" placeholder={tr("https://… (YouTube, Vimeo, Figma, Loom, Keystone or any web page)")} value={link}
              onChange={(e) => setLink(e.target.value)} />
            <p className="text-xs text-slate-500">{tr("A published Claude artifact's link, or a site's embed code (an <iframe> snippet), is shown live on the board. Other links become a card.")}</p>
            <p className="text-xs text-slate-500">{tr("Tip: you can also paste a link straight onto the board.")}</p>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={onClose}>{tr("Cancel")}</button>
              <button className="btn-primary">{tr("Add")}</button>
            </div>
            <KeystonePicker onPick={(url) => { onLink(url); onClose(); }} />
          </form>
        )}

        {tab === "ai" && (
          <div className="space-y-3 p-4">
            <textarea autoFocus className="input min-h-28 resize-y" value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={4000}
              placeholder={tr("e.g. A sun-path tool: pick a latitude and a date, and see the sun's height and bearing through the day")} />
            <div className="flex flex-wrap gap-1.5">
              {[tr("An area and room-count calculator for a brief"), tr("A stair calculator: floor height in, risers and goings out"), tr("A scale converter between 1:50, 1:100 and 1:200")].map((s) => (
                <button key={s} className="rounded-full border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100" onClick={() => setPrompt(s)}>{s}</button>
              ))}
            </div>
            {error && <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            <p className="text-xs text-slate-400">{tr("Your description is sent to Anthropic's Claude, which writes the widget. You see the code and a preview before it goes on the board.")}</p>
            <div className="flex justify-end gap-2">
              <button className="btn-ghost" onClick={onClose}>{tr("Cancel")}</button>
              <button className="btn-primary" disabled={!!busy || prompt.trim().length < 3} onClick={askAi}>
                <Sparkles size={15} /> {busy === "ai" ? tr("Writing…") : tr("Write the widget")}
              </button>
            </div>
          </div>
        )}

        {tab === "html" && (
          <>
            <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-3 overflow-y-auto p-4 md:grid-cols-2 md:grid-rows-1">
              <div className="flex min-h-0 flex-col gap-2">
                {!readOnly && (
                  <div className="flex gap-2">
                    <input className="input min-w-0 flex-1 py-1.5" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder={tr("Name")} aria-label={tr("Name")} />
                    <button className="btn-outline shrink-0 py-1.5" onClick={() => fileRef.current?.click()} title={tr("Upload an .html file, or a Claude artifact's .jsx or .tsx file")}><Upload size={14} /> {tr("Upload")}</button>
                    <input ref={fileRef} type="file" accept=".html,.htm,.jsx,.tsx,text/html" className="hidden" onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ""; }} />
                  </div>
                )}
                <textarea autoFocus={!readOnly} readOnly={readOnly} spellCheck={false} value={html} onChange={(e) => { takeCode(e.target.value); setError(null); }}
                  className="input min-h-40 flex-1 resize-none whitespace-pre font-mono text-xs leading-5 md:min-h-[22rem]" aria-label={tr("HTML code")}
                  placeholder={tr("Paste HTML, CSS and JavaScript here, as one page, or the code of a Claude artifact")} />
                {wrapped && !readOnly && (
                  <p className="rounded-md bg-brand-50 px-3 py-2 text-xs text-slate-600">{tr("This is a Claude artifact written as a React component. A page was put around it so it can run here; React and the packages it uses load from esm.sh.")}</p>
                )}
                {!readOnly && ai && (
                  <div className="flex gap-2">
                    <input className="input min-w-0 flex-1 py-1.5" value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={4000}
                      onKeyDown={(e) => { if (e.key === "Enter" && prompt.trim().length >= 3 && !busy) void askAi(); }}
                      placeholder={html.trim() ? tr("Ask AI to change it, e.g. add a reset button") : tr("Or describe a widget for AI to write")} />
                    <button className="btn-outline shrink-0 py-1.5" disabled={!!busy || prompt.trim().length < 3 || tooBig} onClick={askAi}>
                      <Sparkles size={14} /> {busy === "ai" ? tr("Writing…") : html.trim() ? tr("Change") : tr("Write")}
                    </button>
                  </div>
                )}
              </div>
              <div className="min-h-40 overflow-hidden rounded-lg border border-slate-200 bg-white md:min-h-[22rem]">
                <EmbedPreview html={html} origin={origin} dark={dark} />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-200 px-4 py-3">
              <p className="flex min-w-0 flex-1 basis-64 items-start gap-1.5 text-xs text-slate-500">
                <ShieldCheck size={14} className="mt-px shrink-0 text-brand-600" />
                <span>
                  {by ? `${tr("Saved by {name}.", { name: by })} ` : ""}
                  {tr("Embeds run in a sandbox, apart from the board: no access to the board, accounts or the network. Other people click Run before one starts for them.")}
                  {" "}<span className={tooBig ? "font-medium text-rose-600" : ""}>{tr("{v0} of {v1} KB", { v0: Math.ceil(bytes / 1024), v1: HTML_EMBED_MAX_BYTES / 1024 })}</span>
                </span>
              </p>
              {error && <p className="w-full rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
              <div className="ml-auto flex gap-2">
                <button className="btn-ghost" onClick={onClose}>{readOnly ? tr("Close") : tr("Cancel")}</button>
                {!readOnly && (
                  <button className="btn-primary" disabled={!!busy || !html.trim() || tooBig} onClick={save}>
                    {busy === "save" ? tr("Saving…") : editing ? tr("Save") : tr("Add to board")}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
