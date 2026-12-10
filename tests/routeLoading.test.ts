import test from "node:test";
import assert from "node:assert/strict";
import { opensAnotherPage } from "../src/lib/routeLoading";

const at = "https://schema.test/w/abc?folder=1#top";

test("going to another page shows the loading screen", () => {
  assert.equal(opensAnotherPage(at, "/board/xyz"), true);
  assert.equal(opensAnotherPage(at, "/w/other"), true);
  assert.equal(opensAnotherPage(at, "/w/abc/members"), true);
  assert.equal(opensAnotherPage(at, "https://schema.test/board/xyz?share=t"), true);
  assert.equal(opensAnotherPage(at, "members"), true); // relative to the page
});

test("a change of only the query or the anchor does not", () => {
  assert.equal(opensAnotherPage(at, "/w/abc"), false);
  assert.equal(opensAnotherPage(at, "/w/abc?folder=2"), false);
  assert.equal(opensAnotherPage(at, "/w/abc/#files"), false);
  assert.equal(opensAnotherPage(at, "?q=plans"), false);
});

test("leaving the app, or an address that cannot be read, does not", () => {
  assert.equal(opensAnotherPage(at, "https://example.com/w/other"), false);
  assert.equal(opensAnotherPage(at, "http://[bad"), false);
});
