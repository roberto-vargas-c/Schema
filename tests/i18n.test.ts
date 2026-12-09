// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { MESSAGES } from "../src/lib/i18n/messages";
import { pickLocale, resolveLocale } from "../src/lib/i18n/config";
import { translate, translatePlural } from "../src/lib/i18n/core";
import { localizeElements } from "../src/lib/i18n/content";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? sources(p) : /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

/** Every English message passed as a literal to tr, trj, trn or a server t(), with where it is. */
function literalMessages() {
  const found: { text: string; at: string }[] = [];
  for (const file of sources(path.join(__dirname, "../src"))) {
    const code = fs.readFileSync(file, "utf8");
    if (!/\b(tr|trj|trn|t)\(/.test(code)) continue;
    const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        const name = ts.isIdentifier(callee) ? callee.text
          : ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === "t" && callee.name.text === "n" ? "t.n" : "";
        const args = name === "trn" || name === "t.n" ? node.arguments.slice(1, 3) : ["tr", "trj", "t"].includes(name) ? node.arguments.slice(0, 1) : [];
        for (const a of args) if (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) {
          found.push({ text: a.text, at: `${path.relative(process.cwd(), file)}:${sf.getLineAndCharacterOfPosition(a.getStart()).line + 1}` });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return found;
}

test("every message in the code has German and Spanish wording", () => {
  const missing = literalMessages().filter((m) => !(m.text in MESSAGES)).map((m) => `${m.at}  ${JSON.stringify(m.text)}`);
  assert.deepEqual(missing, []);
});

test("translations keep the same placeholders as the English", () => {
  const wrong = Object.entries(MESSAGES).flatMap(([en, [de, es]]) => {
    const want = placeholders(en).join();
    return [de, es].filter((x) => placeholders(x).join() !== want).map((x) => `${JSON.stringify(en)} → ${JSON.stringify(x)}`);
  });
  assert.deepEqual(wrong, []);
});

test("no translation is empty", () => {
  const empty = Object.entries(MESSAGES).filter(([, [de, es]]) => !de.trim() || !es.trim()).map(([en]) => en);
  assert.deepEqual(empty, []);
});

test("the browser language picks the default", () => {
  assert.equal(pickLocale("de-DE,de;q=0.9,en;q=0.8"), "de");
  assert.equal(pickLocale("es-MX,es;q=0.9"), "es");
  assert.equal(pickLocale("fr-FR,en-GB;q=0.8,de;q=0.5"), "en");
  assert.equal(pickLocale("fr-FR,it;q=0.8"), "en");
  assert.equal(pickLocale(null), "en");
  assert.equal(resolveLocale("es", "de-DE"), "es");
  assert.equal(resolveLocale("xx", "de-DE"), "de");
});

test("messages are filled in and fall back to English", () => {
  assert.equal(translate("de", "Connect {name}", { name: "Miro" }), "Miro verbinden");
  assert.equal(translate("es", "Connect {name}", { name: "Miro" }), "Conectar Miro");
  assert.equal(translate("de", "A message nobody wrote {x}", { x: 1 }), "A message nobody wrote 1");
  assert.equal(translatePlural("de", 1, "{n} file", "{n} files"), "1 Datei");
  assert.equal(translatePlural("es", 3, "{n} file", "{n} files"), "3 archivos");
});

test("template text is translated whole or line by line", () => {
  const els = [{ id: "a", type: "text", text: "Reading room\n180 m²" }, { id: "b", type: "text", text: "Kanban" }, { id: "c", type: "text", text: "Not a message" }];
  const out = localizeElements(els as never, (en) => translate("de", en)) as unknown as { text: string }[];
  assert.deepEqual(out.map((e) => e.text), ["Lesesaal\n180 m²", "Kanban", "Not a message"]);
});
