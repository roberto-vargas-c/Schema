/**
 * Ready-made looks for a table. A look decides the header's fill and text, the banding of the rows, which lines are drawn,
 * the corners and the weight of the text; it never touches what the cells say. A table keeps only the look's id (`style`),
 * so a look that is improved here improves every table that uses it.
 *
 * Kept free of other board code, so the canvas, the previews, dark mode and the MCP tools can all read it.
 */

/** A fill and a text color; either can be left out. */
export type TablePaint = { fill?: string; ink?: string };

export type TableDesign = {
  id: string;
  label: string;
  /** "design": a whole look. "color": the classic grid with a colored header and a light band. */
  group: "design" | "color";
  /** The header row. Without a fill it takes the board's own header grey, unless `bare`. */
  header: TablePaint;
  /** No header fill at all: the header is set apart by its weight and the rule under it. */
  bare?: boolean;
  /** Fill of every other row below the header. */
  band?: string;
  /** Fill and text of every cell below the header (looks with their own paper, such as the dark ones). */
  body?: TablePaint;
  /** The first column below the header: its fill and text, and whether its text is bold. */
  firstCol?: TablePaint & { bold?: boolean };
  /** Lines between the cells: all of them, only those between rows, or none. All when left out. */
  grid?: "all" | "rows" | "none";
  /** No outline around the table. */
  open?: boolean;
  /** Outline thickness (1.2 when left out). */
  frameWidth?: number;
  /** Corner radius (4 when left out). */
  radius?: number;
  /** The line color a table gets when the look is picked (it stays changeable afterwards). */
  line?: string;
  /** A heavier line under the header, in this color. */
  rule?: string;
  /** Heavier lines along the top and bottom of the table, in this color. */
  edges?: string;
  /** The header in small capitals. */
  caps?: boolean;
  /** A soft shadow under the table. */
  shadow?: boolean;
  /** Looks the same in light and dark mode (it brings its own dark paper). */
  fixed?: boolean;
};

/** The line color of a table no look has changed. */
export const TABLE_LINE = "#94a3b8";

export const TABLE_STYLES: readonly TableDesign[] = [
  { id: "plain", label: "Plain", group: "design", header: {} },
  { id: "minimal", label: "Minimal", group: "design", header: {}, bare: true, grid: "rows", open: true, radius: 0, line: "#e2e8f0", rule: "#0f172a" },
  { id: "striped", label: "Striped", group: "design", header: { fill: "#e2e8f0", ink: "#0f172a" }, band: "#f1f5f9", grid: "none", open: true, radius: 6 },
  { id: "editorial", label: "Editorial", group: "design", header: {}, bare: true, caps: true, grid: "none", open: true, radius: 0, rule: "#0f172a", edges: "#0f172a" },
  { id: "bordered", label: "Bordered", group: "design", header: {}, bare: true, grid: "all", radius: 0, line: "#0f172a", frameWidth: 2.4, rule: "#0f172a" },
  { id: "card", label: "Card", group: "design", header: { fill: "#f8fafc", ink: "#64748b" }, caps: true, grid: "rows", radius: 12, line: "#e2e8f0", shadow: true },
  { id: "teal-line", label: "Teal line", group: "design", header: { ink: "#0f766e" }, bare: true, band: "#f0fdfa", grid: "none", open: true, radius: 0, rule: "#0f8573" },
  { id: "pastel", label: "Pastel", group: "design", header: { fill: "#ddd6fe", ink: "#4c1d95" }, band: "#f5f3ff", grid: "none", open: true, radius: 10 },
  { id: "sand", label: "Sand", group: "design", header: { fill: "#e7dcc8", ink: "#5b4636" }, body: { fill: "#faf6ee", ink: "#44372b" }, band: "#f3ecdf", grid: "rows", line: "#d9ccb4" },
  { id: "first-column", label: "First column", group: "design", header: { fill: "#0f172a", ink: "#ffffff" }, firstCol: { fill: "#f1f5f9", bold: true }, grid: "rows", line: "#cbd5e1" },
  { id: "contrast", label: "Contrast", group: "design", header: { fill: "#0a0a0a", ink: "#ffffff" }, caps: true, grid: "rows", open: true, radius: 0, line: "#d4d4d4", edges: "#0a0a0a" },
  { id: "midnight", label: "Midnight", group: "design", fixed: true, header: { fill: "#020617", ink: "#5eead4" }, body: { fill: "#0f172a", ink: "#e2e8f0" }, band: "#16213a", caps: true, grid: "rows", radius: 10, line: "#27344d" },
  { id: "blueprint", label: "Blueprint", group: "design", fixed: true, header: { fill: "#172554", ink: "#ffffff" }, body: { fill: "#1e3a8a", ink: "#dbeafe" }, caps: true, grid: "all", radius: 0, line: "#5b7fd6" },
  { id: "slate", label: "Slate", group: "color", header: { fill: "#334155", ink: "#ffffff" }, band: "#f8fafc" },
  { id: "teal", label: "Teal", group: "color", header: { fill: "#0f766e", ink: "#ffffff" }, band: "#f0fdfa" },
  { id: "blue", label: "Blue", group: "color", header: { fill: "#1d4ed8", ink: "#ffffff" }, band: "#eff6ff" },
  { id: "green", label: "Green", group: "color", header: { fill: "#15803d", ink: "#ffffff" }, band: "#f0fdf4" },
  { id: "amber", label: "Amber", group: "color", header: { fill: "#fcd34d", ink: "#78350f" }, band: "#fffbeb" },
  { id: "rose", label: "Rose", group: "color", header: { fill: "#be123c", ink: "#ffffff" }, band: "#fff1f2" },
  { id: "violet", label: "Violet", group: "color", header: { fill: "#6d28d9", ink: "#ffffff" }, band: "#f5f3ff" },
];

export type TableStyleId = string;
export const TABLE_STYLE_IDS = TABLE_STYLES.map((s) => s.id);

const BY_ID = new Map(TABLE_STYLES.map((s) => [s.id, s]));
/** The look with this id; the plain one for none or one that no longer exists. */
export const tableDesign = (id: string | undefined): TableDesign => (id && BY_ID.get(id)) || TABLE_STYLES[0];
