// Claude artifacts as code. An artifact Claude writes is either a whole HTML page, which runs on the board as it is, or
// a React component (.jsx / .tsx), often a 3D scene made with three.js. A component is no page, so it gets one around
// it here: React, the packages it imports and a compiler come from the script CDNs embeds may load from (htmlEmbed.ts),
// and the component is put in the page's #root. The result is an ordinary HTML embed: same sandbox, same rules.

const REACT = "18.3.1";
const THREE = "0.170.0";

/** Whether pasted text is a React component (an artifact's code) rather than a page or a note. */
export function looksLikeReactArtifact(text: string): boolean {
  const t = text.trim();
  if (!t || /^<!doctype html/i.test(t) || /^<html[\s>]/i.test(t)) return false;
  if (!/(^|\n)\s*export\s+default\b/.test(t)) return false;
  // JSX somewhere: a tag that opens after "(" or "return", or one that closes.
  return /(?:\(|return|=>)\s*<[A-Za-z][\w.]*[\s/>]/.test(t) || /<\/[A-Za-z][\w.]*>|<>/.test(t);
}

/** The packages a module imports by name ("three", "lucide-react", "three/examples/jsm/…"), in the order they appear. */
export function importedPackages(code: string): string[] {
  const out = new Set<string>();
  const re = /\b(?:from|import)\s*\(?\s*(["'])([^"'\n]+)\1/g;
  for (let m = re.exec(code); m; m = re.exec(code)) {
    const spec = m[2];
    if (/^[@a-z0-9][\w@./-]*$/i.test(spec) && !spec.includes("..") && !/^https?:/i.test(spec)) out.add(spec);
  }
  return [...out];
}

/** Where the browser gets each package: one copy of React and of three for everything on the page. */
export function importMapFor(specs: string[]): Record<string, string> {
  const map: Record<string, string> = {
    "react": `https://esm.sh/react@${REACT}`,
    "react/": `https://esm.sh/react@${REACT}/`,
    "react-dom": `https://esm.sh/react-dom@${REACT}`,
    "react-dom/": `https://esm.sh/react-dom@${REACT}/`,
    "three": `https://esm.sh/three@${THREE}`,
    "three/": `https://esm.sh/three@${THREE}/`,
  };
  for (const spec of specs) {
    if (/^(react|react-dom|three)(\/|$)/.test(spec)) continue;
    map[spec] = `https://esm.sh/${spec}?external=react,react-dom,three`;
  }
  return map;
}

const GENERIC = /^(App|Component|Artifact|Main|Index|Page|Root|Default|Scene|Example)$/;

/** "SunPathViewer" → "Sun Path Viewer". Null for a name that says nothing ("App"). */
function titleFrom(name: string | null): string | null {
  if (!name || GENERIC.test(name)) return null;
  return name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").trim().slice(0, 80) || null;
}

const MOUNT = "__SchemaArtifact";

/** Finds what the module exports by default, giving it a name when it has none. */
function withNamedDefault(code: string): { code: string; name: string } {
  const named = code.match(/(^|\n)\s*export\s+default\s+(?:async\s+)?(?:function\s*\*?|class)\s+([A-Za-z_$][\w$]*)/);
  if (named) return { code, name: named[2] };
  const ref = code.match(/(^|\n)\s*export\s+default\s+([A-Za-z_$][\w$]*)\s*;?\s*(?=\n|$)/);
  if (ref) return { code, name: ref[2] };
  // An arrow function, memo(…), an unnamed function: it becomes a constant the page can put on screen.
  return { code: code.replace(/(^|\n)(\s*)export\s+default\s+/, `$1$2const ${MOUNT} = `), name: MOUNT };
}

/**
 * The page around a React component. `title` is used when the component's own name says nothing. The component's code
 * is kept as it was written, inside the page, so it can still be read and changed in the embed dialog.
 */
export function reactArtifactPage(source: string, title?: string): string {
  const { code, name } = withNamedDefault(source.replace(/^﻿/, "").trim());
  const imports = JSON.stringify({ imports: importMapFor([...importedPackages(code), "react/jsx-runtime", "react-dom/client"]) }, null, 1).replace(/</g, "\\u003c");
  const heading = (titleFrom(name === MOUNT ? null : name) ?? title ?? "Claude artifact").replace(/[<>&]/g, " ");
  const tailwind = /\bclassName\s*=/.test(code) ? `<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>\n` : "";
  // Nothing in the code may end the script it sits in.
  const body = code.replace(/<\/(script)/gi, "<\\/$1");
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading}</title>
<style>html,body,#root{height:100%;margin:0}body{font-family:system-ui,sans-serif}#artifact-error{margin:0;padding:12px;font:12px/1.5 ui-monospace,monospace;white-space:pre-wrap;color:#b91c1c}</style>
<script type="importmap">
${imports}
</script>
<script>addEventListener("error",function(e){var r=document.getElementById("root");if(r&&!r.firstChild){var p=document.createElement("pre");p.id="artifact-error";p.textContent=String(e.message||e.error||"This artifact could not start.");r.appendChild(p)}});</script>
${tailwind}<script src="https://cdn.jsdelivr.net/npm/@babel/standalone@7/babel.min.js"></script>
<script>Babel.registerPreset("artifact",{presets:[[Babel.availablePresets.react,{runtime:"automatic"}],[Babel.availablePresets.typescript,{allExtensions:true,isTSX:true}]]});</script>
</head>
<body>
<div id="root"></div>
<script type="text/babel" data-type="module" data-presets="artifact">
${body}

import { createRoot as __schemaRoot } from "react-dom/client";
__schemaRoot(document.getElementById("root")).render(<${name} />);
</script>
</body>
</html>`;
}
