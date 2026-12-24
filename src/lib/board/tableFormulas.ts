// Simple equations in table cells. A cell whose text starts with "=" is worked out from numbers and other cells, the way a
// spreadsheet does it: =B2*C2, =SUM(B2:B5), =(B2+B3)/2. Columns are lettered from A and rows numbered from 1 (the header
// row, when there is one, is row 1). The cell keeps the equation as its text; what it shows is worked out when drawn.

/** Whether a cell's text is meant as an equation. */
export function isFormula(text: string | undefined): boolean {
  return !!text && /^\s*=\s*\S/.test(text);
}

/** What a cell shows when its equation can't be worked out. */
export const FORMULA_ERRORS = { ref: "#REF!", div: "#DIV/0!", cycle: "#CYCLE!", value: "#VALUE!" } as const;

// ── Names of cells ─────────────────────────────────────────────────────────

/** The letters of a column: A for the first, Z for the 26th, AA for the next. */
export function columnName(c: number): string {
  let s = "";
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
/** The name of a cell: B3 for the second column of the third row. */
export function cellName(r: number, c: number): string {
  return `${columnName(c)}${r + 1}`;
}
function columnIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// ── Numbers written in cells ───────────────────────────────────────────────

/** A number read from a cell, and whether it was written with a decimal comma (12,5). */
export type CellNumber = { value: number; comma: boolean };

const NUMBER_CELL = /^([-+−]?)\s*(?:[$€£¥]|[A-Z]{3}\s)?\s*([-+−]?)\s*(\d[\d.,\s'’]*|[.,]\d+)\s*(%|[^\d\s.,\-−+/:][^\s\-−+/:]{0,5})?$/;

/**
 * The number a cell holds, or null when it holds something else. A currency sign in front and a short unit behind are
 * left aside (€ 1.200, 45 m², 12 kg) and a percentage is a hundredth (21% is 0.21). Both ways of writing decimals are
 * read: with both a point and a comma the last one is the decimal mark; alone, a comma followed by exactly three digits
 * separates thousands (1,200) and any other comma is a decimal one (12,5).
 */
export function parseCellNumber(text: string): CellNumber | null {
  const m = NUMBER_CELL.exec(text.trim());
  if (!m) return null;
  let digits = m[3].replace(/[\s'’]/g, ""), comma = false;
  const points = (digits.match(/\./g) ?? []).length, commas = (digits.match(/,/g) ?? []).length;
  if (points && commas) {
    comma = digits.lastIndexOf(",") > digits.lastIndexOf(".");
    digits = comma ? digits.replace(/\./g, "").replace(",", ".") : digits.replace(/,/g, "");
  } else if (commas) {
    if (/^\d{1,3}(,\d{3})+$/.test(digits)) digits = digits.replace(/,/g, "");
    else if (commas === 1) { digits = digits.replace(",", "."); comma = true; }
    else return null;
  } else if (points > 1) {
    if (!/^\d{1,3}(\.\d{3})+$/.test(digits)) return null;
    digits = digits.replace(/\./g, "");
  }
  const n = Number(digits);
  if (!Number.isFinite(n)) return null;
  const minus = (sign: string) => sign === "-" || sign === "−";
  const negative = minus(m[1]) !== minus(m[2]) ? -1 : 1;
  return { value: negative * (m[4] === "%" ? n / 100 : n), comma };
}

/**
 * A result as a cell shows it: up to two decimals (or as many as ROUND asked for), without zeros at the end, and enough
 * digits for a very small number not to read as 0. `comma` writes the decimal mark as a comma.
 */
export function formatNumber(n: number, comma = false, decimals?: number): string {
  if (!Number.isFinite(n)) return FORMULA_ERRORS.value;
  let s: string;
  if (decimals !== undefined) s = n.toFixed(Math.min(10, Math.max(0, decimals)));
  else if (n !== 0 && Math.abs(n) < 0.01) s = String(Number(n.toPrecision(2)));
  else s = String(Number(n.toFixed(2)));
  if (/e/i.test(s)) s = n.toFixed(10).replace(/\.?0+$/, "");
  if (Number(s) === 0) s = s.replace(/^-/, "");
  return comma ? s.replace(".", ",") : s;
}

// ── Reading an equation ────────────────────────────────────────────────────

type Token =
  | { t: "num"; v: number }
  | { t: "ref"; r: number; c: number }
  | { t: "name"; v: string }
  | { t: "op"; v: string };

type Node =
  | { k: "num"; v: number }
  | { k: "ref"; r: number; c: number }
  | { k: "range"; r0: number; c0: number; r1: number; c1: number }
  | { k: "neg"; a: Node }
  | { k: "pct"; a: Node }
  | { k: "bin"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  | { k: "call"; fn: Fn; args: Node[] };

type Fn = "sum" | "average" | "min" | "max" | "count" | "round" | "abs";
/** Function names as typed (any case), in English, German and Spanish. */
const FUNCTIONS: Record<string, Fn> = {
  SUM: "sum", SUMME: "sum", SUMA: "sum",
  AVERAGE: "average", AVG: "average", MEAN: "average", MITTELWERT: "average", PROMEDIO: "average",
  MIN: "min", MAX: "max",
  COUNT: "count", ANZAHL: "count", CONTAR: "count",
  ROUND: "round", RUNDEN: "round", REDONDEAR: "round",
  ABS: "abs",
};

const TOKEN = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|(\$?[A-Za-z]{1,2}\$?\d{1,4})(?![A-Za-z0-9_(])|([A-Za-z]+)|([-+*/^():;,%−–×·÷]))/y;

function tokens(src: string): Token[] | null {
  const out: Token[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < src.length) {
    if (/^\s*$/.test(src.slice(TOKEN.lastIndex))) break;
    const m = TOKEN.exec(src);
    if (!m) return null;
    if (m[1] !== undefined) out.push({ t: "num", v: Number(m[1]) });
    else if (m[2] !== undefined) {
      const ref = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(m[2])!;
      out.push({ t: "ref", r: Number(ref[2]) - 1, c: columnIndex(ref[1]) });
    } else if (m[3] !== undefined) out.push({ t: "name", v: m[3].toUpperCase() });
    else out.push({ t: "op", v: m[4] === "−" || m[4] === "–" ? "-" : m[4] === "×" || m[4] === "·" ? "*" : m[4] === "÷" ? "/" : m[4] === ";" ? "," : m[4] });
  }
  return out;
}

/** The equation after the "=" as a tree; null when it isn't written right. */
function parse(src: string): Node | null {
  const ts = tokens(src);
  if (!ts || !ts.length) return null;
  let i = 0;
  const op = (v: string) => { const t = ts[i]; if (t?.t === "op" && t.v === v) { i++; return true; } return false; };
  const fail = (): never => { throw new Error("syntax"); };

  const primary = (): Node => {
    const t = ts[i++];
    if (!t) return fail();
    if (t.t === "num") return { k: "num", v: t.v };
    if (t.t === "ref") {
      if (op(":")) {
        const b = ts[i++];
        if (b?.t !== "ref") return fail();
        return { k: "range", r0: Math.min(t.r, b.r), c0: Math.min(t.c, b.c), r1: Math.max(t.r, b.r), c1: Math.max(t.c, b.c) };
      }
      return { k: "ref", r: t.r, c: t.c };
    }
    if (t.t === "name") {
      const fn = FUNCTIONS[t.v];
      if (!fn || !op("(")) return fail();
      const args: Node[] = [];
      if (!op(")")) {
        do args.push(sum()); while (op(","));
        if (!op(")")) return fail();
      }
      return { k: "call", fn, args };
    }
    if (t.v === "(") { const e = sum(); if (!op(")")) return fail(); return e; }
    return fail();
  };
  const postfix = (): Node => { let a = primary(); while (op("%")) a = { k: "pct", a }; return a; };
  const power = (): Node => { const a = postfix(); return op("^") ? { k: "bin", op: "^", a, b: unary() } : a; };
  const unary = (): Node => (op("-") ? { k: "neg", a: unary() } : op("+") ? unary() : power());
  const product = (): Node => {
    let a = unary();
    for (;;) {
      if (op("*")) a = { k: "bin", op: "*", a, b: unary() };
      else if (op("/")) a = { k: "bin", op: "/", a, b: unary() };
      else return a;
    }
  };
  const sum = (): Node => {
    let a = product();
    for (;;) {
      if (op("+")) a = { k: "bin", op: "+", a, b: product() };
      else if (op("-")) a = { k: "bin", op: "-", a, b: product() };
      else return a;
    }
  };
  try {
    const tree = sum();
    return i === ts.length ? tree : null;
  } catch { return null; }
}

// ── Working it out ─────────────────────────────────────────────────────────

class FormulaError extends Error {
  constructor(public code: string) { super(code); }
}

/** What a cell comes to: a number, text (which sums skip), nothing, or an error to show. */
type Value = { n: number; comma: boolean } | { text: true } | { empty: true } | { error: string };

/**
 * What every cell of a table shows: its text, or for an equation its result. An equation that isn't written right shows
 * as it was typed, so text that only happens to start with "=" stays as it is; one that can't be worked out shows why
 * (#REF! for a cell outside the table, #DIV/0!, #CYCLE! when cells need each other, #VALUE! for text where a number has
 * to be).
 */
export function shownCells(cells: string[][]): string[][] {
  if (!cells.some((row) => row.some(isFormula))) return cells;
  const rows = cells.length;
  const shown = cells.map((row) => [...row]);
  const memo = new Map<string, Value>(), busy = new Set<string>();

  const valueAt = (r: number, c: number): Value => {
    if (r < 0 || c < 0 || r >= rows || c >= (cells[r]?.length ?? 0)) return { error: FORMULA_ERRORS.ref };
    const key = `${r},${c}`;
    const known = memo.get(key);
    if (known) return known;
    const text = cells[r][c] ?? "";
    let v: Value;
    if (isFormula(text)) {
      if (busy.has(key)) return { error: FORMULA_ERRORS.cycle };
      const tree = parse(text.trim().slice(1));
      if (!tree) v = { text: true };
      else {
        busy.add(key);
        const used = { comma: false };
        try {
          const n = evaluate(tree, used);
          if (!Number.isFinite(n)) throw new FormulaError(FORMULA_ERRORS.value);
          v = { n, comma: used.comma };
          const digits = tree.k === "call" && tree.fn === "round" && tree.args[1] ? Math.round(evaluate(tree.args[1], { comma: false })) : undefined;
          shown[r][c] = formatNumber(n, used.comma, digits);
        } catch (e) {
          v = { error: e instanceof FormulaError ? e.code : FORMULA_ERRORS.value };
          shown[r][c] = v.error;
        }
        busy.delete(key);
      }
    } else if (!text.trim()) v = { empty: true };
    else {
      const num = parseCellNumber(text);
      v = num ? { n: num.value, comma: num.comma } : { text: true };
    }
    memo.set(key, v);
    return v;
  };

  type Used = { comma: boolean };
  /** A single cell used as a number: an empty one counts as 0, text can't be used. */
  const numberAt = (r: number, c: number, used: Used): number => {
    const v = valueAt(r, c);
    if ("error" in v) throw new FormulaError(v.error);
    if ("text" in v) throw new FormulaError(FORMULA_ERRORS.value);
    if ("empty" in v) return 0;
    if (v.comma) used.comma = true;
    return v.n;
  };
  /** The numbers an argument of SUM and the like gives: a range gives those of its cells, skipping text and empty ones. */
  const numbersOf = (node: Node, used: Used): number[] => {
    if (node.k !== "range" && node.k !== "ref") return [evaluate(node, used)];
    const g = node.k === "ref" ? { r0: node.r, c0: node.c, r1: node.r, c1: node.c } : node;
    if (g.r1 >= rows || g.c1 >= Math.max(...cells.map((row) => row.length))) throw new FormulaError(FORMULA_ERRORS.ref);
    const out: number[] = [];
    for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) {
      const v = valueAt(r, c);
      if ("error" in v) throw new FormulaError(v.error);
      if ("n" in v) { out.push(v.n); if (v.comma) used.comma = true; }
    }
    return out;
  };
  const evaluate = (node: Node, used: Used): number => {
    switch (node.k) {
      case "num": return node.v;
      case "ref": return numberAt(node.r, node.c, used);
      case "range": throw new FormulaError(FORMULA_ERRORS.value);
      case "neg": return -evaluate(node.a, used);
      case "pct": return evaluate(node.a, used) / 100;
      case "bin": {
        const a = evaluate(node.a, used), b = evaluate(node.b, used);
        if (node.op === "+") return a + b;
        if (node.op === "-") return a - b;
        if (node.op === "*") return a * b;
        if (node.op === "^") return a ** b;
        if (b === 0) throw new FormulaError(FORMULA_ERRORS.div);
        return a / b;
      }
      case "call": {
        if (node.fn === "round" || node.fn === "abs") {
          if (node.args.length < 1 || node.args.length > (node.fn === "round" ? 2 : 1)) throw new FormulaError(FORMULA_ERRORS.value);
          const x = evaluate(node.args[0], used);
          if (node.fn === "abs") return Math.abs(x);
          const k = 10 ** Math.min(10, Math.max(-10, node.args[1] ? Math.round(evaluate(node.args[1], { comma: false })) : 0));
          return Math.round((x + Math.sign(x) * Number.EPSILON) * k) / k;
        }
        const ns = node.args.flatMap((a) => numbersOf(a, used));
        if (node.fn === "count") return ns.length;
        if (node.fn === "sum") return ns.reduce((a, b) => a + b, 0);
        if (!ns.length) { if (node.fn === "average") throw new FormulaError(FORMULA_ERRORS.div); return 0; }
        if (node.fn === "average") return ns.reduce((a, b) => a + b, 0) / ns.length;
        return node.fn === "min" ? Math.min(...ns) : Math.max(...ns);
      }
    }
  };

  for (let r = 0; r < rows; r++) for (let c = 0; c < cells[r].length; c++) if (isFormula(cells[r][c])) valueAt(r, c);
  return shown;
}

/** A table as it is drawn: the same table with its equations replaced by their results. */
export function withShownCells<T extends { cells: string[][] }>(t: T): T {
  const cells = Array.isArray(t.cells) ? shownCells(t.cells) : t.cells;
  return cells === t.cells ? t : { ...t, cells };
}

// ── Writing equations ──────────────────────────────────────────────────────

/**
 * An equation moved by `dr` rows and `dc` columns, as when it is copied to another cell: the cells it names move along
 * (=B2*C2 one row down is =B3*C3). A row or column with a $ in front stays (=B2*$C$1). Text that isn't an equation is
 * given back as it is.
 */
export function shiftFormula(text: string, dr: number, dc: number): string {
  if (!isFormula(text) || (!dr && !dc) || !parse(text.trim().slice(1))) return text;
  return text.replace(/(\$?)([A-Za-z]{1,2})(\$?)(\d{1,4})(?![A-Za-z0-9_(])/g, (all, fixC: string, col: string, fixR: string, row: string, at: number) => {
    // Letters that end a longer word (a function's name) aren't a cell.
    if (at > 0 && /[A-Za-z0-9_]/.test(text[at - 1])) return all;
    const c = fixC ? columnIndex(col) : columnIndex(col) + dc, r = fixR ? Number(row) - 1 : Number(row) - 1 + dr;
    if (c < 0 || r < 0) return FORMULA_ERRORS.ref;
    return `${fixC}${columnName(c)}${fixR}${r + 1}`;
  });
}

export type FormulaKind = "sum" | "average" | "min" | "max" | "count";
const KIND_NAME: Record<FormulaKind, string> = { sum: "SUM", average: "AVERAGE", min: "MIN", max: "MAX", count: "COUNT" };

/**
 * The equation a button like "Sum" writes into cell (r, c): over the numbers right above it in its column, or, when
 * there are none there, over those right before it in its row. The run stops at the first cell that holds text (a
 * heading) after its numbers began; empty cells inside it are fine. Null when the cell has no numbers next to it.
 */
export function formulaFor(cells: string[][], r: number, c: number, kind: FormulaKind): string | null {
  const shown = shownCells(cells);
  const run = (at: (i: number) => string | undefined, from: number): number | null => {
    let first: number | null = null;
    for (let i = from; i >= 0; i--) {
      const text = (at(i) ?? "").trim();
      if (!text) { if (first === null && i < from) break; continue; }
      if (!parseCellNumber(text)) break;
      first = i;
    }
    return first;
  };
  const up = run((i) => shown[i]?.[c], r - 1);
  if (up !== null) return `=${KIND_NAME[kind]}(${cellName(up, c)}:${cellName(r - 1, c)})`;
  const left = run((i) => shown[r]?.[i], c - 1);
  if (left !== null) return `=${KIND_NAME[kind]}(${cellName(r, left)}:${cellName(r, c - 1)})`;
  return null;
}
