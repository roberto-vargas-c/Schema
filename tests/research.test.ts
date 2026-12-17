// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_SOURCES, WEB_TOOLS, cleanSources, cleanUrl, isToolBlock, mergeSources, siteOf, sourceLines, sourcesIn, webResearchOn } from "../src/lib/board/research";
import { STEP_LABELS } from "../src/lib/board/chatTools";
import { AI_ROLES } from "../src/lib/board/aiRoles";

test("research is on unless the server turns it off", () => {
  assert.equal(webResearchOn({}), true);
  assert.equal(webResearchOn({ AI_WEB_RESEARCH: "on" }), true);
  for (const v of ["off", "OFF", " false ", "0", "no"]) assert.equal(webResearchOn({ AI_WEB_RESEARCH: v }), false, v);
});

test("the web tools are capped, and each has a line to show while it runs", () => {
  assert.deepEqual(WEB_TOOLS.map((t) => t.name), ["web_search", "web_fetch"]);
  for (const t of WEB_TOOLS) {
    assert.ok(t.max_uses > 0 && t.max_uses <= 10);
    assert.ok(t.name in STEP_LABELS);
  }
  assert.ok(AI_ROLES.some((r) => r.id === "researcher"));
});

test("only http and https addresses without credentials become links", () => {
  assert.equal(cleanUrl("https://www.dibt.de/de/aktuelles?x=1"), "https://www.dibt.de/de/aktuelles?x=1");
  assert.equal(cleanUrl("http://example.com"), "http://example.com/");
  for (const bad of ["javascript:alert(1)", "data:text/html,<b>", "file:///etc/passwd", "https://user:pw@example.com/", "not a url", "", null, 7, `https://x.com/${"a".repeat(2100)}`]) {
    assert.equal(cleanUrl(bad), null, String(bad).slice(0, 40));
  }
  assert.equal(siteOf("https://www.gov.uk/guidance/fire-safety"), "gov.uk");
});

test("a response's sources are the pages its text cites and the pages it read, not every search hit", () => {
  const content = [
    { type: "server_tool_use", id: "s1", name: "web_search", input: { query: "stair width" } },
    { type: "web_search_tool_result", tool_use_id: "s1", content: [
      { type: "web_search_result", url: "https://listed-only.example/a", title: "Listed, never cited", encrypted_content: "x", page_age: null },
      { type: "web_search_result", url: "https://www.gov.uk/part-k", title: "Approved Document K", encrypted_content: "x", page_age: null },
    ] },
    { type: "text", text: "Stairs need a minimum width", citations: [
      { type: "web_search_result_location", url: "https://www.gov.uk/part-k", title: "  Approved   Document K ", cited_text: "…", encrypted_index: "i" },
      { type: "char_location", document_index: 0, document_title: "A PDF", cited_text: "…", start_char_index: 0, end_char_index: 4 },
    ] },
    { type: "web_fetch_tool_result", tool_use_id: "f1", content: { type: "web_fetch_result", url: "https://maker.example/sheet.pdf", retrieved_at: null, content: { type: "document", title: null } } },
    { type: "web_fetch_tool_result", tool_use_id: "f2", content: { type: "web_fetch_tool_result_error", error_code: "url_not_accessible" } },
    { type: "web_search_tool_result", tool_use_id: "s2", content: { type: "web_search_tool_result_error", error_code: "max_uses_exceeded" } },
    { type: "text", text: " of …", citations: null },
    { type: "something_new", payload: 1 },
  ];
  assert.deepEqual(sourcesIn(content), [
    { url: "https://www.gov.uk/part-k", title: "Approved Document K" },
    { url: "https://maker.example/sheet.pdf", title: "maker.example" },
  ]);
});

test("a citation with an unsafe address is dropped", () => {
  assert.deepEqual(sourcesIn([{ type: "text", text: "x", citations: [{ type: "web_search_result_location", url: "javascript:alert(1)", title: "Click me" }] }]), []);
});

test("sources are listed once each, in the order used, and a real title replaces a host name", () => {
  const merged = mergeSources([
    { url: "https://a.example/", title: "a.example" },
    { url: "https://b.example/", title: "B" },
    { url: "https://a.example/", title: "The A page" },
    { url: "https://b.example/", title: "B again" },
  ]);
  assert.deepEqual(merged, [{ url: "https://a.example/", title: "The A page" }, { url: "https://b.example/", title: "B" }]);
  const many = Array.from({ length: 30 }, (_, i) => ({ url: `https://x.example/${i}`, title: `P${i}` }));
  assert.equal(mergeSources(many).length, MAX_SOURCES);
});

test("on the board, sources are lines with the title, the site and the address", () => {
  assert.equal(
    sourceLines([{ url: "https://www.gov.uk/part-k", title: "Approved Document K" }, { url: "https://maker.example/sheet.pdf", title: "maker.example" }]),
    "- Approved Document K (gov.uk): https://www.gov.uk/part-k\n- maker.example: https://maker.example/sheet.pdf",
  );
});

test("sources that come back from the browser's storage are checked again", () => {
  assert.deepEqual(cleanSources([{ url: "https://a.example/", title: "A" }, { url: "javascript:1", title: "bad" }, "x", null, { title: "no url" }, { url: "https://b.example/" }]),
    [{ url: "https://a.example/", title: "A" }, { url: "https://b.example/", title: "b.example" }]);
  assert.deepEqual(cleanSources("nope"), []);
  assert.deepEqual(cleanSources(undefined), []);
});

test("the answer is the text after the last tool block, whoever ran the tool", () => {
  for (const t of ["tool_use", "server_tool_use", "mcp_tool_use", "mcp_tool_result", "web_search_tool_result", "web_fetch_tool_result", "code_execution_tool_result", "bash_code_execution_tool_result"]) assert.ok(isToolBlock({ type: t }), t);
  for (const t of ["text", "thinking", "redacted_thinking", "fallback"]) assert.ok(!isToolBlock({ type: t }), t);
});
