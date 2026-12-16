// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cellsFromValues, cleanGoogleTitle, cleanRange, googleAccessProbeUrl, googleFileFromMime, googleFileFromUrl, googleOpenUrl, googlePictureLike, googlePreviewUrl, isCellRange, quoteSheet,
} from "../src/lib/board/googleFiles";

const ID = "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms";

test("Docs, Sheets, Slides, Forms and Drawings links are recognised", () => {
  assert.deepEqual(googleFileFromUrl(`https://docs.google.com/document/d/${ID}/edit?tab=t.0`), { kind: "document", id: ID });
  assert.deepEqual(googleFileFromUrl(`https://docs.google.com/document/u/1/d/${ID}/edit`), { kind: "document", id: ID });
  assert.deepEqual(googleFileFromUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit?gid=42#gid=42`), { kind: "spreadsheet", id: ID, gid: "42" });
  assert.deepEqual(googleFileFromUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=7`), { kind: "spreadsheet", id: ID, gid: "7" });
  assert.deepEqual(googleFileFromUrl(`https://docs.google.com/presentation/d/${ID}/edit#slide=id.g1_0`), { kind: "presentation", id: ID, slide: "id.g1_0" });
  assert.deepEqual(googleFileFromUrl(`https://docs.google.com/forms/d/${ID}/edit`), { kind: "form", id: ID });
  assert.deepEqual(googleFileFromUrl(`https://docs.google.com/drawings/d/${ID}/edit`), { kind: "drawing", id: ID });
});

test("Drive files and folders are recognised, with their resource key", () => {
  assert.deepEqual(googleFileFromUrl(`https://drive.google.com/file/d/${ID}/view?usp=sharing`), { kind: "file", id: ID });
  assert.deepEqual(googleFileFromUrl(`https://drive.google.com/open?id=${ID}`), { kind: "file", id: ID });
  assert.deepEqual(googleFileFromUrl(`https://drive.google.com/drive/u/0/folders/${ID}`), { kind: "folder", id: ID });
  assert.deepEqual(googleFileFromUrl(`https://drive.google.com/file/d/${ID}/view?resourcekey=0-abcDEF_12`), { kind: "file", id: ID, resourceKey: "0-abcDEF_12" });
});

test("files published to the web need no access check", () => {
  const pub = googleFileFromUrl(`https://docs.google.com/document/d/e/2PACX-${ID}/pub`)!;
  assert.equal(pub.published, true);
  assert.equal(googleAccessProbeUrl(pub), null);
  assert.equal(googlePreviewUrl(pub), `https://docs.google.com/document/d/e/2PACX-${ID}/pub?embedded=true`);
});

test("other links are left alone", () => {
  for (const url of [
    "https://example.com/document/d/abc", `http://docs.google.com/document/d/${ID}/edit`, "https://docs.google.com/document/d/short/edit",
    `https://docs.google.com.evil.example/document/d/${ID}/edit`, "https://forms.gle/abcdefghijk", "https://maps.app.goo.gl/abcdefghijk",
    "https://www.google.com/search?q=maps", "https://drive.google.com/drive/my-drive", "not a link", `javascript:alert("${ID}")`,
  ]) assert.equal(googleFileFromUrl(url), null, url);
});

test("each kind opens in Google and shows in a frame served by Google", () => {
  const doc = googleFileFromUrl(`https://docs.google.com/document/d/${ID}/edit`)!;
  assert.equal(googleOpenUrl(doc), `https://docs.google.com/document/d/${ID}/edit`);
  assert.equal(googlePreviewUrl(doc), `https://docs.google.com/document/d/${ID}/preview`);
  assert.equal(googleAccessProbeUrl(doc), `https://drive.google.com/thumbnail?id=${ID}&sz=w64`);
  const sheet = googleFileFromUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=7`)!;
  assert.equal(googlePreviewUrl(sheet), `https://docs.google.com/spreadsheets/d/${ID}/preview#gid=7`);
  assert.equal(googleOpenUrl(sheet), `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=7`);
  const form = googleFileFromUrl(`https://docs.google.com/forms/d/${ID}/edit`)!;
  assert.equal(googlePreviewUrl(form), `https://docs.google.com/forms/d/${ID}/viewform?embedded=true`);
  assert.equal(googleAccessProbeUrl(form), null);
  const folder = googleFileFromUrl(`https://drive.google.com/drive/folders/${ID}`)!;
  assert.equal(googlePreviewUrl(folder), null);
  // Every frame and check is on a Google host: nothing is fetched through Schema.
  for (const r of [doc, sheet, form, googleFileFromMime(ID, "application/pdf")!]) {
    assert.match(googlePreviewUrl(r)!, /^https:\/\/(docs|drive)\.google\.com\//);
  }
});

test("maps: My Maps, embed links, places and spots on the map", () => {
  assert.deepEqual(googleFileFromUrl(`https://www.google.com/maps/d/u/0/edit?mid=${ID}&usp=sharing`), { kind: "map", id: ID, src: `https://www.google.com/maps/d/embed?mid=${ID}` });
  const place = googleFileFromUrl("https://www.google.com/maps/place/Sagrada+Fam%C3%ADlia/@41.4036299,2.1717657,17z/data=!3m1")!;
  assert.equal(place.src, "https://www.google.com/maps?q=Sagrada%20Fam%C3%ADlia&z=17&output=embed");
  const spot = googleFileFromUrl("https://www.google.com/maps/@48.8584,2.2945,15.5z")!;
  assert.equal(spot.src, "https://www.google.com/maps?q=48.8584%2C2.2945&z=16&output=embed");
  assert.equal(googlePreviewUrl(place), place.src);
  // The link the person pasted is what opens.
  assert.equal(googleOpenUrl(place, "https://www.google.com/maps/place/X"), "https://www.google.com/maps/place/X");
  // A frame address that isn't Google Maps is never used.
  assert.equal(googlePreviewUrl({ kind: "map", id: "", src: "https://evil.example/maps" }), null);
});

test("files picked in Google Drive get their kind from their media type", () => {
  assert.deepEqual(googleFileFromMime(ID, "application/vnd.google-apps.spreadsheet"), { kind: "spreadsheet", id: ID });
  assert.deepEqual(googleFileFromMime(ID, "application/pdf"), { kind: "file", id: ID });
  assert.deepEqual(googleFileFromMime(ID, "application/vnd.google-apps.folder"), { kind: "folder", id: ID });
  assert.equal(googleFileFromMime("../x", "application/pdf"), null);
});

test("Google's page titles are tidied, and its sign-in pages give none", () => {
  assert.equal(cleanGoogleTitle("Q3 budget - Google Sheets"), "Q3 budget");
  assert.equal(cleanGoogleTitle("Brief – Google Docs"), "Brief");
  assert.equal(cleanGoogleTitle("Google Docs: Sign-in"), "");
  assert.equal(cleanGoogleTitle("Sign in - Google Accounts"), "");
  assert.equal(cleanGoogleTitle(null), "");
});

test("ranges as people type them", () => {
  assert.equal(cleanRange(" A1:D20 "), "A1:D20");
  assert.equal(cleanRange("Costs!A1:D20"), "Costs!A1:D20");
  assert.equal(cleanRange("'Q3 costs'!B2:F"), "'Q3 costs'!B2:F");
  assert.equal(cleanRange(""), "");
  assert.equal(cleanRange("Costs"), "Costs");
  assert.equal(cleanRange("Costs!not cells"), null);
  assert.equal(cleanRange("!A1"), null);
  assert.equal(isCellRange("A1:D20"), true);
  assert.equal(isCellRange("B:F"), true);
  assert.equal(isCellRange("Costs"), false);
  assert.equal(quoteSheet("Costs"), "Costs");
  assert.equal(quoteSheet("Q3 costs"), "'Q3 costs'");
  assert.equal(quoteSheet("Anna's"), "'Anna''s'");
});

test("a range's values become a table's cells", () => {
  const { cells, cut } = cellsFromValues([["Room", "Area"], ["Foyer", 220], ["Café"], [], ["", ""]]);
  assert.deepEqual(cells, [["Room", "Area"], ["Foyer", "220"], ["Café", ""]]);
  assert.equal(cut, false);
  const big = cellsFromValues(Array.from({ length: 80 }, (_, r) => Array.from({ length: 30 }, (_, c) => `${r}:${c}`)));
  assert.equal(big.cells.length, 60);
  assert.equal(big.cells[0].length, 20);
  assert.equal(big.cut, true);
  assert.deepEqual(cellsFromValues(undefined), { cells: [], cut: false });
  assert.deepEqual(cellsFromValues("nope").cells, []);
});

test("Drive pictures are told apart from other Drive files", () => {
  const file = { kind: "file" as const, id: ID };
  assert.equal(googlePictureLike(file, "image/jpeg"), true);
  assert.equal(googlePictureLike(file, "application/pdf", "scan.jpg"), false);
  assert.equal(googlePictureLike(file, undefined, "PXL_20260412_124324000.jpg"), true);
  assert.equal(googlePictureLike(file, undefined, "Voucher.pdf"), false);
  assert.equal(googlePictureLike(file, "image/heic"), false);
  assert.equal(googlePictureLike({ kind: "drawing", id: ID }, undefined, "plan.png"), false);
});
