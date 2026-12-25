import { NextResponse } from "next/server";
import { imageSize } from "@/lib/apps";
import { appBoard, appError, boardElements, fileOf, keepAsset } from "@/lib/appBoard";
import { changeOnBoard, dropOnBoard } from "@/lib/boardDrop";
import { boardMaterials, materialsChange, readMaterialsField } from "@/lib/board/rhino";
import { audit } from "@/lib/audit";
import { APP_URL } from "@/lib/mail";

/** Largest texture taken with a material; a bigger one is left out and the swatch shows the material's color. */
const TEXTURE_MAX = 6 * 1024 * 1024;

/**
 * For the Rhino plug-in: the material swatches on a board (their code, name, finish, supplier, cost and color, and the
 * address of the picture each shows), to make Rhino materials from.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await appBoard(req, id);
  if (r.error) return r.error;
  const base = APP_URL();
  const materials = boardMaterials(await boardElements(id), (src) => (src.startsWith("/") ? `${base}${src}` : src));
  return NextResponse.json({ board: { id, title: r.board.title }, materials }, { headers: { "cache-control": "no-store" } });
}

/**
 * For the Rhino plug-in: Rhino's materials as swatches on a board. A form with "materials" (a JSON list of
 * { key, name, color: "#rrggbb", finish?, supplier?, cost? }), optionally one picture per material in a field named
 * "texture:<key>", "title" (the new frame's name) and "doc" (the Rhino file's name). Materials sent before (same key)
 * are brought up to date where they are; the others come in a new frame with the next free codes.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await appBoard(req, id);
  if (r.error) return r.error;

  let form: FormData;
  try { form = await req.formData(); } catch { return appError("Send a form with the materials", 400); }
  const mats = readMaterialsField(form.get("materials"));
  if (!mats.length) return appError("No materials", 400);
  const pictures = new Map<string, string>();
  for (const m of mats) {
    const f = fileOf(form, `texture:${m.key}`);
    if (!f || f.size > TEXTURE_MAX) continue;
    const bytes = new Uint8Array(await f.arrayBuffer());
    const size = imageSize(bytes);
    if (size && size.width > 0 && size.height > 0) pictures.set(m.key, await keepAsset(id, bytes, size.type));
  }
  const doc = String(form.get("doc") ?? "").trim().slice(0, 120);
  const title = String(form.get("title") ?? "").trim().slice(0, 120) || (doc ? `Materials · ${doc}` : "Materials from Rhino");
  const change = materialsChange(await boardElements(id), mats, pictures, title, doc);
  let updated = 0;
  if (change.update.length) {
    const done = await changeOnBoard(id, { update: change.update }, "Before materials were updated from Rhino", "Rhino");
    updated = mats.length - change.added;
    if (!done.updated.length) updated = 0;
  }
  if (change.add.length) await dropOnBoard(id, change.add, "Rhino");
  await audit(r.board.workspaceId, r.caller.user, change.added ? "board.items_added" : "board.items_edited", { type: "board", id, name: r.board.title }, { via: r.caller.app, materials: mats.length });
  return NextResponse.json({ url: `${APP_URL()}/board/${id}`, added: change.added, updated });
}
