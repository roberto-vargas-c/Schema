"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import type { BoardElement } from "@/lib/board/types";
import type { BoardScale, Unit } from "@/lib/board/arch";
import { onCalendarDays } from "@/lib/board/calendar";
import { oldMiroStickyFix } from "@/lib/board/miroSticky";

export type Viewport = { cx: number; cy: number; scale: number };

export type Peer = {
  clientId: number;
  userId?: string;
  name: string;
  color: string;
  avatar?: string | null;
  cursor?: { x: number; y: number } | null;
  selection?: string[];
  viewport?: Viewport;
  reaction?: { emoji: string; x: number; y: number; t: number } | null;
  summon?: { t: number; viewport: Viewport } | null;
  presenting?: boolean;
  /** Set while this person is in the board's call. */
  call?: CallPresence | null;
};

/** What everyone on the board sees about someone in the call. */
export type CallPresence = {
  video: boolean; muted: boolean; since: number;
  /** Which call: "open" (or none, from older pages) is the one anyone on the board can join; any other id is a call between chosen people. */
  id?: string;
  /** The people (user ids) this person called: they are rung, and in a call between chosen people only they can join. */
  to?: string[];
  /** When this person raised a hand, while it is up. */
  hand?: number;
  /** When this person started sharing a screen, while they share one. */
  screen?: number;
};

/** Must match MSG_SIGNAL in server/room.ts. */
const MSG_SIGNAL = 10;
/** A note relayed through the board's live connection; `sender` is stamped by the server from the sender's token. */
export type Signal = { kind: string; from: number; to?: number; sender: { id: string; name: string; color: string }; [k: string]: unknown };

/** Shared, board-wide facilitation state kept in the Y.Doc "session" map. */
export type TimerState = { running: boolean; endsAt: number; remainingMs: number; durationMs: number; by: string } | null;
export type VoteSession = { id: string; title: string; votesPerUser: number; open: boolean; anonymous: boolean; by: string; startedAt: number } | null;
export type PrivateMode = { on: boolean; by: string } | null;
export type SessionState = {
  timer: TimerState; vote: VoteSession; privateMode: PrivateMode; boardScale: BoardScale; unit: Unit | null;
  /** Board background color chosen in the board menu (null: the default). */
  background: string | null;
  /** Where the board opens for everyone (null: fit the whole board). */
  startView: Viewport | null;
};

export type ConnStatus = "connecting" | "connected" | "disconnected" | "denied" | "signed-out";

export function useBoard(boardId: string, shareToken: string | null, realtimeUrl: string) {
  const doc = useMemo(() => new Y.Doc(), [boardId]);
  const map = useMemo(() => doc.getMap<BoardElement>("elements"), [doc]);
  const undo = useMemo(() => new Y.UndoManager(map, { captureTimeout: 400 }), [map]);
  const [elements, setElements] = useState<BoardElement[]>([]);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [status, setStatus] = useState<ConnStatus>("connecting");
  const [synced, setSynced] = useState(false);
  const [me, setMe] = useState<{ id: string; name: string; color: string; avatar?: string | null; canEdit: boolean } | null>(null);
  const sessionMap = useMemo(() => doc.getMap<unknown>("session"), [doc]);
  // votes: key "<voteId>|<userId>" -> element ids that user voted for
  const votesMap = useMemo(() => doc.getMap<string[]>("votes"), [doc]);
  const [session, setSession] = useState<SessionState>({ timer: null, vote: null, privateMode: null, boardScale: null, unit: null, background: null, startView: null });
  const [votes, setVotes] = useState<Map<string, string[]>>(new Map());
  const providerRef = useRef<WebsocketProvider | null>(null);
  const meRef = useRef<{ id: string; name: string; color: string } | null>(null);
  const signalListeners = useMemo(() => new Set<(s: Signal) => void>(), []);

  useEffect(() => {
    const update = () => setElements(Array.from(map.values()).sort((a, b) => a.z - b.z));
    map.observe(update);
    update();
    return () => map.unobserve(update);
  }, [map]);

  useEffect(() => {
    const upd = () => setSession({
      timer: (sessionMap.get("timer") as TimerState) ?? null,
      vote: (sessionMap.get("vote") as VoteSession) ?? null,
      privateMode: (sessionMap.get("privateMode") as PrivateMode) ?? null,
      boardScale: (sessionMap.get("boardScale") as BoardScale) ?? null,
      unit: (sessionMap.get("unit") as Unit) ?? null,
      background: (sessionMap.get("background") as string) ?? null,
      startView: (sessionMap.get("startView") as Viewport) ?? null,
    });
    const updVotes = () => setVotes(new Map(votesMap.entries()));
    sessionMap.observe(upd);
    votesMap.observe(updVotes);
    upd(); updVotes();
    return () => { sessionMap.unobserve(upd); votesMap.unobserve(updVotes); };
  }, [sessionMap, votesMap]);

  useEffect(() => {
    let cancelled = false;
    let provider: WebsocketProvider | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let awFrame = 0;
    // When the last realtime token was issued, and the guest id it carries (kept so a guest stays the same peer).
    let tokenAt = 0;
    let guestId: string | null = null;
    const tokenUrl = () => {
      const q = new URLSearchParams();
      if (shareToken) q.set("share", shareToken);
      if (guestId) q.set("guest", guestId);
      const s = q.toString();
      return `/api/boards/${boardId}/realtime-token${s ? `?${s}` : ""}`;
    };
    type TokenInfo = { token: string; id: string; name: string; color: string; avatar?: string | null; canEdit: boolean };
    // A fresh realtime token; "denied" when the server says this person can't open the board, "signed-out" when
    // they need to sign in again; or null when the server couldn't be reached (offline, a laptop just waking, a
    // passing server error): those are retried.
    type Refusal = "denied" | "signed-out";
    const fetchToken = async (): Promise<TokenInfo | Refusal | null> => {
      try {
        const res = await fetch(tokenUrl(), { cache: "no-store" });
        if (res.status === 401) return "signed-out";
        if (res.status === 403 || res.status === 404) return "denied";
        if (!res.ok) return null;
        return (await res.json()) as TokenInfo;
      } catch {
        return null;
      }
    };
    const deny = (why: Refusal = "denied") => {
      clearTimeout(retry);
      provider?.disconnect();
      setStatus(why);
    };
    const applyToken = (t: TokenInfo) => {
      tokenAt = Date.now();
      failures = 0;
      if (t.id.startsWith("guest:")) guestId = t.id;
      setMe({ id: t.id, name: t.name, color: t.color, avatar: t.avatar, canEdit: t.canEdit });
      meRef.current = { id: t.id, name: t.name, color: t.color };
      if (provider) {
        provider.params = { ...provider.params, token: t.token };
        provider.awareness.setLocalStateField("user", { id: t.id, name: t.name, color: t.color, avatar: t.avatar });
      }
    };
    // Gets a new token (realtime tokens expire, so a tab left open overnight can't reconnect with its old one) and,
    // with reconnect, opens the connection again. Only a refusal from the server shows "no access".
    const refresh = async (reconnect: boolean) => {
      clearTimeout(retry);
      const t = await fetchToken();
      if (cancelled) return;
      if (t === "denied" || t === "signed-out") { deny(t); return; }
      if (!t) {
        failures++;
        if (reconnect) retry = setTimeout(() => void refresh(true), Math.min(30_000, 1000 * 2 ** failures));
        return;
      }
      applyToken(t);
      if (reconnect) provider?.connect();
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible" || !provider || cancelled) return;
      // Back on the tab: if the connection dropped while it was hidden, reconnect now with a fresh token
      // instead of waiting out the backoff; otherwise just renew an old token for the next reconnect.
      if (!provider.wsconnected) void refresh(true);
      else if (Date.now() - tokenAt > 60 * 60 * 1000) void refresh(false);
    };
    const onOnline = () => { if (provider && !provider.wsconnected && !cancelled) void refresh(true); };

    (async () => {
      let t = await fetchToken();
      while (!t && !cancelled) {
        failures++;
        await new Promise((r) => { retry = setTimeout(r, Math.min(30_000, 1000 * 2 ** failures)); });
        t = await fetchToken();
      }
      if (cancelled || !t) return;
      if (t === "denied" || t === "signed-out") { setStatus(t); return; }
      applyToken(t);
      const { id, name, color, avatar, token } = t;
      // A path like "/realtime" means the same host as the page (Cloudflare deploys).
      const wsUrl = realtimeUrl.startsWith("/") ? `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${realtimeUrl}` : realtimeUrl;
      provider = new WebsocketProvider(wsUrl, boardId, doc, { params: { token } });
      providerRef.current = provider;
      provider.awareness.setLocalStateField("user", { id, name, color, avatar });
      provider.messageHandlers[MSG_SIGNAL] = (_enc, decoder) => {
        try {
          const sig = JSON.parse(decoding.readVarString(decoder)) as Signal;
          signalListeners.forEach((fn) => fn(sig));
        } catch { /* ignore a malformed signal */ }
      };
      provider.on("status", ({ status }: { status: string }) => setStatus(status as ConnStatus));
      provider.on("sync", (s: boolean) => s && setSynced(true));
      provider.on("connection-close", (ev: CloseEvent | null) => {
        if (ev?.code !== 4401) return;
        // The server turned the token down. Most likely it expired while the tab sat idle: get a new one and
        // reconnect. Only a token issued moments ago being refused is a real refusal.
        const usedToken = new URL((ev.target as WebSocket | null)?.url ?? "", location.href).searchParams.get("token");
        if (usedToken === provider?.params.token && Date.now() - tokenAt < 15_000) deny();
        else void refresh(true);
      });
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("online", onOnline);
      const aw = provider.awareness;
      const readPeers = () => {
        awFrame = 0;
        if (cancelled) return;
        const list: Peer[] = [];
        aw.getStates().forEach((s, clientId) => {
          if (clientId === doc.clientID || !s.user) return;
          list.push({
            clientId, userId: s.user.id, name: s.user.name, color: s.user.color, avatar: s.user.avatar, cursor: s.cursor, selection: s.selection,
            viewport: s.viewport, reaction: s.reaction, summon: s.summon, presenting: s.presenting, call: s.call,
          });
        });
        setPeers(list);
      };
      const onAw = (ch?: { added: number[]; updated: number[]; removed: number[] }) => {
        // Our own cursor and selection changes don't change the peers: skip them, or every pointer move would
        // re-render the whole board.
        if (ch && [...ch.added, ...ch.updated, ...ch.removed].every((id) => id === doc.clientID)) return;
        // Every peer's cursor sends a change per pointer move. The board is drawn once a frame, so the peers are read once a
        // frame too, however many changes came in. A hidden tab gets no frames: there they are read at once (a call still rings).
        if (document.hidden) { cancelAnimationFrame(awFrame); readPeers(); }
        else if (!awFrame) awFrame = requestAnimationFrame(readPeers);
      };
      aw.on("change", onAw);
    })();
    return () => {
      cancelled = true;
      clearTimeout(retry);
      cancelAnimationFrame(awFrame);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      provider?.awareness.setLocalState(null);
      provider?.destroy();
      providerRef.current = null;
    };
  }, [boardId, shareToken, realtimeUrl, doc, signalListeners]);

  // Notes brought in by an earlier Miro import get the look of notes drawn here (see oldMiroStickyFix). Done once the
  // board has loaded, by someone who can edit it, outside the undo history so Undo doesn't bring the old look back.
  const canEdit = !!me?.canEdit;
  useEffect(() => {
    if (!synced || !canEdit) return;
    const fixes = [...map.values()].map((e) => [e, oldMiroStickyFix(e)] as const).filter(([, p]) => p);
    if (fixes.length) doc.transact(() => fixes.forEach(([e, p]) => map.set(e.id, { ...e, ...p } as BoardElement)), "miro-sticky-fix");
  }, [synced, canEdit, map, doc]);

  useEffect(() => () => { undo.destroy(); doc.destroy(); }, [doc, undo]);

  const api = useMemo(() => {
    const transact = (fn: () => void) => doc.transact(fn);
    return {
      add(els: BoardElement[]) {
        // New items put down on a calendar's day belong to that day; copies put down elsewhere leave their day behind.
        els = onCalendarDays(els, [...map.values()]);
        // Stamp the creator on new elements (copies of someone else's note keep the original author).
        const a = meRef.current;
        transact(() => els.forEach((e) => map.set(e.id, e.author || !a ? e : { ...e, author: { id: a.id, name: a.name, color: a.color } })));
      },
      update(id: string, patch: Partial<BoardElement>) {
        const cur = map.get(id);
        if (cur) map.set(id, { ...cur, ...patch } as BoardElement);
      },
      updateMany(patches: { id: string; patch: Partial<BoardElement> }[]) {
        transact(() => patches.forEach(({ id, patch }) => {
          const cur = map.get(id);
          if (cur) map.set(id, { ...cur, ...patch } as BoardElement);
        }));
      },
      remove(ids: string[]) {
        transact(() => {
          const set = new Set(ids);
          ids.forEach((id) => map.delete(id));
          // Detach connectors from deleted elements rather than leaving dangling references.
          map.forEach((el) => {
            if (el.type !== "connector") return;
            const c = el as import("@/lib/board/types").ConnectorElement;
            if ((c.from.id && set.has(c.from.id)) || (c.to.id && set.has(c.to.id))) map.delete(c.id);
          });
        });
      },
      /** Replace every element at once (restoring a version). Undoable like any other edit. */
      replaceAll(els: BoardElement[]) {
        transact(() => {
          const keep = new Set(els.map((e) => e.id));
          Array.from(map.keys()).forEach((id) => { if (!keep.has(id)) map.delete(id); });
          els.forEach((e) => {
            const cur = map.get(e.id);
            if (!cur || JSON.stringify(cur) !== JSON.stringify(e)) map.set(e.id, e);
          });
        });
      },
      /** The whole document, encoded, e.g. to save a named version. */
      encodeState: () => Y.encodeStateAsUpdate(doc),
      get: (id: string) => map.get(id),
      undo: () => undo.undo(),
      redo: () => undo.redo(),
      setCursor(p: { x: number; y: number } | null) { providerRef.current?.awareness.setLocalStateField("cursor", p); },
      setSelection(ids: string[]) { providerRef.current?.awareness.setLocalStateField("selection", ids); },
      setPresence(field: "viewport" | "reaction" | "summon" | "presenting" | "call", value: unknown) {
        providerRef.current?.awareness.setLocalStateField(field, value);
      },
      setSession<K extends keyof SessionState>(key: K, value: SessionState[K]) {
        if (value === null) sessionMap.delete(key); else sessionMap.set(key, value);
      },
      setVotes(key: string, ids: string[]) { votesMap.set(key, ids); },
      clearVotes(voteId: string) {
        transact(() => Array.from(votesMap.keys()).filter((k) => k.startsWith(`${voteId}|`)).forEach((k) => votesMap.delete(k)));
      },
    };
  }, [doc, map, undo, sessionMap, votesMap]);

  const signal = useMemo(() => ({
    /** This browser tab's id on the board (the one peers are listed by). */
    clientId: () => doc.clientID,
    /** Send to one peer (by clientId), or to everyone else on the board. Returns false while offline. */
    send(msg: { kind: string; to?: number; [k: string]: unknown }) {
      const ws = providerRef.current?.ws;
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SIGNAL);
      encoding.writeVarString(enc, JSON.stringify({ ...msg, from: doc.clientID }));
      ws.send(encoding.toUint8Array(enc));
      return true;
    },
    listen(fn: (s: Signal) => void) { signalListeners.add(fn); return () => { signalListeners.delete(fn); }; },
  }), [doc, signalListeners]);

  return { elements, peers, status, synced, me, api, session, votes, doc, signal };
}

export type BoardApi = ReturnType<typeof useBoard>["api"];
export type BoardSignal = ReturnType<typeof useBoard>["signal"];
