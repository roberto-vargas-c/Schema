"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mic, MicOff, Minimize2, Maximize2, Phone, PhoneOff, Video, VideoOff, Volume2 } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import type { BoardSignal, CallPresence, Peer, Signal } from "./useBoard";
import { tr } from "@/lib/i18n";

/**
 * The board's call: a huddle anyone on the board can join, with audio and optional video.
 *
 * Everyone in the call connects to everyone else directly (WebRTC mesh), which suits the handful of
 * people that usually work on a board together; past about six the uploads add up. Who is in the call
 * travels in presence (`call`), and the WebRTC offers, answers and candidates travel over the board's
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

export function useCall(boardId: string, share: string | null, signal: BoardSignal, peers: Peer[], setCallPresence: (p: CallPresence | null) => void) {
  const [joined, setJoined] = useState<CallPresence | null>(null);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [streams, setStreams] = useState<Map<number, MediaStream>>(new Map());
  const [states, setStates] = useState<Map<number, RTCPeerConnectionState>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [relay, setRelay] = useState(true);
  const links = useRef(new Map<number, Link>());
  const localRef = useRef<MediaStream | null>(null);
  const ice = useRef<RTCIceServer[] | null>(null);
  const joinedRef = useRef<CallPresence | null>(null);
  joinedRef.current = joined;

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
    if (s.kind !== "rtc" || !joinedRef.current) return;
    const l = makeLink(s.from);
    l.queue = l.queue.then(() => handle(l, s)).catch((e) => console.warn("[call] signaling failed", e));
  }), [signal, makeLink, handle]);

  // Connect to everyone in the call, and let go of whoever left it.
  const inCall = useMemo(() => peers.filter((p) => p.call), [peers]);
  useEffect(() => {
    if (!joined) return;
    const ids = new Set(inCall.map((p) => p.clientId));
    ids.forEach((id) => makeLink(id));
    Array.from(links.current.keys()).forEach((id) => { if (!ids.has(id)) dropLink(id); });
  }, [joined, inCall, makeLink, dropLink]);

  const leave = useCallback(() => {
    Array.from(links.current.keys()).forEach(dropLink);
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    setLocal(null);
    publish(null);
  }, [dropLink, publish]);

  const join = useCallback(async (video: boolean) => {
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
      if (video && name !== "NotAllowedError") return join(false);
      setError(name === "NotAllowedError" ? tr("Allow the microphone (and camera) for this site to join the call.") : tr("Couldn't reach a microphone."));
      return;
    }
    await loadIce();
    localRef.current = stream;
    setLocal(stream);
    publish({ video: stream.getVideoTracks().length > 0, muted: false, since: Date.now() });
  }, [loadIce, publish]);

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
      s.getVideoTracks().forEach((t) => { t.stop(); s.removeTrack(t); });
      links.current.forEach((l) => void l.videoSender?.replaceTrack(null));
      setLocal(new MediaStream(s.getTracks()));
      publish({ ...j, video: false });
      return;
    }
    try {
      const v = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } } });
      const track = v.getVideoTracks()[0];
      s.addTrack(track);
      links.current.forEach((l) => void l.videoSender?.replaceTrack(track));
      setLocal(new MediaStream(s.getTracks()));
      publish({ ...j, video: true });
    } catch {
      setError(tr("Allow the camera for this site to turn on video."));
    }
  }, [publish]);

  // Leave cleanly when the page goes away.
  useEffect(() => {
    const bye = () => { if (joinedRef.current) leave(); };
    window.addEventListener("pagehide", bye);
    return () => { window.removeEventListener("pagehide", bye); bye(); };
  }, [leave]);

  const remotes: Remote[] = inCall.map((p) => ({
    clientId: p.clientId, name: p.name, color: p.color, avatar: p.avatar, call: p.call!,
    stream: streams.get(p.clientId) ?? null, state: states.get(p.clientId) ?? "new",
  }));

  return { joined, local, remotes, inCall, error, setError, relay, join, leave, toggleMute, toggleVideo };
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

function Tile({ name, color, avatar, stream, video, muted, mirror, connecting, big }: {
  name: string; color: string; avatar?: string | null; stream: MediaStream | null; video: boolean; muted: boolean; mirror?: boolean; connecting?: boolean; big: boolean;
}) {
  const hasVideo = video && !!stream && stream.getVideoTracks().some((t) => t.readyState === "live");
  return (
    <div className={`relative shrink-0 overflow-hidden rounded-lg bg-slate-800 ${big ? "aspect-video w-full" : "h-20 w-28 sm:h-24 sm:w-36"}`}>
      {hasVideo ? <MediaView stream={stream!} kind="video" mirror={mirror} /> : (
        <div className="flex h-full w-full items-center justify-center"><Avatar name={name} color={color} src={avatar} size={big ? 56 : 36} /></div>
      )}
      <div className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1 pt-3 text-[11px] text-white">
        {muted && <MicOff size={11} className="shrink-0 text-rose-300" />}
        <span className="truncate">{connecting ? tr("{name} · connecting…", { name }) : name}</span>
      </div>
    </div>
  );
}

/** Join buttons (no call yet, or a call I'm not in), shown under the header. */
export function CallInvite({ call, compact }: { call: CallApi; compact: boolean }) {
  if (call.joined || call.inCall.length === 0) return null;
  const names = call.inCall.map((p) => p.name.split(" ")[0]);
  const who = names.length === 1 ? names[0] : names.length === 2 ? tr("{a} and {b}", { a: names[0], b: names[1] }) : tr("{v0} and {v1} others", { v0: names[0], v1: names.length - 1 });
  return (
    <div className={`pointer-events-auto flex items-center gap-2 rounded-full bg-emerald-600 py-1 pl-3 pr-1 text-sm text-white shadow-lg ${compact ? "text-xs" : ""}`}>
      <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
      <span className="truncate">{names.length === 1 ? tr("{who} is in a call", { who }) : tr("{who} are in a call", { who })}</span>
      <button className="flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 hover:bg-white/30" onClick={() => void call.join(false)}><Phone size={13} />{" "}{tr("Join")}</button>
      <button className="flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 hover:bg-white/30" title={tr("Join with video")} onClick={() => void call.join(true)}><Video size={13} /></button>
    </div>
  );
}

/** The call while I'm in it: everyone's tiles and the controls. */
export function CallDock({ call, me }: { call: CallApi; me: { name: string; color: string; avatar?: string | null } | null }) {
  const [small, setSmall] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const onBlocked = useCallback(() => setBlocked(true), []);
  if (!call.joined) return null;
  const j = call.joined;
  const count = call.remotes.length + 1;
  const focus = call.remotes.length === 1 && !small;
  return (
    <div className="pointer-events-auto flex max-w-[calc(100vw-24px)] flex-col gap-2 rounded-xl bg-slate-900/95 p-2 text-white shadow-2xl sm:w-auto">
      {/* Everyone's sound, always playing, whatever is shown. */}
      {call.remotes.map((r) => r.stream && <MediaView key={r.clientId} stream={r.stream} kind="audio" onBlocked={onBlocked} />)}
      {!small && (
        <div className={`flex gap-2 ${focus ? "w-72 flex-col sm:w-80" : "max-w-[min(36rem,calc(100vw-40px))] overflow-x-auto"}`}>
          {call.remotes.map((r) => (
            <Tile key={r.clientId} name={r.name} color={r.color} avatar={r.avatar} stream={r.stream} video={r.call.video} muted={r.call.muted}
              connecting={r.state !== "connected"} big={focus} />
          ))}
          <Tile name="You" color={me?.color ?? "#64748b"} avatar={me?.avatar} stream={call.local} video={j.video} muted={j.muted} mirror big={false} />
        </div>
      )}
      {call.remotes.length === 0 && !small && <p className="px-1 text-xs text-slate-300">{tr("Waiting for others to join. Everyone on the board sees the call and can join.")}</p>}
      {count > MESH_COMFORT && !small && <p className="px-1 text-xs text-amber-300">{tr("Calls work best with up to {MESH_COMFORT} people.", { MESH_COMFORT })}</p>}
      {!call.relay && call.remotes.some((r) => r.state === "failed") && !small && (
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
        <button className="rounded-full bg-white/5 p-2 text-slate-300 hover:bg-white/15" title={small ? tr("Show everyone") : tr("Make smaller")} onClick={() => setSmall((s) => !s)}>
          {small ? <Maximize2 size={16} /> : <Minimize2 size={16} />}
        </button>
        <button className="rounded-full bg-rose-600 p-2 hover:bg-rose-500" title={tr("Leave call")} onClick={call.leave}><PhoneOff size={16} /></button>
      </div>
    </div>
  );
}
