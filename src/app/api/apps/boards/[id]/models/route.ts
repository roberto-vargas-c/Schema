import { NextResponse } from "next/server";
import { imageSize } from "@/lib/apps";
import { appBoard, appError, boardElements, fileOf, keepAsset } from "@/lib/appBoard";
import { changeOnBoard, dropOnBoard } from "@/lib/boardDrop";
import { mediaBucket, uploadLimit, DB_MAX_BYTES } from "@/lib/media";
import { MODEL_FORMATS } from "@/lib/board/models";
import { findRhino, modelItem, modelPatch, readLayersField, readViewField, rhinoKey, type RhinoModel } from "@/lib/board/rhino";
import { audit } from "@/lib/audit";
import { APP_URL } from "@/lib/mail";

const TYPE = MODEL_FORMATS["3dm"].mime;
/** How every Rhino file begins. */
const MAGIC = "3D Geometry File Format";

/**
 * For the Rhino plug-in ("Send to Schema"): puts a Rhino model on a board, or brings the one it sent before up to date.
 * A form with "file" (the .3dm, saved with its render meshes), "name", and optionally "key" (sent again with the same key,
 * the model already on the board gets the new file and keeps its place), "doc" (the Rhino file's name), "poster" (a picture
 * of the model as the viewport showed it), "view" (that camera, as the board's viewer keeps views) and "layers" (their names).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await appBoard(req, id);
  if (r.error) return r.error;

  let form: FormData;
  try { form = await req.formData(); } catch { return appError("Send a form with the model", 400); }
  const file = fileOf(form, "file");
  if (!file) return appError("No model", 400);
  const limit = uploadLimit(TYPE, !!mediaBucket());
  if (file.size > limit) return appError(`The model is ${Math.ceil(file.size / 1024 / 1024)} MB. Models can be up to ${Math.round(limit / 1024 / 1024)} MB here: send fewer objects.`, 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.subarray(0, MAGIC.length)) !== MAGIC) return appError("That isn't a Rhino file", 415);

  const posterFile = fileOf(form, "poster");
  let poster: RhinoModel["poster"];
  if (posterFile && posterFile.size <= DB_MAX_BYTES) {
    const pb = new Uint8Array(await posterFile.arrayBuffer());
    const size = imageSize(pb);
    if (size && size.width > 0 && size.height > 0) poster = { src: await keepAsset(id, pb, size.type), width: size.width, height: size.height };
  }
  const name = (String(form.get("name") ?? "").trim().slice(0, 120) || "Rhino model").replace(/(\.3dm)?$/i, ".3dm");
  const model: RhinoModel = {
    src: await keepAsset(id, bytes, TYPE), name, size: bytes.length, key: rhinoKey(form.get("key")), doc: String(form.get("doc") ?? "").trim().slice(0, 120),
    poster, view: readViewField(form.get("view")), layers: readLayersField(form.get("layers")),
  };

  const url = `${APP_URL()}/board/${id}`;
  const cur = model.key ? findRhino(await boardElements(id), model.key, "model") : undefined;
  if (cur) {
    const done = await changeOnBoard(id, { update: [{ id: cur.id, patch: modelPatch(cur, model) }] }, `Before ${name} was updated from Rhino`, "Rhino");
    if (done.updated.length) {
      await audit(r.board.workspaceId, r.caller.user, "board.items_edited", { type: "board", id, name: r.board.title }, { via: r.caller.app, models: 1 });
      return NextResponse.json({ url, item: cur.id, updated: true });
    }
    // it was deleted from the board since: put it there again
  }
  const el = modelItem(model);
  await dropOnBoard(id, [el], "Rhino");
  await audit(r.board.workspaceId, r.caller.user, "board.items_added", { type: "board", id, name: r.board.title }, { via: r.caller.app, models: 1 });
  return NextResponse.json({ url, item: el.id, updated: false });
}
