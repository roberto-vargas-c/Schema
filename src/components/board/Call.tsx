"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronUp, EllipsisVertical, Expand, Hand, Mic, MicOff, Minimize2, Maximize2, MonitorUp, MoveDiagonal2, Phone, PhoneOff, RefreshCw, Settings2, Shrink, Smile, Sparkles, SquarePlus, UserPlus, Video, VideoOff, Volume2 } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import type { BoardSignal, CallPresence, Peer, Signal } from "./useBoard";
import { tr } from "@/lib/i18n";
import { CallEffectsPanel } from "./CallEffectsPanel";
import { NO_FX, fxOn, fxTrack, readBackgroundImage, readFx, saveBackgroundImage, writeFx, type CallFx, type FxTrack } from "./callEffects";
import { BUBBLE_BAR, BUBBLE_PAD, BUBBLE_TILE_GAP, bubbleLayout, bubbleStartWidth, bubbleTiles, clampBubble, clampBubbleWidth, isBubbleDrag, type Point } from "@/lib/board/callBubble";
import { CALL_REACTIONS, REACTION_GAP_MS, REACTION_MS, addReaction, callSlots, isCallReaction, raisedHands, type CallReaction } from "@/lib/board/callLive";
import { NO_DEVICES, SYSTEM_SPEAKER, chosenDevice, deviceConstraint, deviceLists, readDevices, speakerSink, writeDevices, type CallDevices, type DeviceLists, type DeviceOption } from "@/lib/board/callDevices";
import { inTrouble, linkStep, type LinkStep } from "@/lib/board/callRetry";
import { OPEN_CALL, anyoneCanJoin, callCircle, callIdOf, callMembers, joinableCalls, peopleOnBoard, waitingFor, type JoinableCall } from "@/lib/board/callGroup";

/**
 * Calls on a board, with audio and optional video: you pick whom to call among the people on the board.
 * Calling everyone starts the board's open call, which anyone on the board can join; calling some of them
 * starts a call only they can join. Either way the people called are rung, and more can be called later.
 *
 * Everyone in the call connects to everyone else directly (WebRTC mesh), which suits the handful of
 * people that usually work on a board together; past about six the uploads add up. Who is in which call
 * travels in presence (`call`, see lib/board/callGroup), and the WebRTC offers, answers and candidates travel over the board's
 * live connection as signals. Each pair negotiates once, with an audio slot, a camera slot and a slot for a
 * shared screen; muting, turning the camera on or off, switching microphone or camera and sharing a screen
 * only swap tracks, so offers never collide. A pair that doesn't connect is retried (lib/board/callRetry):
 * the offer is sent again, then new routes are tried, and after a while the call says it can't connect.
 *
 * A raised hand and a shared screen travel in presence too (`hand`, `screen`); emoji reactions are signals to
 * the people in the call (see lib/board/callLive).
 */

type Link = {
  pc: RTCPeerConnection;
  /** The side with the lower id makes the offer; the other answers. Nothing renegotiates after that. */
  caller: boolean;
  stream: MediaStream;
  audioSender: RTCRtpSender | null;
  videoSender: RTCRtpSender | null;
  /** The slot for a shared screen. None when the other side's page is from before screen sharing. */
  screenSender: RTCRtpSender | null;
  /** What the other side shares in that slot. */
  screen: MediaStream;
  /** Signals for this pair, handled one at a time so a candidate never lands before its offer. */
  queue: Promise<void>;
  /** Makes an offer and sends it (the caller only). */
  offer: (() => Promise<void>) | null;
  /** It was connected a moment ago. */
  up: boolean;
  /** When it was made or last lost its connection, when this side last did something about that, and how often (see callRetry). */
  downSince: number;
  actedAt: number;
  tries: number;
};

const AUDIO: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const VIDEO: MediaTrackConstraints = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } };

/** Opens the microphone and/or the camera: the chosen ones while they are plugged in, the system's otherwise. */
async function openMedia(want: { audio?: boolean; video?: boolean }, chosen: CallDevices): Promise<MediaStream> {
  const ask = (d: CallDevices) => navigator.mediaDevices.getUserMedia({
    audio: want.audio ? deviceConstraint(AUDIO, d.mic) : false,
    video: want.video ? deviceConstraint(d.cam ? VIDEO : { ...VIDEO, facingMode: "user" }, d.cam) : false,
  });
  try { return await ask(chosen); } catch (e) {
    const name = (e as Error).name;
    if ((name === "OverconstrainedError" || name === "NotFoundError") && ((want.audio && chosen.mic) || (want.video && chosen.cam))) return ask({});
    throw e;
  }
}

export type Remote = { clientId: number; name: string; color: string; avatar?: string | null; call: CallPresence; stream: MediaStream | null; /** Their shared screen, while they share one. */ screen: MediaStream | null; state: RTCPeerConnectionState | "new"; /** Not connected for a while, whatever was tried. */ trouble: boolean };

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
  /** The screens the others share, by who shares them. */
  const [screens, setScreens] = useState<Map<number, MediaStream>>(new Map());
  /** The screen I share, if any. */
  const [screen, setScreen] = useState<MediaStream | null>(null);
  const screenRef = useRef<MediaStreamTrack | null>(null);
  /** Reactions floating right now, mine included. */
  const [reactions, setReactions] = useState<CallReaction[]>([]);
  const reactedAt = useRef(0);
  const inCallRef = useRef<Peer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [relay, setRelay] = useState(true);
  const relayRef = useRef(true);
  /** The people my connection to hasn't come up for a while. */
  const [trouble, setTrouble] = useState<Set<number>>(new Set());
  /** The microphones, cameras and speakers to pick from, and the ones picked (kept on this device). */
  const [devices, setDevices] = useState<DeviceLists>(NO_DEVICES);
  const [picked, setPicked] = useState<CallDevices>({});
  const pickedRef = useRef<CallDevices>({});
  useEffect(() => { const d = readDevices(); pickedRef.current = d; setPicked(d); }, []);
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
  /** The servers that find a route between two people. `fresh` asks again, in case the relay was only out for a moment. */
  const loadIce = useCallback(async (fresh = false) => {
    if (ice.current && !fresh) return ice.current;
    try {
      const r = await fetch(`/api/boards/${boardId}/ice${q}`);
      const j = await r.json();
      if (!Array.isArray(j.iceServers)) throw new Error("no servers");
      ice.current = j.iceServers;
      relayRef.current = !!j.relay; setRelay(!!j.relay);
    } catch {
      if (!ice.current) { ice.current = [{ urls: "stun:stun.cloudflare.com:3478" }]; relayRef.current = false; setRelay(false); }
    }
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
    setScreens((m) => { if (!m.has(id)) return m; const n = new Map(m); n.delete(id); return n; });
    setTrouble((t) => { if (!t.has(id)) return t; const n = new Set(t); n.delete(id); return n; });
  }, []);

  const makeLink = useCallback((id: number) => {
    const existing = links.current.get(id);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers: ice.current ?? [] });
    const stream = new MediaStream();
    const l: Link = { pc, caller: signal.clientId() < id, stream, audioSender: null, videoSender: null, screenSender: null, screen: new MediaStream(), queue: Promise.resolve(), offer: null, up: false, downSince: Date.now(), actedAt: Date.now(), tries: 0 };
    links.current.set(id, l);
    pc.onicecandidate = ({ candidate }) => { if (candidate) signal.send({ kind: "rtc", to: id, candidate: candidate.toJSON() }); };
    pc.ontrack = ({ track, transceiver }) => {
      const all = pc.getTransceivers();
      const shared = all.indexOf(transceiver) === callSlots(all.map((t) => t.receiver.track.kind)).screen;
      const into = shared ? l.screen : stream;
      if (!into.getTracks().includes(track)) into.addTrack(track);
      // A fresh MediaStream object makes React re-attach it to the elements.
      const refresh = () => (shared ? setScreens : setStreams)((m) => new Map(m).set(id, new MediaStream(into.getTracks())));
      track.onunmute = refresh;
      refresh();
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      setStates((m) => new Map(m).set(id, st));
      if (st === "connected") {
        l.up = true; l.tries = 0;
        setTrouble((t) => { if (!t.has(id)) return t; const n = new Set(t); n.delete(id); return n; });
      } else if (l.up) {
        l.up = false; l.downSince = l.actedAt = Date.now();
      }
      // No route left: don't wait out the usual pause before trying another.
      if (st === "failed") l.actedAt = 0;
    };
    if (l.caller) {
      const ls = localRef.current;
      l.audioSender = pc.addTransceiver("audio", { direction: "sendrecv" }).sender;
      l.videoSender = pc.addTransceiver("video", { direction: "sendrecv" }).sender;
      void l.audioSender.replaceTrack(ls?.getAudioTracks()[0] ?? null);
      void l.videoSender.replaceTrack(ls?.getVideoTracks()[0] ?? null);
      // Second video slot: the shared screen. Kept in this order, see callSlots.
      l.screenSender = pc.addTransceiver("video", { direction: "sendrecv" }).sender;
      void l.screenSender.replaceTrack(screenRef.current);
      l.offer = async () => {
        try {
          await pc.setLocalDescription();
          signal.send({ kind: "rtc", to: id, description: pc.localDescription?.toJSON() });
        } catch (e) { console.warn("[call] offer failed", e); }
      };
      pc.onnegotiationneeded = l.offer;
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
        const all = pc.getTransceivers();
        const slots = callSlots(all.map((t) => t.receiver.track.kind));
        for (const [i, t] of all.entries()) {
          if (i !== slots.audio && i !== slots.camera && i !== slots.screen) continue;
          t.direction = "sendrecv";
          if (i === slots.audio) { l.audioSender = t.sender; await t.sender.replaceTrack(ls?.getAudioTracks()[0] ?? null); }
          if (i === slots.camera) { l.videoSender = t.sender; await t.sender.replaceTrack(ls?.getVideoTracks()[0] ?? null); }
          if (i === slots.screen) { l.screenSender = t.sender; await t.sender.replaceTrack(screenRef.current); }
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

  /** Starts the pair with `id` over, on both sides when `tell` (the other side then does the same). */
  const reset = useCallback((id: number, tell: boolean) => {
    const old = links.current.get(id);
    if (tell) signal.send({ kind: "rtc", to: id, reset: true });
    dropLink(id);
    if (!joinedRef.current || !inCallRef.current.some((p) => p.clientId === id)) return;
    const l = makeLink(id);
    if (old) { l.tries = old.tries; l.downSince = old.downSince; }
  }, [signal, dropLink, makeLink]);

  /** Does what callRetry asks for a pair that isn't connected. */
  const mend = useCallback(async (id: number, step: LinkStep) => {
    const l = links.current.get(id);
    if (!l || step === "wait") return;
    l.tries++; l.actedAt = Date.now();
    if (step === "nudge") { signal.send({ kind: "rtc", to: id, nudge: true }); return; }
    if (step === "reset") { reset(id, true); return; }
    if (step === "offer") {
      const d = l.pc.localDescription;
      if (d && l.pc.signalingState === "have-local-offer") signal.send({ kind: "rtc", to: id, description: d.toJSON() });
      else await l.offer?.();
      return;
    }
    // New routes. Without a relay, ask for the servers again first: it may only have been out for a moment.
    if (!relayRef.current) {
      const servers = await loadIce(true);
      if (links.current.get(id) !== l) return;
      try { l.pc.setConfiguration({ iceServers: servers }); } catch { /* keeps the old ones */ }
    }
    l.pc.restartIce();
  }, [signal, reset, loadIce]);

  // Look after the connections while I'm in a call.
  const inACall = !!joined;
  useEffect(() => {
    if (!inACall) return;
    const t = setInterval(() => {
      const now = Date.now(), bad = new Set<number>();
      links.current.forEach((l, id) => {
        const h = { caller: l.caller, connected: l.pc.connectionState === "connected", answered: l.pc.signalingState === "stable" && !!l.pc.remoteDescription, downSince: l.downSince, actedAt: l.actedAt, tries: l.tries };
        if (inTrouble(h, now)) bad.add(id);
        void mend(id, linkStep(h, now));
      });
      setTrouble((old) => (old.size === bad.size && [...bad].every((id) => old.has(id)) ? old : bad));
    }, 2000);
    return () => clearInterval(t);
  }, [inACall, mend]);

  /** "Try again": starts every pair that isn't connected over, with fresh servers. */
  const retry = useCallback(async () => {
    await loadIce(!relayRef.current);
    links.current.forEach((l, id) => { if (l.pc.connectionState !== "connected") { l.tries = 0; l.downSince = Date.now(); reset(id, true); } });
  }, [loadIce, reset]);

  const showReaction = useCallback((clientId: number, emoji: string) => {
    setReactions((l) => addReaction(l, clientId, emoji, Date.now()));
    // Let go of it once it has floated away.
    setTimeout(() => setReactions((l) => { const now = Date.now(); const n = l.filter((r) => now - r.at < REACTION_MS); return n.length === l.length ? l : n; }), REACTION_MS + 50);
  }, []);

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
    if (s.kind === "call-react") {
      const j = joinedRef.current;
      if (!j || s.id !== callIdOf(j) || !isCallReaction(s.emoji)) return;
      // Only from someone in my call, and only over their own picture.
      if (!inCallRef.current.some((p) => p.clientId === s.from && p.userId === s.sender.id)) return;
      showReaction(s.from, s.emoji);
      return;
    }
    if (s.kind !== "rtc" || !joinedRef.current) return;
    // In a call between chosen people, only they get a connection; the server vouches for who sent this.
    if (circle.current && !circle.current.has(s.sender.id)) return;
    if (s.reset) { reset(s.from, false); return; }
    if (s.nudge) {
      // They aren't connected to me though I think I am to them: start the pair over.
      const mine = links.current.get(s.from);
      if (mine?.caller && mine.pc.connectionState === "connected") reset(s.from, true);
      return;
    }
    const l = makeLink(s.from);
    l.queue = l.queue.then(() => handle(l, s)).catch((e) => console.warn("[call] signaling failed", e));
  }), [signal, makeLink, handle, showReaction, reset]);

  // Connect to everyone in the call, and let go of whoever left it.
  const joinedId = joined ? callIdOf(joined) : null;
  const joinedTo = joined?.to;
  const joinable = useMemo(() => (joined || !meId ? [] : joinableCalls(meId, peers)), [joined, meId, peers]);
  // The call I'm in, or else the first one I could join.
  const inCall = useMemo(
    () => (joinedId && meId ? callMembers(joinedId, meId, joinedTo ?? [], peers) : joinable[0]?.members ?? []),
    [joinedId, joinedTo, meId, peers, joinable]);
  inCallRef.current = joined ? inCall : [];
  circle.current = joined && meId && joinedId && !anyoneCanJoin(joinedId) ? callCircle(meId, joined.to ?? [], peers.filter((p) => p.call && callIdOf(p.call) === joinedId)) : null;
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

  const refreshDevices = useCallback(async () => {
    try { setDevices(deviceLists(await navigator.mediaDevices.enumerateDevices())); } catch { /* keeps the last list */ }
  }, []);
  // Devices only show their names once the browser may use them, so the list is read in a call, and again when a headset is plugged in or pulled.
  useEffect(() => {
    if (!inACall) return;
    void refreshDevices();
    const md = navigator.mediaDevices;
    md?.addEventListener?.("devicechange", refreshDevices);
    return () => md?.removeEventListener?.("devicechange", refreshDevices);
  }, [inACall, refreshDevices]);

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

  const stopShare = useCallback(() => {
    const t = screenRef.current;
    if (!t) return;
    screenRef.current = null;
    t.onended = null;
    t.stop();
    links.current.forEach((l) => void l.screenSender?.replaceTrack(null));
    setScreen(null);
    const j = joinedRef.current;
    if (j?.screen) publish({ ...j, screen: undefined });
  }, [publish]);

  /** Starts sharing my screen (the browser asks which screen, window or tab), or stops. Everyone in the call sees it. */
  const toggleShare = useCallback(async () => {
    if (!joinedRef.current) return;
    if (screenRef.current) { stopShare(); return; }
    if (!navigator.mediaDevices?.getDisplayMedia) { setError(tr("This browser can't share its screen.")); return; }
    let t: MediaStreamTrack | undefined;
    try {
      t = (await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 30 } }, audio: false })).getVideoTracks()[0];
    } catch (e) {
      // Closing the browser's picker is not an error.
      if ((e as Error).name !== "NotAllowedError" && (e as Error).name !== "AbortError") setError(tr("Couldn't share the screen."));
      return;
    }
    const j = joinedRef.current;
    if (!t || !j || screenRef.current) { t?.stop(); return; }
    setError(null);
    // Sharp text over smooth motion.
    try { t.contentHint = "detail"; } catch { /* not everywhere */ }
    // The browser's own "Stop sharing" button.
    t.onended = () => stopShare();
    screenRef.current = t;
    links.current.forEach((l) => void l.screenSender?.replaceTrack(t!));
    setScreen(new MediaStream([t]));
    publish({ ...j, screen: Date.now() });
  }, [publish, stopShare]);

  /** Raises my hand, or lowers it. */
  const toggleHand = useCallback(() => {
    const j = joinedRef.current;
    if (j) publish({ ...j, hand: j.hand ? undefined : Date.now() });
  }, [publish]);

  /** Sends a reaction: it floats over my picture for everyone in the call. */
  const react = useCallback((emoji: string) => {
    const j = joinedRef.current, now = Date.now();
    if (!j || !isCallReaction(emoji) || now - reactedAt.current < REACTION_GAP_MS) return;
    reactedAt.current = now;
    showReaction(signal.clientId(), emoji);
    inCallRef.current.forEach((p) => signal.send({ kind: "call-react", to: p.clientId, id: callIdOf(j), emoji }));
  }, [signal, showReaction]);

  const hush = useCallback((id: string) => setQuiet((q) => (q.has(id) ? q : new Set(q).add(id))), []);

  const leave = useCallback(() => {
    // Having left, I'm not rung for it again.
    if (joinedRef.current) hush(callIdOf(joinedRef.current));
    askedAt.current.clear();
    Array.from(links.current.keys()).forEach(dropLink);
    fxRef.current?.stop(); fxRef.current = null;
    camRef.current?.stop(); camRef.current = null;
    if (screenRef.current) { screenRef.current.onended = null; screenRef.current.stop(); screenRef.current = null; }
    setScreen(null);
    setReactions([]);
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
      stream = await openMedia({ audio: true, video }, pickedRef.current);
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
      const v = await openMedia({ video: true }, pickedRef.current);
      camRef.current = v.getVideoTracks()[0];
      syncVideo();
      publish({ ...j, video: true });
      void refreshDevices();
    } catch {
      setError(tr("Allow the camera for this site to turn on video."));
    }
  }, [publish, syncVideo, refreshDevices]);

  /**
   * Switches to another microphone, camera or speaker ("" is the system's own), now and for the next calls on
   * this device. The others in the call notice nothing but the new sound or picture.
   */
  const chooseDevice = useCallback(async (kind: keyof CallDevices, id: string) => {
    // The system's speaker, once asked for, is kept as a choice: an empty one follows the headset in use.
    const next = { ...pickedRef.current, [kind]: id || (kind === "speaker" ? SYSTEM_SPEAKER : undefined) };
    pickedRef.current = next; setPicked(next); writeDevices(next);
    const s = localRef.current;
    if (kind === "speaker" || !joinedRef.current || !s) return;
    if (kind === "cam" && !joinedRef.current.video) return;
    setError(null);
    // The old one is let go first: phones give out one camera at a time.
    const old = kind === "mic" ? s.getAudioTracks()[0] ?? null : camRef.current;
    old?.stop();
    if (kind === "cam") { fxRef.current?.stop(); fxRef.current = null; }
    const want = kind === "mic" ? { audio: true } : { video: true };
    let t: MediaStreamTrack | null = null;
    try { t = (await openMedia(want, next)).getTracks()[0] ?? null; } catch {
      setError(kind === "mic" ? tr("Couldn't switch to that microphone.") : tr("Couldn't switch to that camera."));
      try { t = (await openMedia(want, {})).getTracks()[0] ?? null; } catch { /* none at all */ }
    }
    const j = joinedRef.current;
    if (!j || localRef.current !== s) { t?.stop(); return; }
    if (kind === "mic") {
      if (old) s.removeTrack(old);
      if (t) { t.enabled = !j.muted; s.addTrack(t); }
      links.current.forEach((l) => void l.audioSender?.replaceTrack(t));
      setLocal(new MediaStream(s.getTracks()));
    } else {
      camRef.current = t;
      syncVideo();
      if (!t) publish({ ...j, video: false });
    }
    void refreshDevices();
  }, [publish, syncVideo, refreshDevices]);
  /** The device in use right now, which the picker shows when nothing was picked. */
  const deviceInUse = useCallback((kind: "mic" | "cam") => {
    const t = kind === "mic" ? localRef.current?.getAudioTracks()[0] : camRef.current;
    try { return t?.getSettings().deviceId; } catch { return undefined; }
  }, []);

  /** The speaker the call plays through ("" is the system's own). `local` changes with the microphone. */
  const sink = useMemo(() => speakerSink(devices, picked.speaker, deviceInUse("mic")), [devices, picked.speaker, deviceInUse, local]); // eslint-disable-line react-hooks/exhaustive-deps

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
    stream: streams.get(p.clientId) ?? null, screen: (p.call!.screen && screens.get(p.clientId)) || null, state: states.get(p.clientId) ?? "new",
    trouble: trouble.has(p.clientId) && states.get(p.clientId) !== "connected",
  }));

  return {
    joined, local, remotes, inCall, error, setError, relay, join, leave, toggleMute, toggleVideo,
    /** Starts over with everyone I'm not connected to. */
    retry,
    /** The microphones, cameras and speakers there are, the ones picked, and the switch. */
    devices, picked, chooseDevice, deviceInUse, sink,
    /** True in a call only the people called can join. */
    chosen: !!joinedId && !anyoneCanJoin(joinedId),
    /** The background and mask on my camera. */
    fx, setFx,
    /** The screen I share (null when I don't), and the switch for it. */
    screen, toggleShare,
    toggleHand, react, reactions,
    /** My own id among the people on the board, which my reactions are listed under. */
    myClientId: signal.clientId(),
    start, invite, decline, hush, joinable, ringing, others, waiting, declined, askedAt,
  };
}

export type CallApi = ReturnType<typeof useCall>;

/** Plays a stream. Video is muted; sound plays from a separate audio element so a hidden video never silences it. */
function MediaView({ stream, kind, mirror, contain, sink, onBlocked }: { stream: MediaStream; kind: "video" | "audio"; mirror?: boolean; /** The speaker to play through ("" or none: the system's). */ sink?: string; /** Show all of the picture (a shared screen) instead of filling the tile. */ contain?: boolean; onBlocked?: () => void }) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    el.play().catch(() => onBlocked?.());
  }, [stream, onBlocked]);
  useEffect(() => {
    const el = ref.current as (HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    // A speaker that was unplugged is refused, and the sound stays where it is.
    if (kind === "audio" && el?.setSinkId) el.setSinkId(sink ?? "").catch(() => {});
  }, [sink, kind]);
  if (kind === "audio") return <audio ref={ref} autoPlay playsInline />;
  return <video ref={ref} autoPlay playsInline muted className={`h-full w-full ${contain ? "object-contain" : "object-cover"} ${mirror ? "-scale-x-100" : ""}`} />;
}

/** The reactions someone just sent, floating up over their picture. */
function Floating({ list }: { list: CallReaction[] }) {
  if (list.length === 0) return null;
  return (
    <div className="call-react-room pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {list.map((r) => <span key={r.key} data-call-reaction={r.emoji} className="call-react absolute bottom-[8%]" style={{ left: `${r.x}%` }}>{r.emoji}</span>)}
    </div>
  );
}

/** Someone's shared screen: all of it, as large as the room allows. */
function ScreenTile({ name, stream, large, onExpand }: { name: string; stream: MediaStream; large: boolean; onExpand?: () => void }) {
  return (
    <div data-call-screen className={`group relative overflow-hidden rounded-lg bg-black ${large ? "h-full min-h-0 w-full" : "aspect-video w-full shrink-0"}`}>
      <MediaView stream={stream} kind="video" contain />
      <div className="absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-4 text-xs text-white">
        <MonitorUp size={13} className="shrink-0" /><span className="truncate">{tr("{name}'s screen", { name })}</span>
      </div>
      {onExpand && (
        <button className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1.5 text-white hover:bg-black/80" title={tr("Large view")} aria-label={tr("Large view")} onClick={onExpand}><Expand size={14} /></button>
      )}
    </div>
  );
}

function Tile({ name, label, color, avatar, stream, video, muted, mirror, connecting, trouble, big, fill, bare, width, height, hand, reactions }: {
  name: string; label?: string; color: string; avatar?: string | null; stream: MediaStream | null; video: boolean; muted: boolean; mirror?: boolean; connecting?: boolean; /** Not connecting, whatever was tried. */ trouble?: boolean; big: boolean;
  /** Takes all the room its cell gives it (the large view). */
  fill?: boolean;
  /** Only the picture, no name (the minimized bubble). "plain" leaves the muted mark out as well. */
  bare?: boolean | "plain";
  /** A set width in pixels, 4:3 unless a height is given too (the minimized bubble, which can be resized). */
  width?: number;
  height?: number;
  /** Their hand is up. */
  hand?: boolean;
  /** The reactions they just sent. */
  reactions?: CallReaction[];
}) {
  const hasVideo = video && !!stream && stream.getVideoTracks().some((t) => t.readyState === "live");
  return (
    <div data-call-tile data-call-hand={hand || undefined} className={`call-tile relative overflow-hidden ${hand ? "ring-2 ring-inset ring-amber-400" : ""} ${width ? "rounded-xl" : "rounded-lg"} ${fill ? "h-full min-h-0 w-full" : big ? "aspect-video w-full shrink-0" : width ? "shrink-0" : "h-20 w-28 shrink-0 sm:h-24 sm:w-36"}`}
      style={width ? { width, height: height ?? Math.round(width * 0.75) } : undefined}>
      {hasVideo ? <MediaView stream={stream!} kind="video" mirror={mirror} /> : (
        <div className="flex h-full w-full items-center justify-center"><Avatar name={name} color={color} src={avatar} size={fill ? 88 : big ? 56 : width ? Math.round(Math.max(24, Math.min(width * 0.4, (height ?? width) * 0.5, 88))) : 36} /></div>
      )}
      {hand && (
        <span className={`absolute left-1 top-1 flex items-center justify-center rounded-full bg-amber-400 text-slate-900 shadow ${fill ? "h-8 w-8" : "h-5 w-5"}`} title={tr("{name} raised a hand", { name })} aria-label={tr("{name} raised a hand", { name })}>
          <Hand size={fill ? 18 : 12} />
        </span>
      )}
      {reactions && <Floating list={reactions} />}
      {bare === "plain" ? null : bare ? muted && <span className="absolute bottom-1 left-1 rounded-full bg-black/50 p-1 text-rose-300"><MicOff size={11} /></span> : (
        <div className={`absolute inset-x-0 bottom-0 flex items-center gap-1 px-1.5 pb-1 pt-3 ${hasVideo ? "bg-gradient-to-t from-black/60 to-transparent text-white" : "call-tile-name"} ${fill ? "px-3 pb-2 text-sm" : "text-[11px]"}`}>
          {muted && <MicOff size={11} className={`shrink-0 ${hasVideo ? "text-rose-300" : "call-error"}`} />}
          <span className="truncate">{label ?? (trouble ? tr("{name} · can't connect", { name }) : connecting ? tr("{name} · connecting…", { name }) : name)}</span>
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
    <div data-call-ring className="pointer-events-auto flex w-72 max-w-[calc(100vw-24px)] items-center gap-3 call-surface rounded-2xl p-3 shadow-2xl">
      <span className="relative shrink-0">
        <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/50" />
        <span className="relative block"><Avatar name={first.name} color={first.color} src={first.avatar} size={40} /></span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{c.members.length === 1 ? tr("{who} is calling you", { who }) : tr("{who} are calling you", { who })}</p>
        <div className="mt-2 flex items-center gap-1.5">
          <button className="flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500" onClick={() => void call.join(false, c)}><Phone size={13} />{" "}{tr("Answer")}</button>
          <button className="rounded-full bg-emerald-600 p-1.5 text-white hover:bg-emerald-500" title={tr("Answer with video")} onClick={() => void call.join(true, c)}><Video size={14} /></button>
          <button className="ml-auto flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500" onClick={() => call.decline(c)}><PhoneOff size={13} />{" "}{tr("Decline")}</button>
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
  const row = "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100";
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
      <div className="mt-1 flex gap-1 border-t border-slate-200 px-1 pt-1.5">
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
  const muted = dark ? "call-muted" : "text-slate-500";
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
export function CallMenu({ call, onClose, onCard }: { call: CallApi; onClose: () => void; /** Puts a call card on the board (editors only). */ onCard?: () => void }) {
  const card = onCard && (
    <div className="mt-1 border-t border-slate-200 pt-1">
      <button data-call-card-add className="btn-ghost w-full justify-start" title={tr("A call that stays on the board as a card. Anyone on the board can join it from there.")} onClick={() => { onClose(); onCard(); }}>
        <SquarePlus size={16} />{" "}{tr("Put a call card on the board")}
      </button>
    </div>
  );
  if (call.joined) return (
    <>
      <AddPeople call={call} />
      <button className="btn-ghost mt-1 w-full justify-start text-rose-600" onClick={() => { onClose(); call.leave(); }}><PhoneOff size={16} />{" "}{tr("Leave call")}</button>
    </>
  );
  const c = call.joinable.find((x) => x.members.length > 0);
  if (!c) return <><CallPicker call={call} onClose={onClose} />{card}</>;
  return (
    <>
      <button className="btn-ghost w-full justify-start" onClick={() => { onClose(); void call.join(false, c); }}><Phone size={16} /> {tr("Join with audio")}</button>
      <button className="btn-ghost w-full justify-start" onClick={() => { onClose(); void call.join(true, c); }}><Video size={16} /> {tr("Join with video")}</button>
      <p className="px-3 pb-1 text-xs text-slate-500">{tr("{length} on the call now.", { length: c.members.length })}</p>
      {card}
    </>
  );
}

/** Plays two short notes through the speaker the call uses, to check that it can be heard. */
async function testSound(sink: string): Promise<void> {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  const el = new Audio() as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
  try {
    const out = ctx.createMediaStreamDestination();
    [[523.25, 0], [659.25, 0.28]].forEach(([hz, at]) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = hz;
      const t = ctx.currentTime + at;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.25, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.connect(gain).connect(out);
      osc.start(t); osc.stop(t + 0.55);
    });
    // Through an element, like the call's own sound, so it comes out of the same speaker.
    el.srcObject = out.stream;
    if (el.setSinkId) await el.setSinkId(sink).catch(() => {});
    await el.play();
    await new Promise((r) => setTimeout(r, 1000));
  } catch { /* nothing to play it with */ } finally {
    el.pause(); el.srcObject = null;
    void ctx.close().catch(() => {});
  }
}

/** Pick the microphone, the camera and the speaker for the call. */
function CallDevicesPanel({ call }: { call: CallApi }) {
  const { devices, picked } = call;
  const [testing, setTesting] = useState(false);
  const test = () => {
    if (testing) return;
    setTesting(true);
    void testSound(call.sink).finally(() => setTesting(false));
  };
  // Not every browser can send a call's sound to another speaker (iPhones can't).
  const [canSpeaker, setCanSpeaker] = useState(false);
  useEffect(() => setCanSpeaker(typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype), []);
  const row = (kind: keyof CallDevices, title: string, list: DeviceOption[], numbered: (n: number) => string, inUse?: string) => (
    <label className="block px-2 py-1.5">
      <span className="call-muted mb-1 block text-xs font-medium">{title}</span>
      <select data-call-device={kind} className="call-input w-full rounded-md border px-2 py-1.5 text-sm outline-none focus:border-emerald-400"
        value={chosenDevice(list, picked[kind], inUse)} onChange={(e) => void call.chooseDevice(kind, e.target.value)}>
        <option value="">{tr("System default")}</option>
        {list.map((o, i) => <option key={o.id} value={o.id}>{o.label || numbered(i + 1)}</option>)}
      </select>
    </label>
  );
  return (
    <div data-call-devices className="call-panel w-72 max-w-full rounded-lg py-1">
      {row("mic", tr("Microphone"), devices.mics, (n) => tr("Microphone {n}", { n }), call.deviceInUse("mic"))}
      {row("cam", tr("Camera"), devices.cams, (n) => tr("Camera {n}", { n }), call.deviceInUse("cam"))}
      {canSpeaker && devices.speakers.length > 0
        ? row("speaker", tr("Speaker"), devices.speakers, (n) => tr("Speaker {n}", { n }), call.sink)
        : <p className="call-muted px-2 py-1.5 text-xs">{tr("This browser plays the call through the speaker chosen in the device's own settings.")}</p>}
      <div className="px-2 py-1.5">
        <button data-call-test-sound className="call-btn flex w-full items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-sm disabled:opacity-60" disabled={testing} onClick={test}>
          <Volume2 size={15} />{testing ? tr("Playing…") : tr("Play a test sound")}
        </button>
        <p className="call-muted pt-1 text-xs">{tr("If you can't hear it, pick another speaker.")}</p>
      </div>
      <p className="call-muted px-2 pb-1 pt-0.5 text-xs">{tr("Kept for your next calls on this device.")}</p>
    </div>
  );
}

/** A round button on the call bar; they give way a little on the narrowest phones. */
const BAR = "flex h-9 w-9 min-w-7 items-center justify-center rounded-full";
const BAR_OFF = "call-btn";
/** Switched on: sharing, or hand up. */
const BAR_ON = "bg-sky-300 text-slate-900 hover:bg-sky-200";

/** The small arrow on the microphone and camera buttons: opens their settings. */
function DeviceCaret({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button data-call-device-caret className={`absolute -right-1 -top-1 flex h-[18px] w-[18px] items-center justify-center rounded-full shadow ring-1 ring-black/10 ${on ? "bg-sky-300 text-slate-900" : "call-caret"}`}
      aria-expanded={on} title={label} aria-label={label} onClick={onClick}>
      <ChevronUp size={12} strokeWidth={2.5} />
    </button>
  );
}

/** The call while I'm in it: everyone's tiles and the controls. */
export function CallDock({ call, me }: { call: CallApi; me: { name: string; color: string; avatar?: string | null } | null }) {
  const [small, setSmall] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [adding, setAdding] = useState(false);
  const [effects, setEffects] = useState(false);
  const [devs, setDevs] = useState(false);
  /** The small menus over the call bar: the reactions to pick from, and "more". */
  const [menu, setMenu] = useState<"react" | "more" | null>(null);
  /** Phones can watch a shared screen, but their browsers can't share one. */
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(!!navigator.mediaDevices?.getDisplayMedia), []);
  const onBlocked = useCallback(() => setBlocked(true), []);
  /** The large view: the call over the board, with everyone in a grid. */
  const [large, setLarge] = useState(false);
  const now = useNow(!!call.joined && call.waiting.length > 0);
  const inCallNow = !!call.joined;
  // Minimized, the call is a small panel: everyone in a grid and the buttons under it. It can be dragged anywhere and stays there for the rest of the call.
  const mini = small && !large && !call.error;
  const bubble = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Point | null>(null);
  const drag = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null);
  const fit = useCallback((p: Point) => {
    const r = bubble.current?.getBoundingClientRect();
    return clampBubble(p, { w: r?.width ?? 0, h: r?.height ?? 0 }, { w: window.innerWidth, h: window.innerHeight });
  }, []);
  /** The width of the bubble, once it has been resized from its corner. Smaller shows less. */
  const [bubbleW, setBubbleW] = useState<number | null>(null);
  const sizing = useRef<{ px: number; w: number; n: number } | null>(null);
  useEffect(() => { if (!inCallNow) { setPos(null); setBubbleW(null); setSmall(false); setMenu(null); } }, [inCallNow]);
  // Someone starts sharing a screen: the minimized call opens up, so it isn't missed.
  const sharedBy = call.remotes.filter((r) => r.call.screen).map((r) => r.clientId).join();
  const sharedBefore = useRef("");
  useEffect(() => {
    const had = new Set(sharedBefore.current.split(","));
    if (sharedBy && sharedBy.split(",").some((id) => !had.has(id))) setSmall(false);
    sharedBefore.current = sharedBy;
  }, [sharedBy]);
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
  const shares = call.remotes.filter((r) => r.screen);
  const stage = shares.length > 0;
  const focus = call.remotes.length === 1 && !large && !adding && !effects && !devs && !stage;
  const stuck = call.remotes.filter((r) => r.trouble);
  const hands = raisedHands([...call.remotes, { name: tr("You"), call: j }]);
  const floats = (clientId: number) => call.reactions.filter((r) => r.clientId === clientId);
  const mine = floats(call.myClientId);
  const tiles = count + call.waiting.length;
  const cols = large ? Math.min(tiles, tiles <= 2 ? 2 : Math.ceil(Math.sqrt(tiles))) : 0;
  const open = (which: "adding" | "effects" | "devs") => {
    setSmall(false);
    setMenu(null);
    setAdding(which === "adding" && !adding);
    setEffects(which === "effects" && !effects);
    setDevs(which === "devs" && !devs);
  };
  if (mini) {
    const { shown, more } = bubbleTiles(call.remotes);
    const n = shown.length + 1;
    const view = { w: window.innerWidth, h: window.innerHeight };
    const w = clampBubbleWidth(bubbleW ?? bubbleStartWidth(view.w), n, view);
    const { tile, wide, info } = bubbleLayout(w, n);
    const bare = info.names ? false : info.muted ? true : "plain";
    // The last tile is mine. Left alone on its row, it takes all of it.
    const mySize = n >= 3 && n % 2 === 1 ? wide : tile;
    const expand = () => {
      if (blocked) { document.querySelectorAll("audio").forEach((a) => void a.play().catch(() => {})); setBlocked(false); }
      setSmall(false);
    };
    // Buttons on the bubble: a press on one neither drags the bubble nor opens the panel.
    const own = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation() };
    const ctl = "flex min-w-0 flex-1 items-center justify-center rounded-full";
    return (
      <div ref={bubble} data-call-dock="small" data-call-bubble={info.level} role="button" tabIndex={0} aria-label={tr("Show the call")} title={tr("Drag to move, tap to show the call")}
        className={`group pointer-events-auto cursor-grab touch-none select-none rounded-2xl active:cursor-grabbing ${pos ? "fixed z-50" : "relative"}`}
        style={pos ? { left: pos.x, top: pos.y, width: w } : { width: w }}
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
        {call.remotes.map((r) => r.stream && <MediaView key={r.clientId} stream={r.stream} kind="audio" sink={call.sink} onBlocked={onBlocked} />)}
        <div className="call-surface relative flex flex-col rounded-2xl shadow-2xl" style={{ padding: BUBBLE_PAD, gap: BUBBLE_TILE_GAP }}>
          <div data-call-bubble-grid className="flex flex-wrap" style={{ gap: BUBBLE_TILE_GAP }}>
            {shown.map((r) => (
              <Tile key={r.clientId} name={r.name} color={r.color} avatar={r.avatar} stream={r.stream} video={r.call.video} muted={r.call.muted}
                connecting={r.state !== "connected"} trouble={r.trouble} big={false} bare={bare} width={tile.w} height={tile.h} hand={!!r.call.hand} reactions={floats(r.clientId)} />
            ))}
            <div className="relative">
              <Tile name={me?.name ?? tr("You")} label={tr("You")} color={me?.color ?? "#64748b"} avatar={me?.avatar} stream={call.local} video={j.video} muted={j.muted} mirror big={false} bare={bare} width={mySize.w} height={mySize.h} hand={!!j.hand} reactions={mine} />
              {more > 0 && <span className="absolute right-1 top-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white">+{more}</span>}
              {/* Back to the whole call, where Google Meet has it: the corner of my own picture. */}
              {info.controls && (
                <button {...own} data-call-bubble-open className="absolute bottom-1 right-1 rounded-lg bg-black/60 p-1.5 text-white hover:bg-black/80" title={tr("Show the call")} aria-label={tr("Show the call")} onClick={expand}>
                  <Maximize2 size={14} />
                </button>
              )}
            </div>
          </div>
          {info.controls && (
            <div data-call-bubble-bar className="flex shrink-0 gap-1" style={{ height: BUBBLE_BAR }}>
              <button {...own} className={`${ctl} ${j.muted ? "bg-rose-500 text-white" : "call-btn"}`} title={j.muted ? tr("Unmute") : tr("Mute")} aria-label={j.muted ? tr("Unmute") : tr("Mute")} onClick={call.toggleMute}>
                {j.muted ? <MicOff size={16} /> : <Mic size={16} />}
              </button>
              <button {...own} className={`${ctl} ${j.video ? "call-btn" : "bg-rose-500 text-white"}`} title={j.video ? tr("Turn camera off") : tr("Turn camera on")} aria-label={j.video ? tr("Turn camera off") : tr("Turn camera on")} onClick={() => void call.toggleVideo()}>
                {j.video ? <Video size={16} /> : <VideoOff size={16} />}
              </button>
              {canShare && (
                <button {...own} className={`${ctl} ${call.screen ? BAR_ON : BAR_OFF}`} title={call.screen ? tr("Stop sharing") : tr("Share your screen")} aria-label={call.screen ? tr("Stop sharing") : tr("Share your screen")} aria-pressed={!!call.screen} onClick={() => void call.toggleShare()}>
                  <MonitorUp size={16} />
                </button>
              )}
              <button {...own} className={`${ctl} max-w-7 call-btn-quiet`} title={tr("More")} aria-label={tr("More")} onClick={() => { expand(); setMenu("more"); }}>
                <EllipsisVertical size={16} />
              </button>
              <button {...own} className={`${ctl} bg-rose-600 text-white hover:bg-rose-500`} title={tr("Leave call")} aria-label={tr("Leave call")} onClick={call.leave}><PhoneOff size={16} /></button>
            </div>
          )}
          {/* The corner to resize from: a smaller bubble shows less. */}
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
              setBubbleW(clampBubbleWidth(z.w + e.clientX - z.px, z.n, { w: window.innerWidth, h: window.innerHeight }));
            }}
            onPointerUp={(e) => { e.stopPropagation(); sizing.current = null; }}
            onPointerCancel={() => { sizing.current = null; }}>
            <MoveDiagonal2 size={12} />
          </span>
        </div>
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
      className={`call-surface pointer-events-auto flex flex-col gap-2 p-2 shadow-2xl ${large
        ? "fixed inset-2 z-50 rounded-2xl sm:inset-6 sm:p-3"
        : "max-w-[calc(100vw-24px)] rounded-xl sm:w-auto"}`}>
      {/* Everyone's sound, always playing, whatever is shown. */}
      {call.remotes.map((r) => r.stream && <MediaView key={r.clientId} stream={r.stream} kind="audio" sink={call.sink} onBlocked={onBlocked} />)}
      <div className="flex items-center gap-1">
        <span className="mr-auto flex call-muted min-w-0 items-center gap-1.5 px-1 text-xs">
          <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" /><span className="whitespace-nowrap">{tr("{count} in call", { count })}</span>
          {hands.length > 0 && (
            <span data-call-hands className="flex min-w-0 items-center gap-1 call-note-amber rounded-full px-1.5 py-0.5">
              <Hand size={12} className="shrink-0" /><span className="truncate">{firstNames(hands)}</span>
            </span>
          )}
        </span>
        {!large && (
          <button className="call-ghost call-muted rounded-full p-1.5" title={tr("Make smaller")} aria-label={tr("Make smaller")} onClick={() => { setAdding(false); setEffects(false); setDevs(false); setMenu(null); setSmall(true); }}>
            <Minimize2 size={15} />
          </button>
        )}
        <button className="call-ghost call-muted rounded-full p-1.5" title={large ? tr("Back to the corner") : tr("Large view")} aria-label={large ? tr("Back to the corner") : tr("Large view")} onClick={() => { setSmall(false); setLarge((v) => !v); }}>
          {large ? <Shrink size={15} /> : <Expand size={15} />}
        </button>
      </div>
      {/* A shared screen takes the room; the people move to a strip under it. */}
      {stage && (
        <div className={large ? "grid min-h-0 flex-1 auto-rows-fr gap-2" : "flex w-[min(34rem,calc(100vw-40px))] flex-col gap-2"}>
          {shares.map((r) => <ScreenTile key={r.clientId} name={r.name.split(" ")[0]} stream={r.screen!} large={large} onExpand={large ? undefined : () => setLarge(true)} />)}
        </div>
      )}
      {(
        <div className={stage ? `flex shrink-0 gap-2 overflow-x-auto ${large ? "justify-center" : "max-w-[min(34rem,calc(100vw-40px))]"}`
          : large ? "grid min-h-0 flex-1 auto-rows-fr gap-2 max-sm:!grid-cols-1" : `flex gap-2 ${focus ? "w-[19.5rem] max-w-full flex-col sm:w-80" : "max-w-[min(36rem,calc(100vw-40px))] overflow-x-auto"}`}
          style={large && !stage ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined}>
          {call.remotes.map((r) => (
            <Tile key={r.clientId} name={r.name} color={r.color} avatar={r.avatar} stream={r.stream} video={r.call.video} muted={r.call.muted}
              connecting={r.state !== "connected"} trouble={r.trouble} big={focus} fill={large && !stage} hand={!!r.call.hand} reactions={floats(r.clientId)} />
          ))}
          {call.waiting.map((p) => {
            const st = waitState(call, p.userId, now);
            const first = p.name.split(" ")[0];
            return (
              <div key={p.userId} className={`opacity-60 ${large && !stage ? "min-h-0" : "shrink-0"}`} data-call-waiting={st}>
                <Tile name={p.name} label={st === "declined" ? tr("{name} · declined", { name: first }) : st === "none" ? tr("{name} · no answer", { name: first }) : tr("{name} · calling…", { name: first })}
                  color={p.color} avatar={p.avatar} stream={null} video={false} muted={false} big={false} fill={large && !stage} />
              </div>
            );
          })}
          <Tile name={me?.name ?? tr("You")} label={tr("You")} color={me?.color ?? "#64748b"} avatar={me?.avatar} stream={call.local} video={j.video} muted={j.muted} mirror big={false} fill={large && !stage}
            hand={!!j.hand} reactions={mine} />
        </div>
      )}
      {call.screen && (
        <div data-call-sharing className="flex w-0 min-w-full items-center gap-2 call-note-sky rounded-lg px-2 py-1.5 text-xs">
          <MonitorUp size={14} className="shrink-0" />
          <span className="min-w-0 flex-1">{tr("You're sharing your screen with everyone in the call.")}</span>
          <button className="shrink-0 whitespace-nowrap rounded-full bg-sky-500 px-2.5 py-1 font-medium text-white hover:bg-sky-400" onClick={() => void call.toggleShare()}>{tr("Stop sharing")}</button>
        </div>
      )}
      {call.remotes.length === 0 && (
        <p className="call-muted max-w-72 px-1 text-xs">
          {call.chosen ? tr("Waiting for them to answer. Only the people called can join.") : tr("Waiting for others to join. Everyone on the board sees the call and can join.")}
        </p>
      )}
      {(adding || effects || devs) && (
        <div className={large ? "absolute bottom-16 right-3 z-10 max-h-[calc(100%-5rem)] overflow-y-auto call-pop rounded-xl p-1 shadow-2xl ring-1" : "max-h-[calc(100dvh-17rem)] overflow-y-auto rounded-lg"}>
          {adding && <div className="call-panel w-72 max-w-full rounded-lg py-1"><AddPeople call={call} dark /></div>}
          {effects && <CallEffectsPanel call={call} />}
          {devs && <CallDevicesPanel call={call} />}
        </div>
      )}
      {count > MESH_COMFORT && <p className="call-warn px-1 text-xs">{tr("Calls work best with up to {MESH_COMFORT} people.", { MESH_COMFORT })}</p>}
      {stuck.length > 0 && (
        <div data-call-trouble className="flex w-0 min-w-full items-center gap-2 call-note-amber rounded-lg px-2 py-1.5 text-xs">
          <span className="min-w-0 flex-1">
            {call.relay
              ? tr("Can't connect to {who}. Still trying…", { who: firstNames(stuck) })
              : tr("Can't connect to {who}. Your networks can't reach each other directly, and this site has no call relay set up.", { who: firstNames(stuck) })}
          </span>
          <button className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-amber-500 px-2.5 py-1 font-medium text-white hover:bg-amber-400" onClick={() => void call.retry()}><RefreshCw size={12} />{" "}{tr("Try again")}</button>
        </div>
      )}
      {blocked && (
        <button className="flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-2 py-1.5 text-xs font-medium text-white"
          onClick={() => { document.querySelectorAll("audio").forEach((a) => void a.play().catch(() => {})); setBlocked(false); }}>
          <Volume2 size={14} />{" "}{tr("Tap to hear the call")}
        </button>
      )}
      {call.error && <p className="call-error px-1 text-xs">{call.error}</p>}
      {/* The call bar: microphone, camera, share screen, reactions, raise hand, more, leave. */}
      <div data-call-bar className="relative flex items-center justify-center gap-1.5">
        {menu === "react" && (
          <div data-call-reactions role="menu" aria-label={tr("Send a reaction")} className="m-pop m-pop-up absolute bottom-full left-1/2 z-20 mb-2 flex max-w-full -translate-x-1/2 overflow-x-auto call-pop rounded-full p-1 shadow-2xl ring-1">
            {CALL_REACTIONS.map((e) => (
              <button key={e} role="menuitem" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full call-ghost text-xl transition-transform active:scale-125" onClick={() => call.react(e)}>{e}</button>
            ))}
          </div>
        )}
        {menu === "more" && (
          <div data-call-more role="menu" className="m-pop m-pop-up absolute bottom-full right-0 z-20 mb-2 call-pop w-56 max-w-full rounded-xl p-1 text-sm shadow-2xl ring-1">
            <button role="menuitem" className="flex w-full items-center gap-2 call-ghost rounded-lg px-2.5 py-2 text-left" onClick={() => open("effects")}>
              <Sparkles size={16} className={fxOn(call.fx) ? "text-emerald-500" : ""} />{tr("Backgrounds and masks")}
            </button>
            <button role="menuitem" className="flex w-full items-center gap-2 call-ghost rounded-lg px-2.5 py-2 text-left" onClick={() => open("adding")}>
              <UserPlus size={16} />{tr("Add people to the call")}
            </button>
            <button role="menuitem" data-call-devices-open className="flex w-full items-center gap-2 call-ghost rounded-lg px-2.5 py-2 text-left" onClick={() => open("devs")}>
              <Settings2 size={16} />{tr("Microphone, camera and speaker")}
            </button>
          </div>
        )}
        <span className="relative flex min-w-7">
          <button className={`${BAR} ${j.muted ? "bg-rose-500 text-white hover:bg-rose-400" : BAR_OFF}`} title={j.muted ? tr("Unmute") : tr("Mute")} aria-label={j.muted ? tr("Unmute") : tr("Mute")} onClick={call.toggleMute}>
            {j.muted ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
          <DeviceCaret on={devs} label={tr("Microphone and speaker settings")} onClick={() => open("devs")} />
        </span>
        <span className="relative flex min-w-7">
          <button className={`${BAR} ${j.video ? BAR_OFF : "bg-rose-500 text-white hover:bg-rose-400"}`} title={j.video ? tr("Turn camera off") : tr("Turn camera on")} aria-label={j.video ? tr("Turn camera off") : tr("Turn camera on")} onClick={() => void call.toggleVideo()}>
            {j.video ? <Video size={18} /> : <VideoOff size={18} />}
          </button>
          <DeviceCaret on={devs} label={tr("Camera settings")} onClick={() => open("devs")} />
        </span>
        {canShare && (
          <button data-call-share className={`${BAR} ${call.screen ? BAR_ON : BAR_OFF}`} aria-pressed={!!call.screen} title={call.screen ? tr("Stop sharing") : tr("Share your screen")} aria-label={call.screen ? tr("Stop sharing") : tr("Share your screen")} onClick={() => { setMenu(null); void call.toggleShare(); }}>
            <MonitorUp size={18} />
          </button>
        )}
        <button data-call-react className={`${BAR} ${menu === "react" ? "call-btn-on" : BAR_OFF}`} aria-expanded={menu === "react"} title={tr("Send a reaction")} aria-label={tr("Send a reaction")} onClick={() => setMenu(menu === "react" ? null : "react")}>
          <Smile size={18} />
        </button>
        <button data-call-raise className={`${BAR} ${j.hand ? BAR_ON : BAR_OFF}`} aria-pressed={!!j.hand} title={j.hand ? tr("Lower hand") : tr("Raise hand")} aria-label={j.hand ? tr("Lower hand") : tr("Raise hand")} onClick={call.toggleHand}>
          <Hand size={18} />
        </button>
        <button className={`${BAR} ${menu === "more" || adding || effects || devs ? "call-btn-on" : BAR_OFF}`} aria-expanded={menu === "more"} title={tr("More")} aria-label={tr("More")}
          onClick={() => { if (adding || effects || devs) { setAdding(false); setEffects(false); setDevs(false); setMenu(null); } else setMenu(menu === "more" ? null : "more"); }}>
          <EllipsisVertical size={18} />
        </button>
        <button className="flex h-9 w-14 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white hover:bg-rose-500" title={tr("Leave call")} aria-label={tr("Leave call")} onClick={call.leave}><PhoneOff size={18} /></button>
      </div>
    </div>
  );
}
