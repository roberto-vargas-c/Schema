// Reads a model file once, when it is added: checks that it can be drawn, takes its picture (the poster the board shows
// while nobody is turning the model) and lists its layers.
import type { ModelFormat, ModelView } from "@/lib/board/models";
import { parseModel } from "./loaders";
import { ModelStage } from "./stage";

export const POSTER_WIDTH = 960;

export async function readModelFile(file: Blob, format: ModelFormat, aspect = 4 / 3): Promise<{ poster: Blob; view: ModelView; layers: string[] }> {
  const model = await parseModel(format, await file.arrayBuffer());
  const canvas = document.createElement("canvas");
  const height = Math.round(POSTER_WIDTH / aspect);
  const stage = new ModelStage(canvas, false);
  try {
    stage.setModel(model);
    stage.resize(POSTER_WIDTH, height, 1);
    stage.applyView(null);
    const poster = await stage.snapshot(POSTER_WIDTH, height);
    return { poster, view: stage.getView(), layers: model.layers.map((l) => l.name).slice(0, 200) };
  } finally {
    stage.dispose();
  }
}
