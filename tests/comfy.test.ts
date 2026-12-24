// Run with: npx tsx --test tests/comfy.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeElement, type BoardElement, type ConnectorElement, type GenElement, type ImageElement } from "../src/lib/board/types";
import { flowLink, flowWires } from "../src/lib/board/gen";
import { ComfyFormatError, comfyGraph, comfyInputs, comfyPorts, comfyProgress, fillWorkflow, nodeWorkflow } from "../src/lib/board/comfy";

/** Image to image as ComfyUI exports it: two pictures, a prompt and a negative prompt with their default titles, one sampler. */
const WORKFLOW = {
  "3": { class_type: "KSampler", inputs: { seed: 5, steps: 20, cfg: 7, model: ["4", 0], positive: ["6", 0], negative: ["7", 0], latent_image: ["12", 0] }, _meta: { title: "KSampler" } },
  "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "sd_xl_base_1.0.safetensors" }, _meta: { title: "Load Checkpoint" } },
  "6": { class_type: "CLIPTextEncode", inputs: { text: "a timber house", clip: ["4", 1] }, _meta: { title: "CLIP Text Encode (Prompt)" } },
  "7": { class_type: "CLIPTextEncode", inputs: { text: "blurry", clip: ["4", 1] }, _meta: { title: "CLIP Text Encode (Prompt)" } },
  "10": { class_type: "LoadImage", inputs: { image: "sketch.png" }, _meta: { title: "Sketch" } },
  "11": { class_type: "LoadImage", inputs: { image: "mood.png" }, _meta: { title: "Load Image" } },
  "12": { class_type: "VAEEncode", inputs: { pixels: ["10", 0], vae: ["4", 2] } },
  "8": { class_type: "VAEDecode", inputs: { samples: ["3", 0], vae: ["4", 2] } },
  "9": { class_type: "SaveImage", inputs: { filename_prefix: "ComfyUI", images: ["8", 0] } },
};

const picture = (x: number, y: number, src: string) => Object.assign(makeElement("image", x, y, { width: 300, height: 200 }), { src }) as ImageElement;
const note = (text: string) => makeElement("sticky", 0, 0, { text });
const workflowNode = (extra: Partial<NonNullable<GenElement["workflow"]>> = {}) => {
  const { ports, seeds } = comfyPorts(comfyGraph(WORKFLOW));
  return makeElement("gen", 1000, 0, { workflow: { ...nodeWorkflow({ id: "w1", name: "Sketch to render", ports, seeded: seeds.length > 0 }), ...extra } } as Partial<BoardElement>) as GenElement;
};
const into = (from: BoardElement, to: GenElement, z: number, port?: string) => Object.assign(flowLink(from, to, undefined, z), port ? { meta: { port } } : {}) as ConnectorElement;

test("a workflow's pictures and prompts become ports, named after its nodes", () => {
  const { ports, seeds } = comfyPorts(comfyGraph(WORKFLOW));
  assert.deepEqual(ports.map((p) => [p.key, p.kind, p.label]), [
    ["10.image", "picture", "Sketch"], ["11.image", "picture", "Image"],
    ["6.text", "text", "Prompt"], ["7.text", "text", "Negative prompt"],
  ]);
  assert.equal(ports[2].value, "a timber house");
  assert.deepEqual(seeds, ["3.seed"]);
});

test("texts fed by another node, file names and other strings aren't ports; same names get numbers", () => {
  const { ports } = comfyPorts(comfyGraph({
    "1": { class_type: "PrimitiveStringMultiline", inputs: { value: "a house" }, _meta: { title: "Brief" } },
    "2": { class_type: "CLIPTextEncode", inputs: { text: ["1", 0], clip: ["4", 1] } },
    "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "x.safetensors" } },
    "5": { class_type: "LoadImage", inputs: { image: "a.png" } },
    "6": { class_type: "LoadImage", inputs: { image: "b.png" } },
    "7": { class_type: "CLIPTextEncodeSDXL", inputs: { text_g: "g", text_l: "l", clip: ["4", 1] }, _meta: { title: "Style" } },
  }));
  assert.deepEqual(ports.map((p) => [p.key, p.label]), [
    ["5.image", "Image 1"], ["6.image", "Image 2"], ["1.value", "Brief"], ["7.text_g", "Style (text_g)"], ["7.text_l", "Style (text_l)"],
  ]);
});

test("a prompt keeps its role through the nodes between it and the sampler", () => {
  const { ports } = comfyPorts(comfyGraph({
    "1": { class_type: "CLIPTextEncode", inputs: { text: "bad", clip: ["9", 0] } },
    "2": { class_type: "CLIPTextEncode", inputs: { text: "good", clip: ["9", 0] } },
    "3": { class_type: "FluxGuidance", inputs: { guidance: 3.5, conditioning: ["2", 0] } },
    "4": { class_type: "ControlNetApplyAdvanced", inputs: { positive: ["3", 0], negative: ["1", 0], strength: 1 } },
    "5": { class_type: "KSampler", inputs: { seed: 1, positive: ["4", 0], negative: ["4", 1] } },
  }));
  assert.deepEqual(ports.map((p) => [p.key, p.label]), [["2.text", "Prompt"], ["1.text", "Negative prompt"]]);
});

test("the file ComfyUI saves by default is turned away with how to export the right one", () => {
  assert.throws(() => comfyGraph({ last_node_id: 9, nodes: [], links: [] }), (e: Error) => e instanceof ComfyFormatError && /Export \(API\)/.test(e.message));
  assert.throws(() => comfyGraph([1, 2]), ComfyFormatError);
  assert.throws(() => comfyGraph({}), ComfyFormatError);
  assert.throws(() => comfyGraph({ "1": { inputs: {} } }), ComfyFormatError);
  // a file that wraps the graph in "prompt" is read too
  assert.deepEqual(Object.keys(comfyGraph({ prompt: WORKFLOW })), Object.keys(WORKFLOW));
});

test("filling a workflow changes only its ports and seeds, and leaves the original alone", () => {
  const graph = comfyGraph(WORKFLOW);
  const asset = { __type: "core/ASSET", info: { id: "a1" } };
  const out = fillWorkflow(graph, { pictures: { "10.image": asset, "4.ckpt_name": "other" }, texts: { "6.text": "a brick house", "3.steps": "99" }, seed: 41 });
  assert.deepEqual(out["10"].inputs.image, asset);
  assert.equal(out["11"].inputs.image, "mood.png");
  assert.equal(out["6"].inputs.text, "a brick house");
  assert.equal(out["7"].inputs.text, "blurry");
  assert.equal(out["3"].inputs.seed, 41);
  assert.equal(out["3"].inputs.steps, 20);
  assert.equal(out["4"].inputs.ckpt_name, "sd_xl_base_1.0.safetensors");
  assert.deepEqual(out["3"].inputs.positive, ["6", 0]);
  assert.equal(graph["6"].inputs.text, "a timber house");
  assert.equal(fillWorkflow(graph, {})["3"].inputs.seed, 5);
});

test("joined pictures and notes take the ports in order", () => {
  const g = workflowNode(), a = picture(0, 0, "/a"), b = picture(0, 300, "/b"), c = picture(0, 600, "/c"), n = note("brick"), m = note("no people"), k = note("at dusk");
  const els = [g, a, b, c, n, m, k, into(a, g, 1), into(b, g, 2), into(c, g, 3), into(n, g, 4), into(m, g, 5), into(k, g, 6)];
  const inp = comfyInputs(g, els);
  assert.deepEqual(inp.rows.map((r) => r.port?.key ?? null), ["10.image", "11.image", null, "6.text", "7.text", "6.text"]);
  assert.deepEqual([...inp.pictures].map(([key, el]) => [key, el.id]), [["10.image", a.id], ["11.image", b.id]]);
  assert.deepEqual(inp.texts, { "6.text": "brick. at dusk", "7.text": "no people" });
  assert.equal(inp.unused, 1);
});

test("a connector that names a port goes there, and the rest fill what is left", () => {
  const g = workflowNode({ texts: { "7.text": "no cars", "6.text": "written on the node" } });
  const a = picture(0, 0, "/a"), b = picture(0, 300, "/b"), n = note("brick");
  const els = [g, a, b, n, into(a, g, 1), into(b, g, 2, "10.image"), into(n, g, 3)];
  const inp = comfyInputs(g, els);
  assert.deepEqual(inp.rows.map((r) => [r.el.id, r.port?.key]), [[a.id, "11.image"], [b.id, "10.image"], [n.id, "6.text"]]);
  // a note wins over what was written on the node; a text with no note keeps the node's words
  assert.deepEqual(inp.texts, { "6.text": "brick", "7.text": "no cars" });
  // a port name the workflow doesn't have, or of the other kind, is ignored
  assert.equal(comfyInputs(g, [g, a, into(a, g, 1, "6.text")]).rows[0].port?.key, "10.image");
});

test("a text nobody filled in isn't sent, so the workflow keeps its own words", () => {
  const g = workflowNode();
  assert.deepEqual(comfyInputs(g, [g]).texts, {});
});

test("every picture wire into a workflow node reads as a picture, never as a reference", () => {
  const g = workflowNode(), a = picture(0, 0, "/a"), b = picture(0, 300, "/b"), ka = into(a, g, 1), kb = into(b, g, 2);
  const wires = flowWires([g, a, b, ka, kb]);
  assert.deepEqual([wires.get(ka.id)?.feed, wires.get(kb.id)?.feed], ["image", "image"]);
});

test("progress reads as waiting, running with a percentage, then fetching", () => {
  assert.deepEqual(comfyProgress(undefined), { text: "Starting…" });
  assert.deepEqual(comfyProgress({ status: "queued", queue: 3 }), { text: "Waiting in line", queue: 3 });
  assert.deepEqual(comfyProgress({ status: "running", progress: { value: 0.416 } }), { text: "Running", percent: 42 });
  assert.deepEqual(comfyProgress({ status: "succeeded" }), { text: "Fetching the pictures…" });
});
