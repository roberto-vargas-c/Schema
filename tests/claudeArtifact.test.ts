// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { importMapFor, importedPackages, looksLikeReactArtifact, reactArtifactPage } from "../src/lib/board/claudeArtifact";
import { embedCsp, htmlTitle, looksLikeHtmlPage } from "../src/lib/board/htmlEmbed";

const scene = `import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Sun } from "lucide-react";

export default function MassingStudy() {
  const ref = useRef(null);
  useEffect(() => { new THREE.Scene(); }, []);
  return <div ref={ref} className="h-full"><Sun /></div>;
}`;

test("a component is told from a page, a note and plain script", () => {
  assert.equal(looksLikeReactArtifact(scene), true);
  assert.equal(looksLikeReactArtifact("const App = () => <div>hi</div>;\nexport default App;"), true);
  assert.equal(looksLikeReactArtifact("<!doctype html><html><body><script>export default 1</script></body></html>"), false);
  assert.equal(looksLikeReactArtifact("Meeting notes\n- export default settings to the client\n- call Ana"), false);
  assert.equal(looksLikeReactArtifact("export default function add(a, b) { return a + b; }"), false);
  assert.equal(looksLikeReactArtifact(""), false);
});

test("packages come from the script CDN embeds may use, with one React and one three", () => {
  assert.deepEqual(importedPackages(scene), ["react", "three", "three/examples/jsm/controls/OrbitControls.js", "lucide-react"]);
  const map = importMapFor(importedPackages(scene));
  assert.match(map["three"], /^https:\/\/esm\.sh\/three@[\d.]+$/);
  assert.equal(map["three/"], `${map["three"]}/`);
  assert.equal(map["lucide-react"], "https://esm.sh/lucide-react?external=react,react-dom,three");
  assert.equal("three/examples/jsm/controls/OrbitControls.js" in map, false);
  const csp = embedCsp(["https://schematrace.app"]);
  for (const url of Object.values(map)) assert.ok(csp.includes(new URL(url).origin), url);
  // Nothing but package names gets in: no addresses, no paths out.
  assert.deepEqual(importedPackages(`import a from "https://evil.example/x.js"; import b from "./local"; import c from "../up"; import d from "a/../b"; import e from "ok-pkg";`), ["ok-pkg"]);
});

test("the page keeps the code, mounts the default export and is an ordinary HTML page", () => {
  const page = reactArtifactPage(scene);
  assert.equal(looksLikeHtmlPage(page), true);
  assert.equal(looksLikeReactArtifact(page), false);
  assert.equal(htmlTitle(page), "Massing Study");
  assert.ok(page.includes(scene));
  assert.match(page, /render\(<MassingStudy \/>\);/);
  assert.match(page, /"react\/jsx-runtime": "https:\/\/esm\.sh\/react@[\d.]+\/jsx-runtime"|"react\/": "https:\/\/esm\.sh\/react@[\d.]+\/"/);
  assert.match(page, /tailwindcss\/browser/);
  assert.doesNotMatch(reactArtifactPage("export default function A() { return <p>x</p>; }"), /tailwindcss/);
  // The import map comes before the first module.
  assert.ok(page.indexOf('type="importmap"') < page.indexOf('data-type="module"'));
});

test("every way of exporting the component is put on screen", () => {
  assert.match(reactArtifactPage("const Tower = () => <mesh />;\nexport default Tower;"), /render\(<Tower \/>\);/);
  assert.match(reactArtifactPage("export default class Room extends React.Component { render() { return <div />; } }"), /render\(<Room \/>\);/);
  const arrow = reactArtifactPage("export default () => <div>hi</div>;");
  assert.match(arrow, /const __SchemaArtifact = \(\) => <div>hi<\/div>;/);
  assert.match(arrow, /render\(<__SchemaArtifact \/>\);/);
  assert.equal(htmlTitle(arrow), "Claude artifact");
  assert.equal(htmlTitle(reactArtifactPage("export default function App() { return <p>x</p>; }", "Sun study")), "Sun study");
});

test("code can't close the script it sits in", () => {
  const page = reactArtifactPage('export default function A() { return <p>{"</script><script>alert(1)</script>"}</p>; }');
  const code = page.slice(page.indexOf('data-presets="artifact">'));
  assert.equal(code.match(/<\/script/gi)?.length, 1);
  assert.ok(code.includes('"<\\/script><script>alert(1)<\\/script>"'));
});
