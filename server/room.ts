/**
 * One board's live session: a Y.Doc plus who is connected, speaking the standard y-websocket
 * protocol (sync + awareness). Transport-neutral, so the same code runs in the Node realtime server
 * (local and classic hosting) and in a Cloudflare Durable Object.
 */
import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as awarenessProtocol from "y-protocols/awareness";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import type { RealtimeClaims } from "../src/lib/token";
import type { BoardElement } from "../src/lib/board/types";
import { changeElements, dropElements, dropOrigin, type BoardChange, type DropAt } from "../src/lib/board/drop";
import { previewOfDoc } from "../src/lib/board/preview";

const MSG_SYNC = 0;
const MSG_AWARENESS = 1;
/**
 * Our own message type (y-websocket uses 0 to 3): a small JSON note from one client to another, or to
 * everyone on the board. Carries call signaling (WebRTC offers, answers, ICE candidates) and "new chat
 * message" pings. The server stamps who sent it, so nobody can speak for someone else.
 */
export const MSG_SIGNAL = 10;
const MAX_SIGNAL_BYTES = 64 * 1024;
const SAVE_DEBOUNCE_MS = 1500;
/** Keep an automatic version at most this often while a board is being edited. */
const VERSION_EVERY_MS = 10 * 60 * 1000;
export const MAX_AUTO_VERSIONS = 200;

/** A connected client, whatever the socket type. */
export type Peer = { send(data: Uint8Array): void; isOpen(): boolean };

/** Where board content lives (Postgres in both deployments). */
export type RoomStore = {
  load(boardId: string): Promise<{ content: Uint8Array | null; lastVersionAt: number }>;
  /** `preview` is the board's preview as JSON (src/lib/board/preview.ts), saved with it, and `itemCount` how many items it holds. */
  save(boardId: string, content: Uint8Array, preview: string, itemCount: number): Promise<void>;
  /** A version of the board; named ones (with a label) are kept, automatic ones pruned to MAX_AUTO_VERSIONS. */
  snapshot(boardId: string, content: Uint8Array, elementCount: number, label?: string): Promise<void>;
};

type Conn = { peer: Peer; claims: RealtimeClaims; awarenessIds: Set<number> };

export class Room {
  doc = new Y.Doc();
  awareness = new awarenessProtocol.Awareness(this.doc);
  conns = new Map<Peer, Conn>();
  saveTimer: ReturnType<typeof setTimeout> | null = null;
  dirty = false;
  lastVersionAt = 0;

  constructor(public boardId: string, private store: RoomStore) {
    this.awareness.setLocalState(null);
    this.doc.on("update", (update: Uint8Array, origin: unknown) => {
      this.dirty = true;
      this.scheduleSave();
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      syncProtocol.writeUpdate(enc, update);
      this.broadcast(encoding.toUint8Array(enc), origin as Peer | undefined);
    });
    this.awareness.on("update", ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      const changed = added.concat(updated, removed);
      const conn = this.conns.get(origin as Peer);
      if (conn) {
        added.forEach((id) => conn.awarenessIds.add(id));
        // A page that reconnects brings its id along before the old connection is gone: it takes the id over once
        // nobody else holds it, or its signals (call setup) would be dropped for good.
        updated.forEach((id) => { if (!Array.from(this.conns.values()).some((c) => c.awarenessIds.has(id))) conn.awarenessIds.add(id); });
        removed.forEach((id) => conn.awarenessIds.delete(id));
      }
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_AWARENESS);
      encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(this.awareness, changed));
      this.broadcast(encoding.toUint8Array(enc));
    });
  }

  async load() {
    const { content, lastVersionAt } = await this.store.load(this.boardId);
    if (content) Y.applyUpdate(this.doc, content, "load");
    this.lastVersionAt = lastVersionAt;
    this.dirty = false;
  }

  scheduleSave() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.save(), SAVE_DEBOUNCE_MS);
  }

  async save() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.dirty) return;
    this.dirty = false;
    const state = Y.encodeStateAsUpdate(this.doc);
    try {
      await this.store.save(this.boardId, state, JSON.stringify(previewOfDoc(this.doc)), this.doc.getMap("elements").size);
      // Automatic version history: one snapshot per VERSION_EVERY_MS of editing.
      if (Date.now() - this.lastVersionAt >= VERSION_EVERY_MS) {
        this.lastVersionAt = Date.now();
        await this.store.snapshot(this.boardId, state, this.doc.getMap("elements").size);
      }
    } catch (e) {
      console.error(`[realtime] failed to save board ${this.boardId}`, e);
      this.dirty = true;
    }
  }

  /**
   * Elements another app sends in (laid out from 0, 0): placed next to the board's contents (or at `at`) and saved at once. With an
   * agent name (such as "Claude" through MCP), people with the board open see it as a collaborator putting them there.
   */
  async drop(elements: BoardElement[], agent?: string, at?: DropAt) {
    if (agent && elements.length) {
      const o = dropOrigin(this.doc, at);
      await this.agentGoTo(agent, { x: o.x + 40, y: o.y + 40 }, []);
    }
    const area = dropElements(this.doc, elements, at);
    if (agent) this.agentLinger(agent, elements.filter((e) => e.type !== "frame").map((e) => e.id).slice(0, 50));
    await this.save();
    return area;
  }

  // ── An app working on the board, shown like a person: a named cursor and avatar ──

  private agentAt: { x: number; y: number } | null = null;
  private agentTimer: ReturnType<typeof setTimeout> | null = null;

  /** Glides the agent's cursor to `to` (about half a second), with `selection` highlighted. */
  private async agentGoTo(name: string, to: { x: number; y: number }, selection: string[]) {
    if (this.conns.size === 0) return;
    if (this.agentTimer) { clearTimeout(this.agentTimer); this.agentTimer = null; }
    const from = this.agentAt ?? { x: to.x - 240, y: to.y - 160 };
    const user = { id: `agent:${name}`, name, color: "#7c3aed", agent: true };
    const STEPS = 8;
    for (let i = 1; i <= STEPS; i++) {
      const t = i / STEPS, e = 1 - (1 - t) ** 3;
      const cursor = { x: Math.round(from.x + (to.x - from.x) * e), y: Math.round(from.y + (to.y - from.y) * e) };
      this.awareness.setLocalState({ user, cursor, selection: i === STEPS ? selection : [] });
      await new Promise((r) => setTimeout(r, 60));
    }
    this.agentAt = to;
  }

  /** Keeps the agent on the board with `selection` highlighted for a few seconds, then lets it leave. */
  private agentLinger(name: string, selection: string[]) {
    if (this.conns.size === 0) return;
    const at = this.agentAt;
    this.awareness.setLocalState({ user: { id: `agent:${name}`, name, color: "#7c3aed", agent: true }, cursor: at, selection });
    if (this.agentTimer) clearTimeout(this.agentTimer);
    this.agentTimer = setTimeout(() => { this.agentTimer = null; this.agentAt = null; this.awareness.setLocalState(null); }, 8000);
  }

  /** Where the agent points at for a change: the first item it touches. */
  private changeTarget(change: BoardChange) {
    const map = this.doc.getMap<BoardElement>("elements");
    const id = change.move?.[0]?.id ?? change.update?.[0]?.id ?? change.remove?.[0];
    const el = id ? map.get(id) : undefined;
    return el && typeof el.x === "number" ? { x: el.x + Math.min(el.width || 0, 160) / 2, y: el.y + Math.min(el.height || 0, 120) / 2 } : null;
  }

  /**
   * Changes another app asks for (edits, moves, deletions), saved at once. With a label, the board is first kept as a named
   * version, so the change can be undone from the board's version history.
   */
  async change(change: BoardChange, label?: string, agent?: string) {
    if (label) {
      await this.save();
      await this.store.snapshot(this.boardId, Y.encodeStateAsUpdate(this.doc), this.doc.getMap("elements").size, label);
    }
    const touched = [...(change.move ?? []).map((m) => m.id), ...(change.update ?? []).map((u) => u.id), ...(change.remove ?? [])].slice(0, 50);
    const target = agent ? this.changeTarget(change) : null;
    if (agent && target) await this.agentGoTo(agent, target, touched);
    const result = changeElements(this.doc, change);
    if (agent) {
      // After a move the cursor rests where the first item went.
      const m = change.move?.[0];
      if (m && this.agentAt) this.agentAt = { x: this.agentAt.x + m.dx, y: this.agentAt.y + m.dy };
      this.agentLinger(agent, [...result.moved, ...result.updated]);
    }
    await this.save();
    return result;
  }

  /** Add a client: greet it with our state vector and the current awareness, then replay what it already sent. */
  join(peer: Peer, claims: RealtimeClaims, pending: Uint8Array[] = []) {
    const conn: Conn = { peer, claims, awarenessIds: new Set() };
    this.conns.set(peer, conn);
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MSG_SYNC);
    syncProtocol.writeSyncStep1(enc, this.doc);
    peer.send(encoding.toUint8Array(enc));
    const states = this.awareness.getStates();
    if (states.size > 0) {
      const aw = encoding.createEncoder();
      encoding.writeVarUint(aw, MSG_AWARENESS);
      encoding.writeVarUint8Array(aw, awarenessProtocol.encodeAwarenessUpdate(this.awareness, Array.from(states.keys())));
      peer.send(encoding.toUint8Array(aw));
    }
    for (const m of pending) this.receive(peer, m);
  }

  receive(peer: Peer, data: Uint8Array) {
    const conn = this.conns.get(peer);
    if (!conn) return;
    try {
      const decoder = decoding.createDecoder(data);
      const type = decoding.readVarUint(decoder);
      if (type === MSG_SYNC) {
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, MSG_SYNC);
        const syncType = decoding.readVarUint(decoder);
        if (syncType === syncProtocol.messageYjsSyncStep1) {
          syncProtocol.readSyncStep1(decoder, enc, this.doc);
        } else if (conn.claims.canEdit) {
          // Step 2 and incremental updates both carry document changes.
          if (syncType === syncProtocol.messageYjsSyncStep2) syncProtocol.readSyncStep2(decoder, this.doc, peer);
          else if (syncType === syncProtocol.messageYjsUpdate) syncProtocol.readUpdate(decoder, this.doc, peer);
        }
        // Read-only clients' document changes are dropped silently.
        if (encoding.length(enc) > 1) peer.send(encoding.toUint8Array(enc));
      } else if (type === MSG_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(this.awareness, decoding.readVarUint8Array(decoder), peer);
      } else if (type === MSG_SIGNAL) {
        this.relay(conn, decoding.readVarString(decoder));
      }
    } catch (e) {
      console.error("[realtime] bad message", e);
    }
  }

  /**
   * Pass a signal on: to the client whose awareness id is `to`, or to everyone else when there is none.
   * `from` must be one of the sender's own awareness ids; the server adds the sender's name from its token.
   */
  relay(conn: Conn, text: string) {
    if (text.length > MAX_SIGNAL_BYTES) return;
    let msg: Record<string, unknown>;
    try { msg = JSON.parse(text); } catch { return; }
    if (!msg || typeof msg !== "object" || typeof msg.from !== "number" || !conn.awarenessIds.has(msg.from)) return;
    msg.sender = { id: conn.claims.sub, name: conn.claims.name, color: conn.claims.color };
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MSG_SIGNAL);
    encoding.writeVarString(enc, JSON.stringify(msg));
    const out = encoding.toUint8Array(enc);
    if (typeof msg.to === "number") {
      for (const c of this.conns.values()) if (c.awarenessIds.has(msg.to) && c.peer.isOpen()) c.peer.send(out);
    } else this.broadcast(out, conn.peer);
  }

  /** Remove a client. Resolves true when the room is now empty and saved. */
  async leave(peer: Peer) {
    const conn = this.conns.get(peer);
    if (!conn) return false;
    this.conns.delete(peer);
    awarenessProtocol.removeAwarenessStates(this.awareness, Array.from(conn.awarenessIds), null);
    if (this.conns.size > 0) return false;
    await this.save();
    return this.conns.size === 0;
  }

  destroy() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    if (this.agentTimer) clearTimeout(this.agentTimer);
    this.awareness.destroy();
    this.doc.destroy();
  }

  broadcast(msg: Uint8Array, except?: Peer) {
    for (const peer of this.conns.keys()) if (peer !== except && peer.isOpen()) peer.send(msg);
  }
}

/** The Postgres-backed store, given a Prisma client factory (one per operation on Workers). */
export function prismaStore(withDb: <T>(fn: (db: import("../src/lib/prismaClient").Db) => Promise<T>) => Promise<T>): RoomStore {
  return {
    load: (boardId) => withDb(async (db) => {
      const board = await db.board.findUnique({ where: { id: boardId }, select: { content: true } });
      const last = await db.boardVersion.findFirst({ where: { boardId }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
      return { content: board?.content ? new Uint8Array(board.content) : null, lastVersionAt: last?.createdAt.getTime() ?? 0 };
    }),
    save: (boardId, content, preview, itemCount) => withDb(async (db) => {
      await db.board.update({ where: { id: boardId }, data: { content: new Uint8Array(content), preview, itemCount }, select: { id: true } });
    }),
    snapshot: (boardId, content, elementCount, label) => withDb(async (db) => {
      await db.boardVersion.create({ data: { boardId, content: new Uint8Array(content), auto: !label, label: label ?? null, elementCount }, select: { id: true } });
      if (label) return;
      const stale = await db.boardVersion.findMany({
        where: { boardId, auto: true }, orderBy: { createdAt: "desc" }, skip: MAX_AUTO_VERSIONS, select: { id: true },
      });
      if (stale.length) await db.boardVersion.deleteMany({ where: { id: { in: stale.map((v) => v.id) } } });
    }),
  };
}
