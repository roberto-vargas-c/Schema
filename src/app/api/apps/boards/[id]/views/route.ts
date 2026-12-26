import { NextResponse } from "next/server";
import { imageSize } from "@/lib/apps";
import { appBoard, appError, boardElements, fileOf, keepAsset } from "@/lib/appBoard";
import { changeOnBoard, dropOnBoard } from "@/lib/boardDrop";
import { DB_MAX_BYTES } from "@/lib/media";
import { findRhino, readRenderField, rhinoKey, viewItems, viewPatch, type RhinoView } from "@/lib/board/rhino";
import { audit } from "@/lib/audit";
import { APP_URL } from "@/lib/mail";

/**
 * For the Rhino plug-in: puts a picture of a viewport on a board, or brings the one it sent before up to date.
 * A form with "file" (PNG, JPEG or WebP), "name" (the caption), and optionally "key" (sent again with the same key, the
 * picture on the board is replaced where it is) and "doc" (the Rhino file's name).
 * With "prompt" and/or "style" (a look of the AI render plug-in), a new picture also gets an AI image node joined to it,
 * holding those, so the render is one click away on the board.
 * With "made" (and "madeStyle"), the picture is itself an AI render made in Rhino from those words, and says so.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await appBoard(req, id);
  if (r.error) return r.error;

  let form: FormData;
  try { form = await req.formData(); } catch { return appError("Send a form with the picture", 400); }
  const file = fileOf(form, "file");
  if (!file) return appError("No picture", 400);
  if (file.size > DB_MAX_BYTES) return appError(`Pictures must be under ${DB_MAX_BYTES / 1024 / 1024} MB`, 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const size = imageSize(bytes);
  if (!size || size.width < 1 || size.height < 1) return appError("Send a PNG, JPEG or WebP picture", 415);

  const made = readRenderField(form.get("made"), form.get("madeStyle"));
  const view: RhinoView = {
    src: await keepAsset(id, bytes, size.type), width: size.width, height: size.height, name: String(form.get("name") ?? "").trim().slice(0, 120),
    key: rhinoKey(form.get("key")), doc: String(form.get("doc") ?? "").trim().slice(0, 120), ...(made && { made }),
  };
  const url = `${APP_URL()}/board/${id}`;
  const cur = view.key ? findRhino(await boardElements(id), view.key, "view") : undefined;
  if (cur) {
    const done = await changeOnBoard(id, { update: [{ id: cur.id, patch: viewPatch(cur, view) }] }, `Before ${view.name || "a view"} was updated from Rhino`, "Rhino");
    if (done.updated.length) {
      await audit(r.board.workspaceId, r.caller.user, "board.items_edited", { type: "board", id, name: r.board.title }, { via: r.caller.app, pictures: 1 });
      return NextResponse.json({ url, item: cur.id, updated: true });
    }
  }
  const els = viewItems(view, readRenderField(form.get("prompt"), form.get("style")));
  await dropOnBoard(id, els, "Rhino");
  await audit(r.board.workspaceId, r.caller.user, "board.items_added", { type: "board", id, name: r.board.title }, { via: r.caller.app, pictures: 1 });
  return NextResponse.json({ url, item: els[0].id, updated: false, ...(els[1] && { node: els[1].id }) });
}
