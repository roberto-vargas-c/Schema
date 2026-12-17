"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Pause, Play, Send, Square, Trash2, X } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { CHAT_AUDIO_MAX_MS, type ChatMessageT } from "@/lib/chat";
import type { BoardSignal } from "./useBoard";
import { tr } from "@/lib/i18n";

const lastReadKey = (boardId: string) => `schema:chat-read:${boardId}`;
const readLastRead = (boardId: string) => { try { return localStorage.getItem(lastReadKey(boardId)) ?? ""; } catch { return ""; } };
const writeLastRead = (boardId: string, at: string) => { try { localStorage.setItem(lastReadKey(boardId), at); } catch { /* private mode */ } };

/**
 * The board's chat. Messages are saved through the API; the live connection only carries a "there's a new
 * message" ping, after which everyone fetches what's new (so what you see always comes from the server).
 */
export function useChat(boardId: string, share: string | null, signal: BoardSignal, meId: string | null, open: boolean) {
  const q = share ? `share=${encodeURIComponent(share)}` : "";
  const [messages, setMessages] = useState<ChatMessageT[]>([]);
  const [more, setMore] = useState(false);
  const [lastRead, setLastRead] = useState("");
  const latest = useRef("");
  const base = `/api/boards/${boardId}/chat`;

  const merge = useCallback((incoming: ChatMessageT[], prepend = false) => {
    setMessages((cur) => {
      const seen = new Set(cur.map((m) => m.id));
      const add = incoming.filter((m) => !seen.has(m.id));
      const next = prepend ? [...add, ...cur] : [...cur, ...add];
      if (next.length) latest.current = next[next.length - 1].createdAt;
      return next;
    });
  }, []);

  const loadNew = useCallback(async () => {
    const after = latest.current;
    const r = await fetch(`${base}?${after ? `after=${encodeURIComponent(after)}&` : ""}${q}`);
    if (!r.ok) return;
    const j = await r.json();
    if (!after) setMore(j.more);
    merge(j.messages);
  }, [base, q, merge]);

  const loadOlder = useCallback(async () => {
    const first = messages[0];
    if (!first) return;
    const r = await fetch(`${base}?before=${encodeURIComponent(first.createdAt)}&${q}`);
    if (!r.ok) return;
    const j = await r.json();
    setMore(j.more);
    merge(j.messages, true);
  }, [base, q, merge, messages]);

  useEffect(() => { setLastRead(readLastRead(boardId)); void loadNew(); }, [boardId, loadNew]);
  useEffect(() => signal.listen((s) => { if (s.kind === "chat") void loadNew(); }), [signal, loadNew]);
  // A backstop for pings missed while reconnecting: refresh now and then while the panel is open.
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => void loadNew(), 20000);
    return () => clearInterval(t);
  }, [open, loadNew]);

  // Opening the panel reads everything in it.
  const newest = messages[messages.length - 1]?.createdAt ?? "";
  useEffect(() => {
    if (open && newest && newest > lastRead) { setLastRead(newest); writeLastRead(boardId, newest); }
  }, [open, newest, lastRead, boardId]);
  const unread = open ? 0 : messages.filter((m) => m.createdAt > lastRead && m.author.id !== meId).length;

  const post = async (init: RequestInit) => {
    const r = await fetch(`${base}${q ? `?${q}` : ""}`, { method: "POST", ...init });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && tr(j.error)) ?? tr("Couldn't send"));
    merge([j.message]);
    signal.send({ kind: "chat" });
  };
  const sendText = (body: string) => post({ headers: { "content-type": "application/json" }, body: JSON.stringify({ body }) });
  const sendVoice = (blob: Blob, durationMs: number) => {
    const f = new FormData();
    const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
    f.append("audio", new File([blob], `voice.${ext}`, { type: blob.type.split(";")[0] }));
    f.append("durationMs", String(Math.round(durationMs)));
    return post({ body: f });
  };
  const remove = async (id: string) => {
    const r = await fetch(`${base}/${id}${q ? `?${q}` : ""}`, { method: "DELETE" });
    if (r.ok) setMessages((cur) => cur.filter((m) => m.id !== id));
  };
  const audioSrc = (m: ChatMessageT) => (m.audioUrl ? `${m.audioUrl}${q ? `?${q}` : ""}` : null);

  return { messages, more, unread, loadOlder, sendText, sendVoice, remove, audioSrc };
}

export type ChatApi = ReturnType<typeof useChat>;

/** The recording format: AAC in MP4 where the browser can make it (Safari, recent Chrome), since every browser plays that back. */
function recordingType() {
  if (typeof MediaRecorder === "undefined") return null;
  for (const t of ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]) if (MediaRecorder.isTypeSupported(t)) return t;
  return "";
}

const fmt = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/** Tap to record, tap again to send. Stops by itself after two minutes. */
function useRecorder(onDone: (blob: Blob, ms: number) => void) {
  const [state, setState] = useState<"idle" | "recording">("idle");
  const [elapsed, setElapsed] = useState(0);
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; started: number; cancel: boolean; timer: ReturnType<typeof setInterval> } | null>(null);

  const stop = useCallback((cancel: boolean) => {
    const r = rec.current;
    if (!r) return;
    r.cancel = cancel;
    clearInterval(r.timer);
    if (r.mr.state !== "inactive") r.mr.stop();
  }, []);

  const start = async () => {
    const type = recordingType();
    if (type === null) throw new Error(tr("This browser can't record audio"));
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const mr = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 48000 } : undefined);
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const started = Date.now();
    mr.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const r = rec.current;
      rec.current = null;
      setState("idle");
      setElapsed(0);
      if (r && !r.cancel && chunks.length) onDone(new Blob(chunks, { type: mr.mimeType || type || "audio/webm" }), Date.now() - started);
    };
    const timer = setInterval(() => {
      const ms = Date.now() - started;
      setElapsed(ms);
      if (ms >= CHAT_AUDIO_MAX_MS) stop(false);
    }, 250);
    rec.current = { mr, stream, started, cancel: false, timer };
    mr.start(1000);
    setState("recording");
  };

  useEffect(() => () => stop(true), [stop]);
  return { state, elapsed, start, stop };
}

/** A compact player for a voice note. */
function VoiceNote({ src, ms, mine }: { src: string; ms: number | null; mine: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const total = ms ?? 0;
  return (
    <div className={`flex items-center gap-2 rounded-2xl px-2 py-1.5 ${mine ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-800"}`}>
      <button className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${mine ? "bg-white/20" : "bg-white"}`}
        title={playing ? tr("Pause") : tr("Play voice message")}
        onClick={() => { const a = ref.current; if (!a) return; if (a.paused) void a.play(); else a.pause(); }}>
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <div className={`h-1 w-28 overflow-hidden rounded-full ${mine ? "bg-white/30" : "bg-slate-300"}`}>
        <div className={`h-full ${mine ? "bg-white" : "bg-brand-600"}`} style={{ width: total ? `${Math.min(100, (pos / total) * 100)}%` : "0%" }} />
      </div>
      <span className="w-9 text-right text-xs tabular-nums">{fmt(playing || pos ? pos : total)}</span>
      <audio ref={ref} src={src} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setPos(0); }} onTimeUpdate={(e) => setPos(e.currentTarget.currentTime * 1000)} />
    </div>
  );
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const dayOf = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });

export function ChatPanel({ chat, meId, signedIn, onClose }: { chat: ChatApi; meId: string | null; signedIn: boolean; onClose: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const recorder = useRecorder((blob, ms) => {
    if (ms < 600) return;
    setSending(true);
    chat.sendVoice(blob, ms).catch((e) => setError(e.message)).finally(() => setSending(false));
  });

  // Keep the newest message in view, unless the reader scrolled back.
  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [chat.messages.length]);

  const submit = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true); setError(null);
    try { await chat.sendText(body); setText(""); stick.current = true; } catch (e) { setError((e as Error).message); }
    setSending(false);
  };

  const recordToggle = async () => {
    setError(null);
    if (recorder.state === "recording") { stick.current = true; recorder.stop(false); return; }
    try { await recorder.start(); } catch (e) {
      const name = (e as Error).name;
      setError(name === "NotAllowedError" ? tr("Allow the microphone to record a voice message") : (e as Error).message);
    }
  };

  let lastDay = "";
  return (
    <aside className="m-panel absolute bottom-3 right-3 top-16 z-20 flex w-80 max-w-[calc(100vw-24px)] flex-col rounded-xl border border-slate-200 bg-white shadow-xl max-sm:inset-x-3 max-sm:w-auto">
      <div className="flex items-center justify-between border-b border-slate-100 p-3">
        <h2 className="font-semibold">{tr("Chat")}</h2>
        <button className="btn-ghost p-1" title={tr("Close")} onClick={onClose}><X size={16} /></button>
      </div>
      <div ref={listRef} className="flex-1 space-y-1 overflow-y-auto p-3"
        onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
        {chat.more && <button className="btn-ghost mx-auto mb-2 block text-xs" onClick={() => { stick.current = false; void chat.loadOlder(); }}>{tr("Show earlier messages")}</button>}
        {chat.messages.length === 0 && <p className="mt-8 text-center text-sm text-slate-500">{tr("No messages yet. Say hi to everyone on this board.")}</p>}
        {chat.messages.map((m, i) => {
          const mine = m.author.id === meId;
          const prev = chat.messages[i - 1];
          const grouped = prev && prev.author.id === m.author.id && Date.parse(m.createdAt) - Date.parse(prev.createdAt) < 5 * 60 * 1000;
          const day = dayOf(m.createdAt);
          const showDay = day !== lastDay;
          lastDay = day;
          const src = chat.audioSrc(m);
          return (
            <div key={m.id}>
              {showDay && <p className="my-2 text-center text-[11px] font-medium uppercase tracking-wide text-slate-400">{day}</p>}
              <div className={`group flex items-end gap-2 ${mine ? "flex-row-reverse" : ""} ${grouped && !showDay ? "" : "mt-2"}`}>
                <div className="w-7 shrink-0">{!mine && (!grouped || showDay) && <Avatar name={m.author.name} color={m.author.color} src={m.author.avatar} size={28} />}</div>
                <div className={`flex max-w-[80%] flex-col gap-1 ${mine ? "items-end" : "items-start"}`}>
                  {(!grouped || showDay) && (
                    <span className="px-1 text-[11px] text-slate-500">{mine ? tr("You") : m.author.name} · {timeOf(m.createdAt)}</span>
                  )}
                  {src && <VoiceNote src={src} ms={m.audioMs} mine={mine} />}
                  {m.body && (
                    <p className={`whitespace-pre-wrap break-words rounded-2xl px-3 py-1.5 text-sm ${mine ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-800"}`}>{m.body}</p>
                  )}
                </div>
                {mine && (
                  <button className="btn-ghost p-1 text-slate-400 opacity-0 group-hover:opacity-100 max-sm:opacity-60" title={tr("Delete message")}
                    onClick={() => void chat.remove(m.id)}><Trash2 size={13} /></button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {error && <p className="px-3 pb-1 text-xs text-rose-600">{error}</p>}
      {signedIn ? (
        <div className="flex items-end gap-1.5 border-t border-slate-100 p-2">
          {recorder.state === "recording" ? (
            <>
              <button className="btn-ghost p-2 text-slate-500" title={tr("Discard recording")} onClick={() => recorder.stop(true)}><Trash2 size={18} /></button>
              <div className="flex flex-1 items-center gap-2 rounded-full bg-rose-50 px-3 py-2 text-sm text-rose-700">
                <span className="h-2 w-2 animate-pulse rounded-full bg-rose-600" />{" "}{tr("Recording {v0}", { v0: fmt(recorder.elapsed) })}
                <span className="ml-auto text-xs text-rose-500">{tr("max {v0}", { v0: fmt(CHAT_AUDIO_MAX_MS) })}</span>
              </div>
              <button className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white" title={tr("Send voice message")} onClick={recordToggle}>
                <Send size={16} />
              </button>
            </>
          ) : (
            <>
              <textarea rows={1} value={text} placeholder={tr("Message everyone on the board")}
                className="input max-h-32 min-h-[38px] flex-1 resize-none py-2 text-base sm:text-sm"
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); } }} />
              {text.trim() ? (
                <button className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white disabled:opacity-50" title={tr("Send")} disabled={sending} onClick={() => void submit()}>
                  <Send size={16} />
                </button>
              ) : (
                <button className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-50" title={tr("Record a voice message")} disabled={sending} onClick={recordToggle}>
                  {sending ? <Square size={14} /> : <Mic size={17} />}
                </button>
              )}
            </>
          )}
        </div>
      ) : (
        <p className="border-t border-slate-100 p-3 text-center text-sm text-slate-500">{tr("Sign in to chat.")}</p>
      )}
    </aside>
  );
}
