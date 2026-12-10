import { test } from "node:test";
import assert from "node:assert/strict";
import { edgeCached, edgeCacheKey, type Edge } from "../src/lib/edgeCache";

const get = (url: string, init?: RequestInit) => new Request(`https://schematrace.app${url}`, init);

/** A stand-in for Cloudflare's cache: keeps what it is given under the request's address. */
function fakeEdge() {
  const kept = new Map<string, { body: string; headers: Headers }>();
  const waiting: Promise<unknown>[] = [];
  const edge: Edge = {
    cache: {
      async match(key) { const k = kept.get(key.url); return k ? new Response(k.body, { headers: k.headers }) : undefined; },
      async put(key, res) { kept.set(key.url, { body: await res.text(), headers: new Headers(res.headers) }); },
    },
    waitUntil(p) { waiting.push(p); },
  };
  return { edge, kept, settle: () => Promise.all(waiting) };
}

const picture = (cc = "private, max-age=31536000, immutable") => async () => new Response("bytes", { headers: { "content-type": "image/png", "cache-control": cc } });

test("the key leaves out who is asking, and keeps a profile picture's version", () => {
  assert.equal(edgeCacheKey(get("/api/assets/abc?share=tok&board=b1")), "https://schematrace.app/api/assets/abc");
  assert.equal(edgeCacheKey(get("/api/avatars/u1?v=3")), "https://schematrace.app/api/avatars/u1?v=3");
});

test("downloads, named files and anything but GET never use the cache", () => {
  assert.equal(edgeCacheKey(get("/api/assets/abc?download=1")), null);
  assert.equal(edgeCacheKey(get("/api/assets/abc?name=plan.png")), null);
  assert.equal(edgeCacheKey(get("/api/assets/abc", { method: "HEAD" })), null);
});

test("a picture is read from its source once, then answered from the edge with the same headers", async () => {
  const { edge, kept, settle } = fakeEdge();
  let reads = 0;
  const make = async () => { reads++; return picture()(); };
  const first = await edgeCached(get("/api/assets/abc"), make, edge);
  assert.equal(await first.text(), "bytes");
  assert.equal(first.headers.get("cache-control"), "private, max-age=31536000, immutable");
  await settle();
  assert.match(kept.get("https://schematrace.app/api/assets/abc")!.headers.get("cache-control")!, /^public, max-age=2592000/);

  const second = await edgeCached(get("/api/assets/abc?share=someone-else"), make, edge);
  assert.equal(await second.text(), "bytes");
  assert.equal(second.headers.get("cache-control"), "private, max-age=31536000, immutable");
  assert.equal(second.headers.get("x-browser-cache-control"), null);
  assert.equal(reads, 1);
});

test("answers that can change, failed and partial ones are not kept", async () => {
  const { edge, kept, settle } = fakeEdge();
  await edgeCached(get("/api/assets/a"), picture("private, no-store"), edge);
  await edgeCached(get("/api/assets/b"), async () => new Response("No preview", { status: 404, headers: { "cache-control": "no-store" } }), edge);
  await edgeCached(get("/api/assets/c"), async () => new Response("part", { status: 206, headers: { "cache-control": "private, max-age=31536000, immutable" } }), edge);
  await settle();
  assert.equal(kept.size, 0);
});

test("a download goes to the source even when the picture is at the edge", async () => {
  const { edge, settle } = fakeEdge();
  await edgeCached(get("/api/assets/abc"), picture(), edge);
  await settle();
  const res = await edgeCached(get("/api/assets/abc?download=1"), async () => new Response("Only editors", { status: 403 }), edge);
  assert.equal(res.status, 403);
});

test("without an edge cache (Node hosts, workers.dev) the source answers", async () => {
  const res = await edgeCached(get("/api/assets/abc"), picture(), null);
  assert.equal(await res.text(), "bytes");
});
