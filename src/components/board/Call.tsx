"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Expand, Mic, MicOff, Minimize2, Maximize2, MoveDiagonal2, Phone, PhoneOff, Shrink, Sparkles, UserPlus, Video, VideoOff, Volume2 } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import type { BoardSignal, CallPresence, Peer, Signal } from "./useBoard";
import { tr } from "@/lib/i18n";
import { CallEffectsPanel } from "./CallEffectsPanel";
import { NO_FX, fxOn, fxTrack, readBackgroundImage, readFx, saveBackgroundImage, writeFx, type CallFx, type FxTrack } from "./callEffects";
import { bubbleInfo, bubbleStartWidth, bubbleTiles, clampBubble, clampTileWidth, isBubbleDrag, type Point } from "@/lib/board/callBubble";
import { OPEN_CALL, callCircle, callIdOf, callMembers, joinableCalls, peopleOnBoard, waitingFor, type JoinableCall } from "@/lib/board/callGroup";

/**
 * Calls on a board, with audio and optional video: you pick whom to call among the people on the board.
 * Calling everyone starts the board's open call, which anyone on the board can join; calling some of them
 * starts a call only they can join. Either way the people called are rung, and more can be called later.
 *
 * Everyone in the call connects to everyone else directly (WebRTC mesh), which suits the handful of
 * people that usually work on a board together; past about six the uploads add up. Who is in which call
 * travels in presence (`call`, see lib/board/callGroup), and the WebRTC offers, answers and candidates travel over the board's
 * live connection as signals. Each pair negotiates once, with an audio and a video slot; muting and
 * turning the camera on or off only swap tracks, so offers never collide and nothing renegotiates.
 */

type Link = {
  pc: RTCPeerConnection;
  /** The side with the lower id makes the offer; the other answers. Nothing renegotiates after that. */
  caller: boolean;
  stream: MediaStream;
  audioSender: RTCRtpSender | null;
  videoSender: RTCRtpSender | null;
  /** Signals for this pair, handled one at a time so a candidate never lands before its offer. */
  queue: Promise<void>;
};

export type Remote = { clientId: number; name: string; color: string; avatar?: string | null; call: CallPresence; stream: MediaStream | null; state: RTCPeerConnectionState | "new" };

export const MESH_COMFORT = 6;
/** How long a call rings before it settles into the small "in a call" bar (it can still be joined). */
export const RING_MS = 45_000;

export type Person = Peer & { userId: string };

export function useCall(boardId: string, share: string | null, signal: BoardSignal, peers: Peer[], meId: string | null, setCallPresence: (p: CallPresence | null) => void) {
  const [joined, setJoined] = useState<CallPresence | null>(null);
  /** Calls I turned down or let ring out: no longer ringing, still joinable. */
  const [quiet, setQuiet] = useState<Set<string>>(new Set());
  /** People who turned down the call I'm in. */
  const [declined, setDeclined] = useState<Set<string>>(new Set());
  const circle = useRef<Set<string> | null>(null);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [streams, setStreams] = useState<Map<number, MediaStream>>(new Map());
  const [states, setStates] = useState<Map<number, RTCPeerConnectionState>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [relay, setRelay] = useState(true);
  const links = useRef(new Map<number, Link>());
  const localRef = useRef<MediaStream | null>(null);
  /** The camera itself. What the call sends and shows (in `localRef`) is this, or this with effects. */
  const camRef = useRef<MediaStreamTrack | null>(null);
  const fxRef = useRef<FxTrack | null>(null);
  const [fx, setFxState] = useState<CallFx>(NO_FX);
  const fxNow = useRef<CallFx>(NO_FX);
  useEffect(() => { const saved = readFx(); fxNow.current = saved; setFxState(saved); }, []);
  const ice = useRef<RTCIceServer[] | null>(null);
  const joinedRef = useRef<CallPresence | null>(null);
  joinedRef.current = joined;
  const joinableRef = useRef<JoinableCall<Peer>[]>([]);
  const peersRef = useRef(peers);
  peersRef.current = peers;
  /** When each person I'm waiting for was called (as far as this page knows). */
  const askedAt = useRef(new Map<string, number>());

  const q = share ? `?share=${encodeURIComponent(share)}` : "";
  const loadIce = useCallback(async () => {
    if (ice.current) return ice.current;
    try {
      const r = await fetch(`/api/boards/${boardId}/ice${q}`);
      const j = await r.json();
      ice.current = j.iceServers;
      setRelay(!!j.relay);
    } catch { ice.current = [{ urls: "stun:stun.cloudflare.com:3478" }]; setRelay(false); }
    return ice.current!;
  }, [boardId, q]);

  const publish = useCallback((p: CallPresence | null) => { setJoined(p); joinedRef.current = p; setCallPresence(p); }, [setCallPresence]);

  const dropLink = useCallback((id: number) => {
    const l = links.current.get(id);
    if (!l) return;
    l.pc.onicecandidate = null; l.pc.ontrack = null; l.pc.onnegotiationneeded = null; l.pc.onconnectionstatechange = null;
    l.pc.close();
    links.current.delete(id);
    setStreams((m) => { const n = new Map(m); n.delete(id); return n; });
    setStates((m) => { const n = new Map(m); n.delete(id); return n; });
  }, []);

  const makeLink = useCallback((id: number) => {
    const existing = links.current.get(id);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers: ice.current ?? [] });
    const stream = new MediaStream();
    const l: Link = { pc, caller: signal.clientId() < id, stream, audioSender: null, videoSender: null, queue: Promise.resolve() };
    links.current.set(id, l);
    pc.onicecandidate = ({ candidate }) => { if (candidate) signal.send({ kind: "rtc", to: id, candidate: candidate.toJSON() }); };
    pc.ontrack = ({ track }) => {
      if (!stream.getTracks().includes(track)) stream.addTrack(track);
      // A fresh MediaStream object makes React re-attach it to the elements.
      const refresh = () => setStreams((m) => new Map(m).set(id, new MediaStream(stream.getTracks())));
      track.onunmute = refresh;
      refresh();
    };
    pc.onconnectionstatechange = () => {
      setStates((m) => new Map(m).set(id, pc.connectionState));
      if (pc.connectionState === "failed" && l.caller) pc.restartIce();
    };
    if (l.caller) {
      const ls = localRef.current;
      l.audioSender = pc.addTransceiver("audio", { direction: "sendrecv" }).sender;
      l.videoSender = pc.addTransceiver("video", { direction: "sendrecv" }).sender;
      void l.audioSender.replaceTrack(ls?.getAudioTracks()[0] ?? null);
      void l.videoSender.replaceTrack(ls?.getVideoTracks()[0] ?? null);
      pc.onnegotiationneeded = async () => {
        try {
          await pc.setLocalDescription();
          signal.send({ kind: "rtc", to: id, description: pc.localDescription?.toJSON() });
        } catch (e) { console.warn("[call] offer failed", e); }
      };
    }
    setStates((m) => new Map(m).set(id, "new"));
    return l;
  }, [signal]);

  const handle = useCallback(async (l: Link, s: Signal) => {
    const { pc } = l;
    if (s.description) {
      const d = s.description as RTCSessionDescriptionInit;
      if (d.type === "offer") {
        if (l.caller) return; // Both think they call: can't happen with distinct ids, but never answer an offer as the caller.
        await pc.setRemoteDescription(d);
        // Send our tracks back in the slots the offer opened.
        const ls = localRef.current;
        for (const t of pc.getTransceivers()) {
          const kind = t.receiver.track.kind;
          t.direction = "sendrecv";
          if (kind === "audio") { l.audioSender = t.sender; await t.sender.replaceTrack(ls?.getAudioTracks()[0] ?? null); }
          if (kind === "video") { l.videoSender = t.sender; await t.sender.replaceTrack(ls?.getVideoTracks()[0] ?? null); }
        }
        await pc.setLocalDescription();
        signal.send({ kind: "rtc", to: s.from, description: pc.localDescription?.toJSON() });
      } else if (l.caller && pc.signalingState === "have-local-offer") {
        await pc.setRemoteDescription(d);
      }
    } else if (s.candidate) {
      try { await pc.addIceCandidate(s.candidate as RTCIceCandidateInit); } catch (e) { console.warn("[call] candidate", e); }
    }
  }, [signal]);

  // WebRTC signals from the others in the call.
  useEffect(() => signal.listen((s: Signal) => {
    if (s.kind === "call-ring") {
      setQuiet((q) => { if (!q.has(s.id as string)) return q; const n = new Set(q); n.delete(s.id as string); return n; });
      return;
    }
    if (s.kind === "call-decline") {
      if (joinedRef.current && s.id === callIdOf(joinedRef.current)) setDeclined((d) => new Set(d).add(s.sender.id));
      return;
    }
    if (s.kind !== "rtc" || !joinedRef.current) return;
    // In a call between chosen people, only they get a connection; the server vouches for who sent this.
    if (circle.current && !circle.current.has(s.sender.id)) return;
    const l = makeLink(s.from);
    l.queue = l.queue.then(() => handle(l, s)).catch((e) => console.warn("[call] signaling failed", e));
  }), [signal, makeLink, handle]);

  // Connect to everyone in the call, and let go of whoever left it.
  const joinedId = joined ? callIdOf(joined) : null;
  const joinedTo = joined?.to;
  const joinable = useMemo(() => (joined || !meId ? [] : joinableCalls(meId, peers)), [joined, meId, peers]);
  // The call I'm in, or else the first one I could join.
  const inCall = useMemo(
    () => (joinedId && meId ? callMembers(joinedId, meId, joinedTo ?? [], peers) : joinable[0]?.members ?? []),
    [joinedId, joinedTo, meId, peers, joinable]);
  circle.current = joined && meId && joinedId !== OPEN_CALL ? callCircle(meId, joined.to ?? [], peers.filter((p) => p.call && callIdOf(p.call) === joinedId)) : null;
  // Name everyone the call takes in as called by me too, so it holds together when whoever called them leaves.
  useEffect(() => {
    const j = joinedRef.current, c = circle.current;
    if (!j || !c || !meId) return;
    const all = [...c].filter((u) => u !== meId);
    if (all.some((u) => !(j.to ?? []).includes(u))) publish({ ...j, to: all });
  });
  useEffect(() => {
    if (!joined) return;
    const ids = new Set(inCall.map((p) => p.clientId));
    ids.forEach((id) => makeLink(id));
    Array.from(links.current.keys()).forEach((id) => { if (!ids.has(id)) dropLink(id); });
  }, [joined, inCall, makeLink, dropLink]);

  /** Puts the right picture in the call: the camera, the camera with effects, or none. */
  const syncVideo = useCallback(() => {
    const s = localRef.current;
    if (!s) return;
    const cam = camRef.current, f = fxNow.current;
    const withFx = !!cam && fxOn(f);
    if (withFx) {
      if (fxRef.current) fxRef.current.set(f, readBackgroundImage());
      else fxRef.current = fxTrack(cam!, f, readBackgroundImage(), (what) => setError(what === "mask" ? tr("Couldn't load the masks.") : tr("Couldn't load the background, so it covers the whole picture.")));
    }
    const want = withFx ? fxRef.current!.track : cam;
    const cur = s.getVideoTracks()[0] ?? null;
    if (cur !== want) {
      if (cur) s.removeTrack(cur);
      if (want) s.addTrack(want);
      links.current.forEach((l) => void l.videoSender?.replaceTrack(want));
      setLocal(new MediaStream(s.getTracks()));
    }
    if (!withFx) { fxRef.current?.stop(); fxRef.current = null; }
  }, []);

  /** Chooses the background and mask for my camera; kept for the next call on this device. */
  const setFx = useCallback((next: CallFx) => {
    fxNow.current = next; setFxState(next); writeFx(next);
    syncVideo();
  }, [syncVideo]);

  const hush = useCallback((id: string) => setQuiet((q) => (q.has(id) ? q : new Set(q).add(id))), []);

  const leave = useCallback(() => {
    // Having left, I'm not rung for it again.
    if (joinedRef.current) hush(callIdOf(joinedRef.current));
    askedAt.current.clear();
    Array.from(links.current.keys()).forEach(dropLink);
    fxRef.current?.stop(); fxRef.current = null;
    camRef.current?.stop(); camRef.current = null;
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    setLocal(null);
    setDeclined(new Set());
    publish(null);
  }, [dropLink, publish, hush]);

  /** Joins `target`, or the first call there is to join, or else starts the board's open call. */
  const join = useCallback(async (video: boolean, target?: { id: string; to: string[] }): Promise<void> => {
    const t = target ?? joinableRef.current[0] ?? { id: OPEN_CALL, to: [] };
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) { setError(tr("This browser can't make calls (it needs a secure https page).")); return; }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: video ? { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } } : false,
      });
    } catch (e) {
      const name = (e as Error).name;
      if (video && name !== "NotAllowedError") return join(false, t);
      setError(name === "NotAllowedError" ? tr("Allow the microphone (and camera) for this site to join the call.") : tr("Couldn't reach a microphone."));
      return;
    }
    await loadIce();
    const cam = stream.getVideoTracks()[0] ?? null;
    if (cam) stream.removeTrack(cam);
    camRef.current = cam;
    localRef.current = stream;
    setLocal(stream);
    syncVideo();
    publish({ video: !!cam, muted: false, since: Date.now(), id: t.id, to: t.to });
  }, [loadIce, publish, syncVideo]);

  /** Calls `userIds`. With `everyone` it is the board's open call, which anyone on the board can join; otherwise only they can. */
  const start = useCallback((video: boolean, userIds: string[], everyone: boolean) => {
    const id = everyone ? OPEN_CALL : `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    return join(video, { id, to: userIds });
  }, [join]);

  /** Calls more people into the call I'm in. */
  const invite = useCallback((userIds: string[]) => {
    const j = joinedRef.current;
    if (!j) return;
    setDeclined((d) => { const n = new Set(d); userIds.forEach((u) => n.delete(u)); return n; });
    userIds.forEach((u) => askedAt.current.set(u, Date.now()));
    publish({ ...j, to: Array.from(new Set([...(j.to ?? []), ...userIds])) });
    // Someone who turned the call down, or let it ring out, is rung again.
    peersRef.current.forEach((p) => { if (p.userId && userIds.includes(p.userId)) signal.send({ kind: "call-ring", to: p.clientId, id: callIdOf(j) }); });
  }, [publish, signal]);

  /** Turns a ringing call down. It stays joinable from the board. */
  const decline = useCallback((c: JoinableCall<Peer>) => {
    hush(c.id);
    c.members.forEach((m) => signal.send({ kind: "call-decline", to: m.clientId, id: c.id }));
  }, [hush, signal]);

  const toggleMute = useCallback(() => {
    const j = joinedRef.current, s = localRef.current;
    if (!j || !s) return;
    const muted = !j.muted;
    s.getAudioTracks().forEach((t) => (t.enabled = !muted));
    publish({ ...j, muted });
  }, [publish]);

  const toggleVideo = useCallback(async () => {
    const j = joinedRef.current, s = localRef.current;
    if (!j || !s) return;
    if (j.video) {
      camRef.current?.stop(); camRef.current = null;
      syncVideo();
      publish({ ...j, video: false });
      return;
    }
    try {
      const v = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } } });
      camRef.current = v.getVideoTracks()[0];
      syncVideo();
      publish({ ...j, video: true });
    } catch {
      setError(tr("Allow the camera for this site to turn on video."));
    }
  }, [publish, syncVideo]);

  // Leave cleanly when the page goes away.
  useEffect(() => {
    const bye = () => { if (joinedRef.current) leave(); };
    window.addEventListener("pagehide", bye);
    return () => { window.removeEventListener("pagehide", bye); bye(); };
  }, [leave]);

  // A call that ended can ring again later.
  useEffect(() => {
    setQuiet((q) => (Array.from(q).every((id) => joinable.some((c) => c.id === id)) ? q : new Set(Array.from(q).filter((id) => joinable.some((c) => c.id === id)))));
  }, [joinable]);

  const others = useMemo(() => peopleOnBoard(meId, peers) as Person[], [meId, peers]);
  /** People called into my call who haven't joined, as long as they are on the board. */
  const waiting = useMemo(() => {
    if (!joinedId || !meId) return [] as Person[];
    const ids = waitingFor(meId, joinedId, joinedTo ?? [], peers);
    return others.filter((p) => ids.has(p.userId));
  }, [joinedId, joinedTo, meId, peers, others]);
  joinableRef.current = joinable;
  const ringing = useMemo(() => joinable.filter((c) => c.rings && !quiet.has(c.id)), [joinable, quiet]);

  const remotes: Remote[] = (joined ? inCall : []).map((p) => ({
    clientId: p.clientId, name: p.name, color: p.color, avatar: p.avatar, call: p.call!,
    stream: streams.get(p.clientId) ?? null, state: states.get(p.clientId) ?? "new",
  }));

  return {
    joined, local, remotes, inCall, error, setError, relay, join, leave, toggleMute, toggleVideo,
    /** True in a call only the people called can join. */
    chosen: !!joined && joinedId !== OPEN_CALL,
    /** The background and mask on my camera. */
    fx, setFx,
    start, invite, decline, hush, joinable, ringing, others, waiting, declined, askedAt,
  };
}

export type CallApi = ReturnType<typeof useCall>;

/** Plays a stream. Video is muted; sound plays from a separate audio element so a hidden video never silences it. */
function MediaView({ stream, kind, mirror, onBlocked }: { stream: MediaStream; kind: "video" | "audio"; mirror?: boolean; onBlocked?: () => void }) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    el.play().catch(() => onBlocked?.());
  }, [stream, onBlocked]);
  if (kind === "audio") return <audio ref={ref} autoPlay playsInline />;
  return <video ref={ref} autoPlay playsInline muted className={`h-full w-full object-cover ${mirror ? "-scale-x-100" : ""}`} />;
}

function Tile({ name, label, color, avatar, stream, video, muted, mirror, connecting, big, fill, bare, width }: {
  name: string; label?: string; color: string; avatar?: string | null; stream: MediaStream | null; video: boolean; muted: boolean; mirror?: boolean; connecting?: boolean; big: boolean;
  /** Takes all the room its cell gives it (the large view). */
  fill?: boolean;
  /** Only the picture, no name (the minimized bubble). "plain" leaves the muted mark out as well. */
  bare?: boolean | "plain";
  /** A set width in pixels, 4:3 (the minimized bubble, which can be resized). */
  width?: number;
}) {
  const hasVideo = video && !!stream && stream.getVideoTracks().some((t) => t.readyState === "live");
  return (
    <div className={`relative overflow-hidden bg-slate-800 ${width ? "rounded-xl" : "rounded-lg"} ${fill ? "h-full min-h-0 w-full" : big ? "aspect-video w-full shrink-0" : width ? "shrink-0" : "h-20 w-28 shrink-0 sm:h-24 sm:w-36"}`}
      style={width ? { width, height: Math.round(width * 0.75) } : undefined}>
      {hasVideo ? <MediaView stream={stream!} kind="video" mirror={mirror} /> : (
        <div className="flex h-full w-full items-center justify-center"><Avatar name={name} color={color} src={avatar} size={fill ? 88 : big ? 56 : width ? Math.round(Math.max(24, Math.min(width * 0.4, 88))) : 36} /></div>
      )}
      {bare === "plain" ? null : bare ? muted && <span className="absolute bottom-1 left-1 rounded-full bg-black/50 p-1 text-rose-300"><MicOff size={11} /></span> : (
        <div className={`absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1 pt-3 text-white ${fill ? "px-3 pb-2 text-sm" : "text-[11px]"}`}>
          {muted && <MicOff size={11} className="shrink-0 text-rose-300" />}
          <span className="truncate">{label ?? (connecting ? tr("{name} · connecting…", { name }) : name)}</span>
        </div>
      )}
    </div>
  );
}

const firstNames = (people: { name: string }[]) => {
  const names = people.map((p) => p.name.split(" ")[0]);
  return names.length === 1 ? names[0] : names.length === 2 ? tr("{a} and {b}", { a: names[0], b: names[1] }) : tr("{v0} and {v1} others", { v0: names[0], v1: names.length - 1 });
};

/** A soft two-note ring while `on`. Silent where the browser won't play sound before a tap. */
function useRingTone(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    let ctx: AudioContext;
    try { ctx = new AC(); } catch { return; }
    const ring = () => {
      if (ctx.state !== "running") return;
      [520, 660].forEach((hz, i) => {
        const at = ctx.currentTime + i * 0.25, o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = hz;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.08, at + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
        o.connect(g).connect(ctx.destination);
        o.start(at); o.stop(at + 0.25);
      });
    };
    void ctx.resume().then(ring).catch(() => {});
    const every = setInterval(ring, 2500);
    return () => { clearInterval(every); void ctx.close().catch(() => {}); };
  }, [on]);
}

/** Someone is calling me: answer or decline. Settles into the small bar after a while. */
function Ring({ call, c }: { call: CallApi; c: JoinableCall<Peer> }) {
  const { hush } = call;
  useEffect(() => { const t = setTimeout(() => hush(c.id), RING_MS); return () => clearTimeout(t); }, [hush, c.id]);
  const who = firstNames(c.members);
  const first = c.members[0];
  return (
    <div data-call-ring className="pointer-events-auto flex w-72 max-w-[calc(100vw-24px)] items-center gap-3 rounded-2xl bg-slate-900/95 p-3 text-white shadow-2xl">
      <span className="relative shrink-0">
        <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/50" />
        <span className="relative block"><Avatar name={first.name} color={first.color} src={first.avatar} size={40} /></span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{c.members.length === 1 ? tr("{who} is calling you", { who }) : tr("{who} are calling you", { who })}</p>
        <div className="mt-2 flex items-center gap-1.5">
          <button className="flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-medium hover:bg-emerald-500" onClick={() => void call.join(false, c)}><Phone size={13} />{" "}{tr("Answer")}</button>
          <button className="rounded-full bg-emerald-600 p-1.5 hover:bg-emerald-500" title={tr("Answer with video")} onClick={() => void call.join(true, c)}><Video size={14} /></button>
          <button className="ml-auto flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1.5 text-xs font-medium hover:bg-rose-500" onClick={() => call.decline(c)}><PhoneOff size={13} />{" "}{tr("Decline")}</button>
        </div>
      </div>
    </div>
  );
}

/** Calls I'm not in: the ones ringing me, and a small bar to join the others. */
export function CallInvite({ call, compact }: { call: CallApi; compact: boolean }) {
  useRingTone(!call.joined && call.ringing.length > 0);
  if (call.joined) return null;
  return (
    <>
      {call.joinable.filter((c) => c.members.length > 0).map((c) => call.ringing.includes(c) ? <Ring key={c.id} call={call} c={c} /> : (
        <div key={c.id} className={`pointer-events-auto flex items-center gap-2 rounded-full bg-emerald-600 py-1 pl-3 pr-1 text-sm text-white shadow-lg ${compact ? "text-xs" : ""}`}>
          <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
          <span className="truncate">{c.members.length === 1 ? tr("{who} is in a call", { who: firstNames(c.members) }) : tr("{who} are in a call", { who: firstNames(c.members) })}</span>
          <button className="flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 hover:bg-white/30" onClick={() => void call.join(false, c)}><Phone size={13} />{" "}{tr("Join")}</button>
          <button className="flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 hover:bg-white/30" title={tr("Join with video")} onClick={() => void call.join(true, c)}><Video size={13} /></button>
        </div>
      ))}
    </>
  );
}

function Tick({ on }: { on: boolean }) {
  return (
    <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 dark:border-slate-600"}`}>
      {on && <Check size={12} strokeWidth={3} />}
    </span>
  );
}

/** Pick whom to call among the people on the board, then start with voice or video. */
function CallPicker({ call, onClose }: { call: CallApi; onClose: () => void }) {
  // Kept as who is left out, so someone who opens the board meanwhile is included like everyone else.
  const [out, setOut] = useState<Set<string>>(new Set());
  const picked = call.others.filter((p) => !out.has(p.userId));
  const everyone = picked.length === call.others.length;
  const alone = call.others.length === 0;
  const go = (video: boolean) => { onClose(); void call.start(video, picked.map((p) => p.userId), everyone); };
  const row = "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800";
  return (
    <div data-call-picker>
      {alone ? <p className="px-2 py-1.5 text-sm text-slate-500">{tr("Nobody else is on this board right now. Start a call and whoever opens the board can join.")}</p> : (
        <>
          <p className="px-2 pb-1 pt-1.5 text-xs font-medium text-slate-500">{tr("Who do you want to call?")}</p>
          <button role="checkbox" aria-checked={everyone} className={`${row} font-medium`} onClick={() => setOut(everyone ? new Set(call.others.map((p) => p.userId)) : new Set())}>
            <Tick on={everyone} />{tr("Everyone on the board")}
          </button>
          <div className="max-h-56 overflow-y-auto">
            {call.others.map((p) => {
              const on = !out.has(p.userId);
              return (
                <button key={p.userId} role="checkbox" aria-checked={on} className={row}
                  onClick={() => setOut((o) => { const n = new Set(o); if (on) n.add(p.userId); else n.delete(p.userId); return n; })}>
                  <Tick on={on} /><Avatar name={p.name} color={p.color} src={p.avatar} size={22} /><span className="truncate">{p.name}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
      <div className="mt-1 flex gap-1 border-t border-slate-200 px-1 pt-1.5 dark:border-slate-700">
        <button className="btn-ghost flex-1 justify-center whitespace-nowrap px-2 disabled:opacity-40" disabled={!alone && picked.length === 0} onClick={() => go(false)}><Phone size={16} />{" "}{tr("Voice call")}</button>
        <button className="btn-ghost flex-1 justify-center whitespace-nowrap px-2 disabled:opacity-40" disabled={!alone && picked.length === 0} onClick={() => go(true)}><Video size={16} />{" "}{tr("Video call")}</button>
      </div>
      {!alone && (
        <p className="px-2 pb-1 pt-1 text-xs text-slate-500">
          {picked.length === 0 ? tr("Pick at least one person.") : everyone ? tr("Everyone on this board can see the call and join.") : tr("Only the people you pick can join. You can call more people later.")}
        </p>
      )}
    </div>
  );
}

/** Where someone I'm waiting for stands: still ringing, turned it down, or didn't pick up. */
function waitState(call: CallApi, userId: string, now: number): "calling" | "declined" | "none" {
  if (call.declined.has(userId)) return "declined";
  const asked = call.askedAt.current;
  if (!asked.has(userId)) asked.set(userId, now);
  return now - asked.get(userId)! < RING_MS ? "calling" : "none";
}

/** Re-renders now and then, so "calling…" turns into "no answer" on time. */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

/** The people on the board who aren't in my call, each with a button to call them into it. */
function AddPeople({ call, dark }: { call: CallApi; dark?: boolean }) {
  const now = useNow(call.waiting.length > 0);
  const inIt = new Set(call.remotes.map((r) => peopleKey(call, r.clientId)));
  const rest = call.others.filter((p) => !inIt.has(p.userId));
  const muted = dark ? "text-slate-300" : "text-slate-500";
  if (rest.length === 0) return <p className={`px-2 py-1.5 text-xs ${muted}`}>{call.others.length ? tr("Everyone on the board is in the call.") : tr("Nobody else is on this board right now.")}</p>;
  return (
    <div data-call-add>
      <p className={`px-2 pb-1 pt-1.5 text-xs font-medium ${muted}`}>{tr("Add people to the call")}</p>
      <div className="max-h-48 overflow-y-auto">
        {rest.map((p) => {
          const st = call.waiting.includes(p) ? waitState(call, p.userId, now) : null;
          return (
            <div key={p.userId} className="flex items-center gap-2 px-2 py-1 text-sm">
              <Avatar name={p.name} color={p.color} src={p.avatar} size={22} />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              {st === "calling" ? <span className={`text-xs ${muted}`}>{tr("Calling…")}</span> : (
                <button className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-white ${dark ? "bg-emerald-600 hover:bg-emerald-500" : "bg-emerald-600 hover:bg-emerald-700"}`}
                  onClick={() => call.invite([p.userId])}>
                  <Phone size={12} />{" "}{st ? tr("Call again") : tr("Call")}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const peopleKey = (call: CallApi, clientId: number) => call.inCall.find((p) => p.clientId === clientId)?.userId ?? "";

/** What the phone button in the board's header opens. */
export function CallMenu({ call, onClose }: { call: CallApi; onClose: () => void }) {
  if (call.joined) return (
    <>
      <AddPeople call={call} />
      <button className="btn-ghost mt-1 w-full justify-start text-rose-600" onClick={() => { onClose(); call.leave(); }}><PhoneOff size={16} />{" "}{tr("Leave call")}</button>
    </>
  );
  const c = call.joinable.find((x) => x.members.length > 0);
  if (!c) return <CallPicker call={call} onClose={onClose} />;
  return (
    <>
      <button className="btn-ghost w-full justify-start" onClick={() => { onClose(); void call.join(false, c); }}><Phone size={16} /> {tr("Join with audio")}</button>
      <button className="btn-ghost w-full justify-start" onClick={() => { onClose(); void call.join(true, c); }}><Video size={16} /> {tr("Join with video")}</button>
      <p className="px-3 pb-1 text-xs text-slate-500">{tr("{length} on the call now.", { length: c.members.length })}</p>
    </>
  );
}

/** The call while I'm in it: everyone's tiles and the controls. */
export function CallDock({ call, me }: { call: CallApi; me: { name: string; color: string; avatar?: string | null } | null }) {
  const [small, setSmall] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [adding, setAdding] = useState(false);
  const [effects, setEffects] = useState(false);
  const onBlocked = useCallback(() => setBlocked(true), []);
  /** The large view: the call over the board, with everyone in a grid. */
  const [large, setLarge] = useState(false);
  const now = useNow(!!call.joined && call.waiting.length > 0);
  const inCallNow = !!call.joined;
  // Minimized, the call is a bubble with only the cameras. It can be dragged anywhere and stays there for the rest of the call.
  const mini = small && !large && !call.error;
  const bubble = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Point | null>(null);
  const drag = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null);
  const fit = useCallback((p: Point) => {
    const r = bubble.current?.getBoundingClientRect();
    return clampBubble(p, { w: r?.width ?? 0, h: r?.height ?? 0 }, { w: window.innerWidth, h: window.innerHeight });
  }, []);
  /** The width of one tile in the bubble, once it has been resized from its corner. Bigger shows more. */
  const [tileW, setTileW] = useState<number | null>(null);
  const sizing = useRef<{ px: number; w: number; n: number } | null>(null);
  useEffect(() => { if (!inCallNow) { setPos(null); setTileW(null); setSmall(false); } }, [inCallNow]);
  useEffect(() => {
    const el = bubble.current;
    if (!mini || !el) return;
    // The screen turns or the bubble grows as people join: keep all of it on screen.
    const refit = () => setPos((p) => { if (!p) return p; const q = fit(p); return q.x === p.x && q.y === p.y ? p : q; });
    const ro = new ResizeObserver(refit);
    ro.observe(el);
    window.addEventListener("resize", refit);
    return () => { ro.disconnect(); window.removeEventListener("resize", refit); };
  }, [mini, fit]);
  useEffect(() => {
    if (!large || !inCallNow) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setLarge(false); } };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [large, inCallNow]);
  if (!call.joined) return null;
  const j = call.joined;
  const count = call.remotes.length + 1;
  // One other person gets a big tile, unless a panel is open and needs the room.
  const focus = call.remotes.length === 1 && !large && !adding && !effects;
  const tiles = count + call.waiting.length;
  const cols = large ? Math.min(tiles, tiles <= 2 ? 2 : Math.ceil(Math.sqrt(tiles))) : 0;
  const open = (which: "adding" | "effects") => {
    setSmall(false);
    setAdding(which === "adding" && !adding);
    setEffects(which === "effects" && !effects);
  };
  if (mini) {
    const { shown, more } = bubbleTiles(call.remotes);
    const n = shown.length + 1;
    const w = clampTileWidth(tileW ?? bubbleStartWidth(window.innerWidth), n, window.innerWidth);
    const info = bubbleInfo(w);
    const bare = info.names ? false : info.muted ? true : "plain";
    const expand = () => {
      if (blocked) { document.querySelectorAll("audio").forEach((a) => void a.play().catch(() => {})); setBlocked(false); }
      setSmall(false);
    };
    // Buttons on the bubble: a press on one neither drags the bubble nor opens the panel.
    const own = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation() };
    const ctl = "rounded-full p-1.5";
    return (
      <div ref={bubble} data-call-dock="small" data-call-bubble={info.level} role="button" tabIndex={0} aria-label={tr("Show the call")} title={tr("Drag to move, tap to show the call")}
        className={`group pointer-events-auto flex cursor-grab touch-none select-none flex-col gap-1 rounded-xl active:cursor-grabbing ${pos ? "fixed z-50" : "relative"}`}
        style={pos ? { left: pos.x, top: pos.y } : undefined}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); expand(); } }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const r = e.currentTarget.getBoundingClientRect();
          drag.current = { px: e.clientX, py: e.clientY, x: r.left, y: r.top, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.px, dy = e.clientY - d.py;
          if (!d.moved && !isBubbleDrag(dx, dy)) return;
          d.moved = true;
          setPos(fit({ x: d.x + dx, y: d.y + dy }));
        }}
        onPointerUp={() => { const d = drag.current; drag.current = null; if (d && !d.moved) expand(); }}
        onPointerCancel={() => { drag.current = null; }}>
        {call.remotes.map((r) => r.stream && <MediaView key={r.clientId} stream={r.stream} kind="audio" onBlocked={onBlocked} />)}
        <div className="relative flex gap-1 rounded-xl shadow-2xl ring-1 ring-black/10">
          {shown.map((r) => (
            <Tile key={r.clientId} name={r.name} color={r.color} avatar={r.avatar} stream={r.stream} video={r.call.video} muted={r.call.muted}
              connecting={r.state !== "connected"} big={false} bare={bare} width={w} />
          ))}
          <div className="relative">
            <Tile name={me?.name ?? tr("You")} label={tr("You")} color={me?.color ?? "#64748b"} avatar={me?.avatar} stream={call.local} video={j.video} muted={j.muted} mirror big={false} bare={bare} width={w} />
            {more > 0 && <span className={`absolute right-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white ${info.names ? "top-1" : "bottom-1"}`}>+{more}</span>}
          </div>
          {/* The corner to resize from: a bigger bubble shows more. */}
          <span role="separator" aria-label={tr("Resize")} title={tr("Drag to resize. Bigger shows more.")}
            className="absolute -bottom-1.5 -right-1.5 flex h-6 w-6 cursor-nwse-resize items-center justify-center rounded-full bg-slate-900/80 text-white shadow [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              // From here the bubble keeps its top-left corner, so it grows towards the pointer.
              const r = bubble.current?.getBoundingClientRect();
              if (r && !pos) setPos({ x: Math.round(r.left), y: Math.round(r.top) });
              sizing.current = { px: e.clientX, w, n };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const z = sizing.current;
              if (!z) return;
              e.stopPropagation();
              setTileW(clampTileWidth(z.w + (e.clientX - z.px) / z.n, z.n, window.innerWidth));
            }}
            onPointerUp={(e) => { e.stopPropagation(); sizing.current = null; }}
            onPointerCancel={() => { sizing.current = null; }}>
            <MoveDiagonal2 size={12} />
          </span>
        </div>
        {info.controls && (
          <div className="flex items-center gap-1 rounded-full bg-slate-900/95 p-1 text-white shadow-lg">
            <span className="mr-auto flex items-center gap-1.5 whitespace-nowrap pl-2 text-xs text-slate-300"><span className="h-2 w-2 rounded-full bg-emerald-400" />{" "}{tr("{count} in call", { count })}</span>
            <button {...own} className={`${ctl} ${j.muted ? "bg-rose-500" : "bg-white/15 hover:bg-white/25"}`} title={j.muted ? tr("Unmute") : tr("Mute")} onClick={call.toggleMute}>
              {j.muted ? <MicOff size={14} /> : <Mic size={14} />}
            </button>
            <button {...own} className={`${ctl} ${j.video ? "bg-white/15 hover:bg-white/25" : "bg-white/5 text-slate-300 hover:bg-white/15"}`} title={j.video ? tr("Turn camera off") : tr("Turn camera on")} onClick={() => void call.toggleVideo()}>
              {j.video ? <Video size={14} /> : <VideoOff size={14} />}
            </button>
            <button {...own} className={`${ctl} bg-white/5 text-slate-300 hover:bg-white/15`} title={tr("Show the call")} onClick={expand}><Maximize2 size={14} /></button>
            <button {...own} className={`${ctl} bg-rose-600 hover:bg-rose-500`} title={tr("Leave call")} onClick={call.leave}><PhoneOff size={14} /></button>
          </div>
        )}
        {blocked && <span className="absolute -left-1.5 -top-1.5 rounded-full bg-amber-500 p-1 text-white shadow" title={tr("Tap to hear the call")}><Volume2 size={12} /></span>}
        {!info.controls && (
          <button {...own} className="absolute -right-1.5 -top-1.5 rounded-full bg-rose-600 p-1.5 text-white shadow-lg hover:bg-rose-500 focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
            title={tr("Leave call")} aria-label={tr("Leave call")} onClick={call.leave}>
            <PhoneOff size={12} />
          </button>
        )}
      </div>
    );
  }
  return (
    <div data-call-dock={large ? "large" : "corner"}
      className={`pointer-events-auto flex flex-col gap-2 bg-slate-900/95 p-2 text-white shadow-2xl ${large
        ? "fixed inset-2 z-50 rounded-2xl sm:inset-6 sm:p-3"
        : "max-w-[calc(100vw-24px)] rounded-xl sm:w-auto"}`}>
      {/* Everyone's sound, always playing, whatever is shown. */}
      {call.remotes.map((r) => r.stream && <MediaView key={r.clientId} stream={r.stream} kind="audio" onBlocked={onBlocked} />)}
      {(
        <div className={large ? "grid min-h-0 flex-1 auto-rows-fr gap-2 max-sm:!grid-cols-1" : `flex gap-2 ${focus ? "w-72 flex-col sm:w-80" : "max-w-[min(36rem,calc(100vw-40px))] overflow-x-auto"}`}
          style={large ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined}>
          {call.remotes.map((r) => (
            <Tile key={r.clientId} name={r.name} color={r.color} avatar={r.avatar} stream={r.stream} video={r.call.video} muted={r.call.muted}
              connecting={r.state !== "connected"} big={focus} fill={large} />
          ))}
          {call.waiting.map((p) => {
            const st = waitState(call, p.userId, now);
            const first = p.name.split(" ")[0];
            return (
              <div key={p.userId} className={`opacity-60 ${large ? "min-h-0" : "shrink-0"}`} data-call-waiting={st}>
                <Tile name={p.name} label={st === "declined" ? tr("{name} · declined", { name: first }) : st === "none" ? tr("{name} · no answer", { name: first }) : tr("{name} · calling…", { name: first })}
                  color={p.color} avatar={p.avatar} stream={null} video={false} muted={false} big={false} fill={large} />
              </div>
            );
          })}
          <Tile name={me?.name ?? tr("You")} label={tr("You")} color={me?.color ?? "#64748b"} avatar={me?.avatar} stream={call.local} video={j.video} muted={j.muted} mirror big={false} fill={large} />
        </div>
      )}
      {call.remotes.length === 0 && (
        <p className="max-w-72 px-1 text-xs text-slate-300">
          {call.chosen ? tr("Waiting for them to answer. Only the people called can join.") : tr("Waiting for others to join. Everyone on the board sees the call and can join.")}
        </p>
      )}
      {(adding || effects) && (
        <div className={large ? "absolute bottom-16 right-3 z-10 max-h-[calc(100%-5rem)] overflow-y-auto rounded-xl bg-slate-900 p-1 shadow-2xl ring-1 ring-white/10" : "max-h-[calc(100dvh-17rem)] overflow-y-auto rounded-lg"}>
          {adding && <div className="w-72 max-w-full rounded-lg bg-white/10 py-1"><AddPeople call={call} dark /></div>}
          {effects && <CallEffectsPanel call={call} />}
        </div>
      )}
      {count > MESH_COMFORT && <p className="px-1 text-xs text-amber-300">{tr("Calls work best with up to {MESH_COMFORT} people.", { MESH_COMFORT })}</p>}
      {!call.relay && call.remotes.some((r) => r.state === "failed") && (
        <p className="px-1 text-xs text-amber-300">{tr("Couldn't connect to someone. Their network may block calls.")}</p>
      )}
      {blocked && (
        <button className="flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-2 py-1.5 text-xs font-medium text-white"
          onClick={() => { document.querySelectorAll("audio").forEach((a) => void a.play().catch(() => {})); setBlocked(false); }}>
          <Volume2 size={14} />{" "}{tr("Tap to hear the call")}
        </button>
      )}
      {call.error && <p className="px-1 text-xs text-rose-300">{call.error}</p>}
      <div className="flex items-center gap-1.5">
        <span className="mr-auto flex items-center gap-1.5 px-1 text-xs text-slate-300"><span className="h-2 w-2 rounded-full bg-emerald-400" />{" "}{tr("{count} in call", { count })}</span>
        <button className={`rounded-full p-2 ${j.muted ? "bg-rose-500" : "bg-white/15 hover:bg-white/25"}`} title={j.muted ? tr("Unmute") : tr("Mute")} onClick={call.toggleMute}>
          {j.muted ? <MicOff size={16} /> : <Mic size={16} />}
        </button>
        <button className={`rounded-full p-2 ${j.video ? "bg-white/15 hover:bg-white/25" : "bg-white/5 text-slate-300 hover:bg-white/15"}`} title={j.video ? tr("Turn camera off") : tr("Turn camera on")} onClick={() => void call.toggleVideo()}>
          {j.video ? <Video size={16} /> : <VideoOff size={16} />}
        </button>
        <button className={`rounded-full p-2 ${effects ? "bg-white/25" : fxOn(call.fx) ? "bg-emerald-600/70 hover:bg-emerald-600" : "bg-white/5 text-slate-300 hover:bg-white/15"}`} title={tr("Backgrounds and masks")} onClick={() => open("effects")}>
          <Sparkles size={16} />
        </button>
        <button className={`rounded-full p-2 ${adding ? "bg-white/25" : "bg-white/5 text-slate-300 hover:bg-white/15"}`} title={tr("Add people to the call")} onClick={() => open("adding")}>
          <UserPlus size={16} />
        </button>
        {!large && (
          <button className="rounded-full bg-white/5 p-2 text-slate-300 hover:bg-white/15" title={tr("Make smaller")} onClick={() => { setAdding(false); setEffects(false); setSmall(true); }}>
            <Minimize2 size={16} />
          </button>
        )}
        <button className={`rounded-full p-2 ${large ? "bg-white/25" : "bg-white/5 text-slate-300 hover:bg-white/15"}`} title={large ? tr("Back to the corner") : tr("Large view")} onClick={() => { setSmall(false); setLarge((v) => !v); }}>
          {large ? <Shrink size={16} /> : <Expand size={16} />}
        </button>
        <button className="rounded-full bg-rose-600 p-2 hover:bg-rose-500" title={tr("Leave call")} onClick={call.leave}><PhoneOff size={16} /></button>
      </div>
    </div>
  );
}
