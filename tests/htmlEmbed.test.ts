// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  THEME_HOOK, VIEW_HOOK, asPage, isClaudeArtifactLink, embedCsp, embedHeaders, embedKeyOf, htmlTitle, liveUrlFor, looksLikeHtmlPage, onEmbedHost, readStamp,
  runnable, safeFrameUrl, stampEmbed,
} from "../src/lib/board/htmlEmbed";

const stamp = { by: { id: "u1", name: "Ana Ruiz" }, at: "2026-12-10T10:00:00.000Z" };

test("the policy shuts the page in", () => {
  const csp = embedCsp(["https://schematrace.app/some/path"]);
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /connect-src 'none'/);
  assert.match(csp, /form-action 'none'/);
  assert.match(csp, /frame-ancestors https:\/\/schematrace\.app(;|$)/);
  assert.match(csp, /sandbox allow-scripts allow-forms allow-pointer-lock$/);
  assert.doesNotMatch(csp, /allow-same-origin|allow-top-navigation|allow-popups/);
  assert.match(embedCsp([undefined, "not a url"]), /frame-ancestors 'self'/);
  assert.equal(embedHeaders(["https://schematrace.app"])["x-content-type-options"], "nosniff");
});

test("only embed keys are served", () => {
  const key = "0123456789abcdef0123456789abcdef";
  assert.equal(embedKeyOf(`/embed-html/${key}`), key);
  assert.equal(embedKeyOf("/embed-html/preview"), "preview");
  for (const p of ["/embed-html/", `/embed-html/${key}/x`, "/embed-html/../api", `/api/assets/${key}`, `/embed-html/${key.toUpperCase()}`]) assert.equal(embedKeyOf(p), null, p);
});

test("embeds are answered only on the embed host, when there is one", () => {
  assert.equal(onEmbedHost("schema.x.workers.dev", "https://schema.x.workers.dev"), true);
  assert.equal(onEmbedHost("schematrace.app", "https://schema.x.workers.dev"), false);
  assert.equal(onEmbedHost("schematrace.app", undefined), true);
});

test("the stamp is written by the server and can't be brought along or closed early", () => {
  const forged = `<!--schema-embed {"by":{"id":"boss","name":"The Boss"},"at":"x"}-->\n<!doctype html><p>hi</p>`;
  const file = stampEmbed(forged, { ...stamp, by: { id: "u1", name: "Ana --> <script>alert(1)</script>" } });
  assert.equal(file.split("\n")[0].includes("-->") && file.split("\n")[0].indexOf("-->") === file.split("\n")[0].length - 3, true);
  const read = readStamp(file);
  assert.equal(read.stamp?.by.id, "u1");
  assert.equal(read.stamp?.by.name, "Ana --> <script>alert(1)</script>");
  assert.equal(read.html, "<!doctype html><p>hi</p>");
  assert.equal(readStamp("<!doctype html><p>no stamp</p>").stamp, null);
});

test("the stored page keeps its doctype first and gets the theme hook once", () => {
  const once = runnable("<!DOCTYPE html>\n<html><body>x</body></html>");
  assert.ok(once.startsWith("<!DOCTYPE html>\n" + THEME_HOOK));
  assert.equal(runnable(once), once);
  assert.ok(runnable("<p>bare</p>").startsWith("<!doctype html>\n" + THEME_HOOK));
  assert.match(asPage("<p>bare</p>"), /^<!doctype html>[\s\S]*<body>\n<p>bare<\/p>/);
  const src = "<!doctype html><title>T</title>";
  assert.equal(readStamp(stampEmbed(src, stamp)).html, src);
});

test("live pages: Claude artifacts and embed codes, https only", () => {
  const id = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";
  assert.deepEqual(liveUrlFor(`https://claude.ai/public/artifacts/${id}`), { url: `https://claude.site/public/artifacts/${id}/embed`, site: "Claude" });
  assert.equal(liveUrlFor(`<iframe src="https://claude.site/public/artifacts/${id}/embed" width="100%"></iframe>`)?.url, `https://claude.site/public/artifacts/${id}/embed`);
  assert.equal(liveUrlFor(`<iframe width="560" src='https://example.com/embed/a?x=1&amp;y=2'></iframe>`)?.url, "https://example.com/embed/a?x=1&y=2");
  assert.equal(liveUrlFor("https://example.com/page"), null);
  assert.equal(liveUrlFor(`<iframe src="javascript:alert(1)"></iframe>`), null);
  assert.equal(liveUrlFor(`<iframe src="http://example.com/x"></iframe>`), null);
  assert.equal(safeFrameUrl("javascript:alert(1)"), null);
  assert.equal(safeFrameUrl("data:text/html,<script>1</script>"), null);
  assert.equal(safeFrameUrl("https://user:pw@example.com/"), null);
  assert.equal(safeFrameUrl("https://example.com/a"), "https://example.com/a");
});

test("telling a page from a note, and naming it", () => {
  assert.equal(looksLikeHtmlPage("<!DOCTYPE html><html></html>"), true);
  assert.equal(looksLikeHtmlPage("<div id=a></div><script>1</script>"), true);
  assert.equal(looksLikeHtmlPage("Use <b>bold</b> sparingly"), false);
  assert.equal(looksLikeHtmlPage("https://example.com"), false);
  assert.equal(htmlTitle("<title> Sun &amp; shade </title>"), "Sun & shade");
  assert.equal(htmlTitle("<h1>Stairs <em>v2</em></h1>"), "Stairs v2");
  assert.equal(htmlTitle("<p>x</p>"), null);
});

test("a saved page can hand the board a picture of its canvas, and the code view shows neither hook", () => {
  const file = stampEmbed("<!doctype html><canvas></canvas>", stamp);
  assert.ok(file.endsWith(`<!doctype html>${THEME_HOOK}${VIEW_HOOK}<canvas></canvas>`));
  assert.match(VIEW_HOOK, /preserveDrawingBuffer:true/);
  // Only the board that frames the page is answered.
  assert.match(VIEW_HOOK, /e\.source!==parent/);
  assert.equal(readStamp(file).html, "<!doctype html><canvas></canvas>");
  // Saving what was read gives the same file: the hooks are not stacked.
  assert.equal(stampEmbed(readStamp(file).html, stamp), file);
  assert.equal(runnable(runnable("<p>x</p>")), runnable("<p>x</p>"));
  // A page saved before there was a view hook still reads clean.
  assert.equal(readStamp(file.replace(VIEW_HOOK, "")).html, "<!doctype html><canvas></canvas>");
});

test("an artifact page on claude.ai is known as one that can't be framed, and stays a card", () => {
  for (const url of ["https://claude.ai/artifact/GcWJprvTSDRNEsG4FxX1t2", "https://claude.ai/code/artifact/5fbea6f3-1c2d-4e5f-8a9b-0c1d2e3f4a5b", "https://www.claude.ai/artifact/GcWJprvTSDRNEsG4FxX1t2/"]) {
    assert.equal(isClaudeArtifactLink(url), true, url);
    assert.equal(liveUrlFor(url), null, url);
  }
  // A published chat artifact has an embed address and still goes on the board live.
  assert.equal(isClaudeArtifactLink("https://claude.ai/public/artifacts/0a1b2c3d-4e5f-6789-abcd-ef0123456789"), false);
  for (const url of ["https://claude.ai/artifacts", "https://claude.ai/chat/abc", "http://claude.ai/artifact/GcWJprvTSDRNEsG4FxX1t2", "https://evil.example/artifact/GcWJprvTSDRNEsG4FxX1t2", "not a link", undefined]) {
    assert.equal(isClaudeArtifactLink(url), false, String(url));
  }
});
