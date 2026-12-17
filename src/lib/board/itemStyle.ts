// How a board item looks, in words an assistant can read: its color, text style, outline and so on. Used by read_board
// (src/lib/mcpServer/tools.ts) and by the chat in the AI panel, so Claude can answer "which notes are pink?" and sort,
// group or restore by what is there instead of guessing.
import { STICKY_COLORS, type BoardElement, type ConnectorElement } from "./types";

/** Sticky note colors by the names the tools use (the same order as STICKY_COLORS). */
export const STICKY_COLOR_NAMES = ["yellow", "pink", "blue", "green", "purple", "orange", "gray"] as const;

/** A color as the tools name it: a sticky note color by name ("pink"), anything else as it is stored (#rrggbb, transparent). */
export function colorName(color: string | undefined): string {
  if (!color) return "";
  const i = STICKY_COLORS.indexOf(color.toLowerCase());
  return i >= 0 ? STICKY_COLOR_NAMES[i] : color;
}

/** The one color an item is known by, when it has one: a sticky note's color name, another item's fill. */
export function itemColor(el: BoardElement): string {
  if (el.type === "sticky") return colorName(el.fill);
  if (el.type === "connector" || el.type === "pen" || el.type === "text") return el.stroke && el.stroke !== "transparent" ? el.stroke : "";
  return el.fill && el.fill !== "transparent" ? el.fill : "";
}

const SHAPES = new Set(["rect", "ellipse", "diamond", "shape", "cloud"]);

/** Everything about how an item looks, as short parts ("fill #0f766e", "bold", "rotated 15°"); defaults are left out. */
export function styleParts(el: BoardElement): string[] {
  const out: string[] = [];
  const any = el as BoardElement & { shape?: string; accent?: string; sticker?: string; emoji?: string; tint?: string; header?: boolean; style?: string };
  if (el.type === "sticky") out.push(`color ${colorName(el.fill)}`);
  else if (el.type === "connector") {
    const c = el as ConnectorElement;
    out.push(`line ${c.stroke}`, c.arrowStart && c.arrowEnd ? "arrows at both ends" : c.arrowEnd ? "arrow at the end" : c.arrowStart ? "arrow at the start" : "no arrowheads");
    if (c.style && c.style !== "straight") out.push(c.style);
  } else if (el.type === "pen") out.push(`line ${el.stroke}`);
  else if (el.type === "text") { if (el.fill && el.fill !== "transparent") out.push(`fill ${el.fill}`); if (el.stroke && el.stroke !== "transparent") out.push(`text ${el.stroke}`); }
  else {
    if (el.fill) out.push(`fill ${el.fill}`);
    if (el.stroke && el.stroke !== "transparent") out.push(`outline ${el.stroke}`);
  }
  if (any.shape) out.push(`shape ${any.shape}`);
  if (el.textColor) out.push(`text ${el.textColor}`);
  if (any.accent) out.push(`accent ${any.accent}`);
  if (any.tint) out.push(`tint ${any.tint}`);
  if (any.sticker) out.push(`sticker ${any.sticker}`);
  if (any.emoji) out.push(`emoji ${any.emoji}`);
  if (el.type === "table" && any.style) out.push(`style ${any.style}`);
  if (el.fontSize && (el.text || SHAPES.has(el.type))) out.push(`font size ${el.fontSize}`);
  if (el.font) out.push(`font ${el.font}`);
  for (const k of ["bold", "italic", "underline", "strike"] as const) if (el[k]) out.push(k);
  if (el.align) out.push(`align ${el.align}`);
  if (el.valign) out.push(`vertical ${el.valign}`);
  if (el.pattern && el.pattern !== "solid") out.push(el.pattern);
  if (el.weight) out.push(`line weight ${el.weight}`);
  if (el.rotation) out.push(`rotated ${Math.round(el.rotation)}°`);
  if (el.opacity !== undefined && el.opacity < 1) out.push(`opacity ${Math.round(el.opacity * 100)}%`);
  if (el.groupId) out.push(`group ${el.groupId}`);
  if (el.author?.name) out.push(`by ${el.author.name}`);
  if (el.locked) out.push("locked");
  return out;
}

const LONG = 400;
/** Every property of an item as plain data, for get_items: long strings (picture data, addresses) and point lists are cut short. */
export function itemProps(el: BoardElement): Record<string, unknown> {
  const cut = (v: unknown, depth: number): unknown => {
    if (typeof v === "string") return v.length > LONG && !/\s/.test(v.slice(0, LONG)) ? `${v.slice(0, 80)}… (${v.length} characters)` : v.length > 8000 ? `${v.slice(0, 8000)}…` : v;
    if (Array.isArray(v)) {
      if (v.length > 40 && v.every((x) => typeof x === "number")) return `(${v.length} numbers)`;
      return depth > 5 ? `(${v.length} entries)` : v.slice(0, 200).map((x) => cut(x, depth + 1));
    }
    if (v && typeof v === "object") return depth > 5 ? "(…)" : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cut(x, depth + 1)]));
    return v;
  };
  const { privateOwner: _owner, ...rest } = el as BoardElement & Record<string, unknown>;
  void _owner;
  const props = cut(rest, 0) as Record<string, unknown>;
  if (el.type === "sticky") props.color = colorName(el.fill);
  return props;
}
