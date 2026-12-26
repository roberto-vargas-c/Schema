import "server-only";
import * as Y from "yjs";
import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { appCaller } from "./apps";
import { boardAccessForUser } from "./permissions";
import { createDbAsset } from "./assetBytes";
import { mediaBucket } from "./media";
import type { BoardElement } from "./board/types";

// What the routes for connected apps (src/app/api/apps) share: who is calling and for which board, keeping a file for a
// board, and reading what is on it.

export const appError = (error: string, status: number) => NextResponse.json({ error }, { status });

/** The caller of an app route and the board it names, when they may edit it; otherwise the answer to send instead. */
export async function appBoard(req: Request, boardId: string) {
  const caller = await appCaller(req);
  if (!caller) return { error: appError("Connect your Schema account again", 401) };
  const board = await db.board.findUnique({ where: { id: boardId }, select: { id: true, title: true, workspaceId: true, teamId: true, visibility: true, createdById: true } });
  if (!board || !(await boardAccessForUser(caller.user.id, board)).canEdit) return { error: appError("You can't edit that board", 403) };
  return { caller, board };
}

/** Keeps a file for a board (in object storage where there is some, else in the database) and gives its address. */
export async function keepAsset(boardId: string, bytes: Uint8Array, type: string) {
  const aid = randomBytes(16).toString("hex");
  const bucket = mediaBucket();
  if (bucket) {
    await bucket.put(aid, bytes, { httpMetadata: { contentType: type } });
    await db.asset.create({ data: { id: aid, boardId, mimeType: type, storage: "r2", size: bytes.length }, select: { id: true } });
  } else {
    await createDbAsset(aid, boardId, type, bytes.length, bytes);
  }
  return `/api/assets/${aid}`;
}

/** The items on a board as it was last saved. */
export async function boardElements(boardId: string): Promise<BoardElement[]> {
  const row = await db.board.findUnique({ where: { id: boardId }, select: { content: true } });
  if (!row?.content) return [];
  const doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(row.content));
  const els = [...doc.getMap<BoardElement>("elements").values()].filter((e) => e && typeof e === "object");
  doc.destroy();
  return els;
}

/** A form's file field, when it is a file. */
export const fileOf = (form: FormData, name: string) => { const f = form.get(name); return f instanceof File && f.size > 0 ? f : null; };
