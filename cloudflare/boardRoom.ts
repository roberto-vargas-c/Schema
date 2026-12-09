/**
 * Live collaboration on Cloudflare: one Durable Object per board holds the Y.Doc and every
 * connected client's socket, so all editors of a board meet in the same place.
 */
import { DurableObject } from "cloudflare:workers";
import { makePrisma } from "../src/lib/prismaClient";
import { INTERNAL_HEADER, internalKey, sameString, verifyRealtime } from "../src/lib/token";
import type { BoardElement } from "../src/lib/board/types";
import { readDropAt, type BoardChange } from "../src/lib/board/drop";

/** The name an app works under on the board (e.g. "Claude"), shown on its cursor. */
const agentName = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 40) : undefined);
import { Room, prismaStore, type Peer } from "../server/room";

export type Env = {
  BOARD_ROOM: DurableObjectNamespace<BoardRoom>;
  HYPERDRIVE: Hyperdrive;
  AUTH_SECRET: string;
};

export class BoardRoom extends DurableObject<Env> {
  private room: Promise<Room> | null = null;
  private peers = new Map<WebSocket, Peer>();

  private getRoom(boardId: string) {
    this.room ??= (async () => {
      // A fresh database client for each load or save, through Hyperdrive's connection pool.
      const store = prismaStore(async (fn) => {
        const db = makePrisma(this.env.HYPERDRIVE.connectionString);
        try { return await fn(db); } finally { await db.$disconnect(); }
      });
      const r = new Room(boardId, store);
      await r.load();
      return r;
    })();
    this.room.catch(() => { this.room = null; });
    return this.room;
  }

  /** Elements from another app (POST /drop/<boardId> from the web app, never from the outside: the Worker only routes /realtime/). */
  private async drop(req: Request, boardId: string) {
    if (!sameString(req.headers.get(INTERNAL_HEADER) ?? "", await internalKey())) return new Response("Not allowed", { status: 403 });
    const body = (await req.json().catch(() => null)) as { elements?: BoardElement[]; agent?: unknown; at?: unknown } | null;
    if (!Array.isArray(body?.elements)) return new Response("Bad request", { status: 400 });
    const room = await this.getRoom(boardId);
    const area = await room.drop(body.elements, agentName(body.agent), readDropAt(body.at));
    // Nobody has the board open: the room was only loaded for this, so let it go.
    if (this.peers.size === 0) { room.destroy(); this.room = null; }
    return Response.json(area);
  }

  /** Edits, moves and deletions from another app (POST /change/<boardId> from the web app, like /drop/). */
  private async change(req: Request, boardId: string) {
    if (!sameString(req.headers.get(INTERNAL_HEADER) ?? "", await internalKey())) return new Response("Not allowed", { status: 403 });
    const body = (await req.json().catch(() => null)) as { change?: BoardChange; label?: unknown; agent?: unknown } | null;
    if (!body?.change || typeof body.change !== "object") return new Response("Bad request", { status: 400 });
    const room = await this.getRoom(boardId);
    const result = await room.change(body.change, typeof body.label === "string" ? body.label.slice(0, 120) : undefined, agentName(body.agent));
    if (this.peers.size === 0) { room.destroy(); this.room = null; }
    return Response.json(result);
  }

  async fetch(req: Request) {
    const path = new URL(req.url).pathname;
    if (req.method === "POST" && path.startsWith("/drop/")) return this.drop(req, decodeURIComponent(path.slice(6)));
    if (req.method === "POST" && path.startsWith("/change/")) return this.change(req, decodeURIComponent(path.slice(8)));
    if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const url = new URL(req.url);
    const boardId = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() ?? "");
    const pair = new WebSocketPair();
    const [client, ws] = [pair[0], pair[1]];
    ws.accept();
    // Newer compatibility dates deliver binary messages as Blobs unless asked otherwise.
    (ws as unknown as { binaryType: string }).binaryType = "arraybuffer";

    // Buffer what arrives while we check the token and load the board (the client speaks first).
    const pending: Uint8Array[] = [];
    let peer: Peer | null = null;
    let room: Room | null = null;
    ws.addEventListener("message", (ev) => {
      const data = typeof ev.data === "string" ? new TextEncoder().encode(ev.data) : new Uint8Array(ev.data);
      if (peer && room) room.receive(peer, data);
      else pending.push(data);
    });
    const close = async () => {
      if (!peer || !room) return;
      const p = peer, r = room;
      peer = null;
      this.peers.delete(ws);
      if (await r.leave(p)) {
        r.destroy();
        this.room = null;
      }
    };
    ws.addEventListener("close", () => void close());
    ws.addEventListener("error", () => void close());

    void (async () => {
      const claims = await verifyRealtime(url.searchParams.get("token") ?? "");
      if (!claims || claims.boardId !== boardId) {
        ws.close(4401, "unauthorized");
        return;
      }
      try {
        room = await this.getRoom(boardId);
      } catch (e) {
        console.error(`[realtime] couldn't load board ${boardId}`, e);
        ws.close(1011, "couldn't load the board");
        return;
      }
      peer = { send: (d) => ws.send(d), isOpen: () => ws.readyState === WebSocket.OPEN };
      this.peers.set(ws, peer);
      room.join(peer, claims, pending);
    })();

    return new Response(null, { status: 101, webSocket: client });
  }
}
