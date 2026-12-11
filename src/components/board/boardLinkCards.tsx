"use client";

import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { BoardDrawing } from "@/components/BoardDrawing";
import type { BoardPreview } from "@/lib/board/preview";
import type { BoardRef, LinkedBoardInfo } from "@/lib/board/boardLinks";
import { loadImage } from "./imageCache";

/*
 * What board link cards draw: the linked board's name and a picture of it, fetched for whoever looks at the card. The picture
 * is the board's cover when it has one, otherwise its preview drawn as SVG (the boards list's drawing, BoardDrawing) and turned
 * into an image the canvas can draw. A card for a board the person can't open is locked and fetches nothing more.
 */

/** How long a card's answer is used before it is asked for again (a rename or a new cover shows after this). */
const FRESH_MS = 60_000;
/** The size the board's drawing is made at: big enough for a card on a zoomed-in board. */
const DRAW_W = 640, DRAW_H = 420;
/** Pictures inlined in a drawing at most (the rest stay grey): an SVG drawn as an image can't fetch them itself. */
const MAX_PICTURES = 16;

const infos = new Map<string, { at: number; p: Promise<LinkedBoardInfo> }>();
const pictures = new Map<string, Promise<HTMLImageElement | null>>();

const refKey = (ref: BoardRef) => `${ref.id}|${ref.frame ?? ""}`;

/** What the card is told about its board (cached for a minute). */
export function linkedBoardInfo(ref: BoardRef, fresh = false): Promise<LinkedBoardInfo> {
  const key = refKey(ref);
  const hit = infos.get(key);
  if (hit && !fresh && Date.now() - hit.at < FRESH_MS) return hit.p;
  const q = ref.frame ? `?frame=${encodeURIComponent(ref.frame)}` : "";
  const p = fetch(`/api/boards/${encodeURIComponent(ref.id)}/card${q}`)
    .then((r) => (r.ok ? (r.json() as Promise<LinkedBoardInfo>) : ({ locked: true } as const)))
    .catch(() => ({ locked: true } as const));
  infos.set(key, { at: Date.now(), p });
  return p;
}

/** The frames of a board, to pick where a new link lands. Empty when the board can't be opened. */
export async function boardFrames(id: string): Promise<{ id: string; title: string }[]> {
  const r = await fetch(`/api/boards/${encodeURIComponent(id)}/card?frames=1`).catch(() => null);
  const data = r?.ok ? ((await r.json().catch(() => null)) as { frames?: { id: string; title: string }[] } | null) : null;
  return data?.frames ?? [];
}

const toDataUrl = (blob: Blob) => new Promise<string>((res, rej) => {
  const fr = new FileReader();
  fr.onload = () => res(String(fr.result));
  fr.onerror = () => rej(fr.error);
  fr.readAsDataURL(blob);
});

/** The board's preview drawn as an image, the frame's part only when `area` is given. */
async function drawPreview(id: string, version: number, dark: boolean, area?: { x: number; y: number; width: number; height: number }) {
  const r = await fetch(`/api/boards/${encodeURIComponent(id)}/preview?v=${version}`).catch(() => null);
  const preview = r?.ok ? ((await r.json().catch(() => null)) as BoardPreview | null) : null;
  if (!preview?.elements?.length) return null;
  // Drawn once into a detached node, read back as markup.
  const host = document.createElement("div");
  const root = createRoot(host);
  await Promise.resolve(); // not inside React's own render or effect
  flushSync(() => root.render(<BoardDrawing elements={preview.elements} dark={dark} area={area} />));
  let svg = host.innerHTML;
  root.unmount();
  if (!svg.startsWith("<svg")) return null;
  // The board's pictures, put inside the drawing (an SVG shown as an image loads nothing from outside).
  const hrefs = [...new Set([...svg.matchAll(/href="(\/(?:api\/assets\/[0-9a-f]{32}(?:\/thumb)?|textures\/[\w/-]+\.webp))"/g)].map((m) => m[1]))].slice(0, MAX_PICTURES);
  const inlined = await Promise.all(hrefs.map(async (h) => {
    const b = await fetch(h).then((x) => (x.ok ? x.blob() : null)).catch(() => null);
    return b && b.size < 2_000_000 ? [h, await toDataUrl(b).catch(() => "")] as const : ([h, ""] as const);
  }));
  for (const [h, data] of inlined) if (data) svg = svg.split(`href="${h}"`).join(`href="${data}"`);
  svg = svg.replace(/^<svg/, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${DRAW_W}" height="${DRAW_H}"`);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = await imageOf(url);
    if (!img) return null;
    // Turned into a plain PNG, so the board's exports (which read the canvas back) never meet an SVG some browser won't let them read.
    const c = document.createElement("canvas");
    c.width = DRAW_W; c.height = DRAW_H;
    c.getContext("2d")!.drawImage(img, 0, 0);
    const png = await new Promise<Blob | null>((res) => { try { c.toBlob(res, "image/png"); } catch { res(null); } });
    return png ? imageOf(URL.createObjectURL(png)) : null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const imageOf = (src: string) => new Promise<HTMLImageElement | null>((res) => {
  const i = new window.Image();
  i.onload = () => res(i);
  i.onerror = () => res(null);
  i.src = src;
});

/** The picture a card shows: the board's cover, or a drawing of the board (or of the frame it opens on). */
function linkedBoardPicture(ref: BoardRef, info: Exclude<LinkedBoardInfo, { locked: true }>, dark: boolean) {
  if (info.cover && !info.frame) return loadImage(info.cover);
  const area = info.frame ? { x: info.frame.x, y: info.frame.y, width: info.frame.width, height: info.frame.height } : undefined;
  const key = `${refKey(ref)}|${info.version}|${dark ? 1 : 0}`;
  let p = pictures.get(key);
  if (!p) {
    p = drawPreview(ref.id, info.version, dark, area).catch(() => null);
    pictures.set(key, p);
  }
  return p;
}

/** A board link card's board: what it was told (undefined while asking) and its picture (null until there is one). */
export function useLinkedBoard(ref: BoardRef | null, dark: boolean) {
  const id = ref?.id ?? "", frame = ref?.frame ?? "";
  const [info, setInfo] = useState<LinkedBoardInfo | undefined>(undefined);
  const [picture, setPicture] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    const r: BoardRef = frame ? { id, frame } : { id };
    linkedBoardInfo(r).then((i) => {
      if (!alive) return;
      setInfo(i);
      if (i.locked) { setPicture(null); return; }
      void linkedBoardPicture(r, i, dark).then((pic) => { if (alive) setPicture(pic); });
    });
    return () => { alive = false; };
  }, [id, frame, dark]);
  return { info, picture };
}
