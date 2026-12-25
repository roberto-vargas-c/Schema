import { trBrowser } from "@/lib/i18n/content";
// Board element model. Elements live in a Y.Map<BoardElement> named "elements" inside the board's Y.Doc.

export type ElementType =
  | "sticky"
  | "rect"
  | "ellipse"
  | "diamond"
  | "text"
  | "connector"
  | "pen"
  | "image"
  | "frame"
  // Architecture tools
  | "dimension" // measured length between two points
  | "area" // measured polygon
  | "wall" // rotated rect drawn from A to B
  | "cloud" // revision cloud (redline)
  | "symbol" // plan symbol from the library (door, window, furniture…)
  // Content blocks
  | "card" // task card with assignee, due date and status
  | "table"
  | "topic" // mind map node
  | "shape" // extra diagram shapes (triangle, cylinder, …)
  | "embed" // link / video / Figma etc.
  | "video" // uploaded video file
  | "model" // uploaded 3D model (Rhino, glTF, OBJ, IFC…), turned and zoomed in place (see models.ts)
  | "sticker" // sticker art or a big emoji
  | "doc" // rich-text document; its content is the Y.XmlFragment docFragment(id)
  | "folder" // a folder of files people can open and download
  | "calendar" // a month or week; items dropped on a day belong to it (see calendar.ts)
  | "gen"; // an AI image node: what is connected to it goes in, the pictures it makes show on it (see gen.ts)

export interface BaseElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  z: number; // stacking order
  fill: string;
  stroke: string;
  text?: string;
  fontSize?: number;
  locked?: boolean;
  /** 0–1; fully opaque when missing. */
  opacity?: number;
  /** Font id from FONTS; the default sans-serif when missing. */
  font?: string;
  /** Text drawn in bold (headlines on slides, mostly). */
  bold?: boolean;
  /** Text drawn slanted, underlined or struck through. */
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  /** Text alignment; each type has its own default. */
  align?: "left" | "center" | "right";
  /** Where the text sits inside, top to bottom; each type has its own default (see textValignOf). */
  valign?: "top" | "middle" | "bottom";
  /** Color of the item's words (see TEXT_COLOR_TYPES); each type's own when missing (dark or white to suit a shape's fill, say). A text's color is its `stroke`. */
  textColor?: string;
  /** Shapes and connectors: line thickness; 2 when missing. */
  weight?: number;
  /** Shapes and connectors: line pattern; solid when missing. */
  pattern?: "solid" | "dashed" | "dotted";
  /** Who created it (shown on sticky notes when "Show authors" is on). */
  author?: { id: string; name: string; color?: string };
  /** Items with the same group id are selected and moved together. */
  groupId?: string;
  /** Set on elements created while private mode is on; others see them hidden until it ends. */
  privateOwner?: string;
  /** Frames: this frame is a slide of the board's presentation (see slides.ts). */
  slide?: SlideInfo;
  /** What a plug-in knows about the element (a room bubble, a material swatch, a review stamp…). */
  meta?: PluginMeta;
}

/** A frame's place in the presentation: `n` orders the slides, a hidden slide is skipped, and `notes` are the speaker's own. */
export type SlideInfo = {
  n: number; hidden?: boolean; notes?: string;
  /** Drawn from a slide layout (a template, "Add slide" or the AI): its words are a presentation, not the board's working notes. */
  made?: boolean;
};

/** A room of the program: its name, how many, and the area of one, in m². */
export type RoomProgram = { name: string; area: number; count?: number; group?: string };
/** `texture`: id of a bundled texture (public/textures/<id>.webp) the swatch shows; `color` is what its tags are filled with. */
export type Material = { code: string; name: string; finish?: string; supplier?: string; cost?: number; color: string; texture?: string };
/** Where a bundled material texture is served from. */
export const textureUrl = (id: string) => `/textures/${id}.webp`;
/** Its 96 px copy, for pickers. */
export const textureThumbUrl = (id: string) => `/textures/thumbs/${id}.webp`;
export type Verdict = "approved" | "revise" | "question";
export type Precedent = { title: string; architect?: string; year?: string; source?: string; credit?: string; tags: string[] };
/** A rating from one site, as that site writes it ("7.9/10", "92%", "4.1/5"). */
export type MovieRating = { source: "IMDb" | "Letterboxd" | "MUBI" | "Rotten Tomatoes" | "Metacritic" | "TMDB"; value: string };
/** Movies plug-in: what a movie card shows besides its poster. */
export type Movie = {
  title: string;
  year?: string;
  tmdbId?: number;
  imdbId?: string;
  /** ISO date of its first release, and the country it was released in first (ISO 3166 code). */
  released?: string;
  releasedIn?: string;
  directors: string[];
  cinematography: string[];
  /** Minutes. */
  runtime?: number;
  languages: string[];
  genres: string[];
  awards?: string;
  ratings: MovieRating[];
};

export interface PluginMeta {
  /** Bubble diagram: a room bubble. */
  room?: RoomProgram;
  /** Bubble diagram: on a connector, how two rooms relate (3 must be next to, 1 nice to be near, -1 keep apart). */
  adjacency?: 3 | 1 | -1;
  /** Room tags: the measured area or closed wall this tag names, and the room's name. */
  tagOf?: string;
  roomName?: string;
  /** A table a plug-in keeps up to date. */
  table?: "rooms" | "finishes" | "decisions";
  /** Material boards: a swatch, or a tag that places a material on a plan. */
  material?: Material;
  materialTag?: string;
  /** Crit wall: a review stamp on a sheet. */
  stamp?: { verdict: Verdict; of: string };
  /** Precedent clipper: a clipped reference picture. */
  precedent?: Precedent;
  /** Movies plug-in: on a link card, the movie it is about. */
  movie?: Movie;
  /** A sheet (or the frame of sheets) sent from a Keystone project, so markup on it can go back there. */
  keystone?: { project: string; projectName?: string; sheet?: string };
  /** AI render: a picture made from the board (a render, a variation or a repaint), what it was asked for, and what it started from. */
  render?: { kind: "render" | "variation" | "edit" | "upscale"; prompt: string; style?: string; of?: string };
  /** When this sheet's markup was last sent to Keystone (ISO time). */
  sentToKeystone?: string;
  /** A picture taken of the board with the screenshot tool, or of a 3D model's view from inside its viewer (`shotOf`: the model item it shows). */
  shot?: boolean;
  shotOf?: string;
  /** Color swatches: a swatch of one color (HEX and its RGB), and the picture it was taken from, if any. */
  swatch?: { hex: string; rgb: [number, number, number]; of?: string };
  /** Color swatches: on a material swatch whose sample was cropped from a picture on the board, that picture. */
  sampleOf?: string;
  /** Color swatches: an object cut out of a picture (and the name under it): what it is, and the picture it came from. */
  cutout?: { name: string; of?: string };
  /** Color swatches: the item shows a picture from the stock library (Freepik, through Magnific): its id there, author and page. */
  stock?: { id: number; author: string; page: string };
  /** On a connector into an AI image node: how the picture it brings is used (the picture to work from, or a reference for the look). */
  feeds?: "image" | "reference";
  /** On a connector into an AI image node that runs a ComfyUI workflow: the port of the workflow it goes into (see comfy.ts). */
  port?: string;
  /** On a table: the Google Sheets range its cells were read from, and when (ISO time), so it can be read again. */
  sheet?: { file: string; range: string; gid?: string; name?: string; at: string };
  /** Sent from Rhino by its plug-in (a model, a picture of a viewport, a material): found again by its key when it is sent again. See rhino.ts. */
  rhino?: import("./rhino").RhinoMeta;
  /** On a calendar's day: the calendar, the day (yyyy-mm-dd), and where in the day it sits (from the day's corner). */
  day?: { cal: string; date: string; dx: number; dy: number };
}

export interface ConnectorElement extends BaseElement {
  type: "connector";
  // Endpoints: either attached to another element or a free point (world coords). An attached end with a `side` stays on
  // that connection point (the middle of the side); without one it meets the element's edge facing the other end.
  from: ConnectorEnd;
  to: ConnectorEnd;
  arrowEnd: boolean;
  arrowStart: boolean;
  /** Line shape; straight when missing. */
  style?: ConnectorStyle;
  /** Line pattern; solid when missing. */
  pattern?: "solid" | "dashed" | "dotted";
  /** Line thickness; 2 when missing. */
  weight?: number;
}

export type ConnectorStyle = "straight" | "curved" | "elbow";

/** A connection point: the middle of an element's left, right, top or bottom side. */
export type ConnectorSide = "l" | "r" | "t" | "b";

export interface ConnectorEnd { id?: string; x: number; y: number; side?: ConnectorSide }

/** The line thicknesses offered for selected connectors and drawings; 2 is a connector's default. */
export const LINE_WEIGHTS = [
  { weight: 1, label: "Thin" },
  { weight: 2, label: "Regular" },
  { weight: 4, label: "Medium" },
  { weight: 6, label: "Thick" },
  { weight: 10, label: "Extra thick" },
] as const;

/** Arrowhead length and width for a connector this thick: 12 up to 3 (as before), then growing with the line. */
export const arrowSize = (weight = 2) => Math.max(12, weight * 4);

export interface PenElement extends BaseElement {
  type: "pen";
  points: number[]; // relative to x,y
  strokeWidth: number;
  /** Pen tip it was drawn with ("pencil", "marker", …); none for the plain pen. See penTips.ts. */
  tip?: string;
  /** Stylus pressure (0–1) at each point, for strokes drawn with pressure; none for mouse and touch. See pressure.ts. */
  pressures?: number[];
}

/** Real-world scale of a plan: `metersPerPx` meters per world pixel when the element is `refWidth` wide. */
export type PlanScale = { metersPerPx: number; refWidth: number };

export interface ImageElement extends BaseElement {
  type: "image";
  src: string;
  /** The same picture drawn for dark mode (a chart made by a plug-in), shown instead of `src` while dark mode is on. */
  darkSrc?: string;
  /** Set for imported plans (PDF pages or images). */
  plan?: { name: string; page?: number; /** width in PDF points (1/72 in) when imported from PDF */ paperWidthPt?: number;
    /** The original PDF, kept so editors can download it. */ source?: string;
    /** A multi-page PDF shown as one item (its first page): every page's size, and its picture once rendered. See pdfPages.ts. */
    pages?: PdfPage[];
    /** True while its pages are laid out on the board (Expand). */
    expanded?: boolean;
    /** On a page laid out by Expand: the id of the PDF item it belongs to. */
    of?: string;
    /** The PDF has more pages than the board keeps (PDF_MAX_PAGES). */
    totalPages?: number };
  scale?: PlanScale;
  /** Mirrored horizontally / vertically. */
  /** Animated GIF: played on the board. */
  animated?: boolean;
  flipX?: boolean;
  flipY?: boolean;
  /** Tracing paper overlay: the picture's dark lines drawn in this color on a see-through ground. */
  tint?: string;
  /** Visible part of the picture, as fractions (0–1) of its natural size. */
  crop?: { x: number; y: number; width: number; height: number };
  /** A map from the Site analysis plug-in: what it shows, so it can be panned, zoomed and restyled (double-click it). */
  siteMap?: {
    lat: number; lon: number; widthM: number; style: string; pin?: { lat: number; lon: number };
    /** The caption under the map, kept in step with its width and style. */ captionId?: string;
  };
}

/** One page of a PDF item: its size in PDF points (1/72 in) and its rendered picture (missing until it has been rendered). */
export type PdfPage = { w: number; h: number; src?: string };

export interface StickerElement extends BaseElement {
  type: "sticker";
  /** Id from STICKER_PACKS, or an emoji character. */
  sticker?: string;
  emoji?: string;
}

/** A document on the board. `text` holds a plain-text preview, kept up to date by the editor. */
export interface DocElement extends BaseElement {
  type: "doc";
  title: string;
}
/** Name of the Yjs fragment that holds a document's content. */
export const docFragment = (id: string) => `doc:${id}`;

/** A file kept in a folder: one of the board's own files (an /api/assets/ address). */
export interface FolderFile {
  id: string;
  url: string;
  name: string;
  /** Media type as uploaded; may be empty. */
  type: string;
  size: number;
  /** When it was added (ISO time) and by whom. */
  added: string;
  by?: string;
}

/** A folder on the board: `fill` is its color, `title` its name. Files open and download from its panel (double-click it). */
export interface FolderElement extends BaseElement {
  type: "folder";
  title: string;
  files: FolderFile[];
}

/** Folder colors to pick from; the first is the default. */
export const FOLDER_COLORS = ["#f2b84b", "#5b8def", "#14a38b", "#e8697d", "#9b7bea", "#5fb85f", "#7a8699", "#2f3b4c"];

/** A calendar: a month, or a week, starting at `start` (the 1st of the month, or the first day of the week). `title` is an optional name. */
export interface CalendarElement extends BaseElement {
  type: "calendar";
  view: "month" | "week";
  start: string;
  /** First day of the week: 1 Monday (the default) or 0 Sunday. */
  weekStart?: 0 | 1;
  title?: string;
  /**
   * Shows a Google calendar (linked on the server, see BoardGoogleCalendar): its name, whether the items on its days are also
   * added to it as all-day events, and the events added so far, by item id.
   */
  google?: {
    name: string; push?: boolean; sent?: Record<string, GoogleSent>;
    /** The calendar its items are added to; null when none was picked (missing on calendars linked before: the one shown). */
    target?: string | null;
  };
}
/** An item added to a Google calendar: the event, and the day and title it was given (sent again when they change). */
export type GoogleSent = { event: string; date: string; title: string };

/** A picture an AI image node made: one of the board's own files, its size in pixels, and how it was made. */
export type GenPicture = { src: string; w: number; h: number; kind?: "variation" | "upscale" };

/**
 * An AI image node. The pictures, videos and notes joined to it by connectors are what it works from (see genInputs in gen.ts);
 * the pictures it has made are kept on it, one of them shown big. `text` holds its own words for the prompt.
 */
export interface GenElement extends BaseElement {
  type: "gen";
  pictures: GenPicture[];
  /** Which picture is shown big (and goes on when another node is fed from this one). */
  shown: number;
  /** A look from RENDER_STYLES; none when missing. */
  style?: string;
  /** A model from RENDER_MODELS; the default when missing. */
  model?: string;
  /** How closely to follow the picture it works from; balanced when missing. */
  fidelity?: "exact" | "balanced" | "free";
  /** Pictures a run makes (1 to 4); 4 when missing. */
  count?: number;
  /** Shape of the pictures ("16:9") when it has no picture to work from; square when missing. */
  aspect?: string;
  /** How big the pictures come out, with Magnific; the model's own size when missing or when it doesn't make that one. */
  size?: "1k" | "2k" | "4k";
  /** Set while someone's run is on its way, so everyone sees it working: who, and when it started (ms). */
  busy?: { by: string; at: number };
  /** The whole prompt of the last run (the notes joined to it and its own words). */
  made?: string;
  /**
   * A ComfyUI workflow this node runs instead of the render service's own models (see comfy.ts): which one of the workspace's
   * workflows, its name and what it takes (kept here so the node reads the same for everyone), the words written on the node
   * for its text ports (by port key), and whether its seeds stay as they are (they change every run when missing).
   */
  workflow?: {
    id: string; name: string;
    ports: { key: string; kind: "picture" | "text"; label: string; value?: string }[];
    seeded?: boolean; keepSeed?: boolean; texts?: Record<string, string>;
  };
}

export interface VideoElement extends BaseElement {
  type: "video";
  src: string;
  name?: string;
  mimeType?: string;
  /** Visible part of the video, as fractions (0–1) of its natural frame size. The file itself is never cut. */
  crop?: { x: number; y: number; width: number; height: number };
  /** Part of the video that plays, in seconds from its start. The file itself is never cut. */
  trim?: { start: number; end: number };
}

/**
 * A 3D model file (see ./models): the board draws its `poster`, a picture of the model, until someone opens it to turn it.
 * The file is only downloaded then.
 */
export interface ModelElement extends BaseElement {
  type: "model";
  /** The model file (an /api/assets/ address). */
  src: string;
  name: string;
  format: import("./models").ModelFormat;
  /** Bytes. */
  size?: number;
  /** A picture of the model with a see-through background (an /api/assets/ address). */
  poster?: string;
  /** The view the poster shows, which the viewer opens with; the whole model from the front left when missing. */
  view?: import("./models").ModelView;
  /** Its layers, as found when it was added (for the board's text and search; the viewer reads them from the file). */
  layers?: string[];
}

/** Dimension (2 points) or area (polygon) measurement; points are relative to x,y like pen strokes. */
export interface MeasureElement extends BaseElement {
  type: "dimension" | "area";
  points: number[];
}

export interface SymbolElement extends BaseElement {
  type: "symbol";
  symbol: string;
}

export type CardStatus = "todo" | "doing" | "done" | "blocked";
export interface CardElement extends BaseElement {
  type: "card";
  assignee?: { id: string; name: string; color: string } | null;
  due?: string | null; // yyyy-mm-dd
  status: CardStatus;
  /** Color of the bar on its left (a card imported from Miro keeps its theme); the status color when missing. */
  accent?: string;
}

export interface TableElement extends BaseElement {
  type: "table";
  cells: string[][]; // [row][col]
  header: boolean;
  /** Share of the table's width each column takes, left to right (they add up to 1). Even columns when left out. */
  colWidths?: number[];
  /** Share of the table's height each row takes, top to bottom (they add up to 1). Even rows when left out. */
  rowHeights?: number[];
  /** A ready-made look (see TABLE_STYLES in ./table); plain when left out. */
  style?: string;
  /** Fill and text colors of the header, rows, columns and cells (see TableColors in ./table). */
  colors?: import("./table").TableColors;
  /** Text style and alignment of single cells, keyed "row,col"; a cell without one follows the table's (see ./tableCells). */
  cellStyles?: Record<string, import("./tableCells").CellStyle>;
}

/** Rows (including the header row) and columns of a new table. */
export type TableSize = { rows: number; cols: number };
export const DEFAULT_TABLE_SIZE: TableSize = { rows: 4, cols: 3 };

export interface TopicElement extends BaseElement {
  type: "topic";
  /** Root topic of the mind map this node belongs to (its own id for a root). */
  root: string;
  level: number;
}

export interface ShapeElement extends BaseElement {
  type: "shape";
  shape: string;
}

export interface EmbedElement extends BaseElement {
  type: "embed";
  url: string;
  title?: string;
  site?: string;
  description?: string;
  /** The page's preview picture, copied to the board's own files (an /api/assets/ address). */
  image?: string;
  /**
   * An HTML embed: a small interactive page (pasted, uploaded or written by the board AI) that runs on the board in a
   * sandboxed frame, served from another origin (see htmlEmbed.ts). `key` names its file; a changed page gets a new key,
   * so everyone is asked again before it runs. `prompt` is what the AI was asked for, when it wrote the page.
   */
  html?: { key: string; bytes: number; prompt?: string };
  /** A link drawn as a one-line pill that fills its box (its text is as tall as the box allows), for a link that goes under another item. */
  chip?: boolean;
  /** A page from another site shown live in a frame on the board (a Claude artifact, a site's embed code), not as a link card. */
  live?: boolean;
  /** A Google file (Docs, Sheets, Slides, Forms, Drawings, a Drive file, a map): shown live in a frame under its title. See googleFiles.ts. */
  google?: import("./googleFiles").GoogleRef;
  /**
   * A link to another board of the studio (or a frame on it), opened in a tab. Only the board's id is kept here: its name,
   * cover and drawing are fetched by whoever looks at it, so people who can't open that board see a locked card. See boardLinks.ts.
   */
  board?: import("./boardLinks").BoardRef;
  /** A call card: a call anyone on the board can join from the card, named by `title`. See callCard.ts. */
  call?: boolean;
}

/** An embed that runs on the board itself: an HTML embed, or another site's page shown live. */
export const runsOnBoard = (el: BoardElement): boolean =>
  el.type === "embed" && (!!(el as EmbedElement).html?.key || !!(el as EmbedElement).live);

export type BoardElement =
  | BaseElement | ConnectorElement | PenElement | ImageElement | MeasureElement | SymbolElement
  | CardElement | TableElement | TopicElement | ShapeElement | EmbedElement | VideoElement | ModelElement | StickerElement | DocElement | WallElement | FolderElement | CalendarElement
  | GenElement;

/** Wall drawn as a polyline (older walls are plain rotated rectangles without points). */
export interface WallElement extends BaseElement {
  type: "wall";
  points?: number[];
  /** Wall thickness in board units. */
  thickness?: number;
  closed?: boolean;
}

export function hasPoints(el: BoardElement): el is PenElement | MeasureElement {
  return el.type === "pen" || el.type === "dimension" || el.type === "area" || (el.type === "wall" && Array.isArray((el as WallElement).points));
}

export const STICKY_COLORS = ["#fde68a", "#fbcfe8", "#bfdbfe", "#bbf7d0", "#ddd6fe", "#fed7aa", "#e5e7eb"];
export const SHAPE_COLORS = ["#ffffff", "#0f766e", "#2563eb", "#7c3aed", "#db2777", "#ea580c", "#16a34a", "#111827"];

let counter = 0;
export function newId() {
  counter = (counter + 1) % 1e6;
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}${counter.toString(36)}`;
}

export function makeElement(type: ElementType, x: number, y: number, extra: Partial<BoardElement> = {}): BoardElement {
  const base: BaseElement = {
    id: newId(),
    type,
    x,
    y,
    width: 160,
    height: 160,
    rotation: 0,
    z: Date.now(),
    fill: "#ffffff",
    stroke: "#1f2937",
  };
  switch (type) {
    case "sticky":
      return { ...base, width: 180, height: 180, fill: STICKY_COLORS[0], stroke: "transparent", text: "", fontSize: 18, ...extra } as BaseElement;
    case "rect":
    case "ellipse":
    case "diamond":
      return { ...base, width: 180, height: 120, fill: "#ffffff", stroke: "#1f2937", text: "", fontSize: 16, ...extra } as BaseElement;
    case "text":
      return { ...base, width: 240, height: 40, fill: "transparent", stroke: "#111827", text: trBrowser("Text"), fontSize: 24, ...extra } as BaseElement;
    case "frame":
      return { ...base, width: 800, height: 520, fill: "#ffffff", stroke: "#cbd5e1", text: trBrowser("Frame"), z: 0, ...extra } as BaseElement;
    case "card":
      return { ...base, width: 260, height: 120, fill: "#ffffff", stroke: "#2563eb", text: trBrowser("New task"), fontSize: 16, status: "todo", ...extra } as CardElement;
    case "table":
      return {
        ...base, width: 480, height: 160, fill: "#ffffff", stroke: "#94a3b8", fontSize: 14, header: true,
        cells: [[trBrowser("Room"), trBrowser("Area"), trBrowser("Notes")], ["", "", ""], ["", "", ""], ["", "", ""]], ...extra,
      } as TableElement;
    case "topic":
      return { ...base, width: 200, height: 56, fill: "#0f8573", stroke: "#0f8573", text: trBrowser("Central idea"), fontSize: 18, root: base.id, level: 0, ...extra } as TopicElement;
    case "shape":
      return { ...base, width: 160, height: 120, fill: "#ffffff", stroke: "#1f2937", text: "", fontSize: 16, shape: "triangle", ...extra } as ShapeElement;
    case "doc":
      return { ...base, width: 260, height: 320, fill: "#ffffff", stroke: "#cbd5e1", title: trBrowser("Untitled document"), text: "", ...extra } as DocElement;
    case "folder":
      return { ...base, width: 260, height: 200, fill: FOLDER_COLORS[0], stroke: "transparent", title: trBrowser("New folder"), files: [], ...extra } as FolderElement;
    case "calendar": {
      const now = new Date();
      const start = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
      return { ...base, width: 1400, height: 1060, fill: "#ffffff", stroke: "#cbd5e1", z: 1, view: "month", start, weekStart: 1, ...extra } as CalendarElement;
    }
    case "embed":
      return { ...base, width: 360, height: 120, fill: "#ffffff", stroke: "#cbd5e1", url: "", ...extra } as EmbedElement;
    case "gen":
      return { ...base, width: 360, height: 314, fill: "#ffffff", stroke: "#6d5cf0", text: "", pictures: [], shown: 0, ...extra } as GenElement;
    default:
      return { ...base, ...extra } as BaseElement;
  }
}

export const FONTS: { id: string; name: string; family: string }[] = [
  { id: "sans", name: "Sans", family: "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif" },
  { id: "serif", name: "Serif", family: "Georgia, 'Times New Roman', ui-serif, serif" },
  { id: "mono", name: "Mono", family: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" },
  { id: "rounded", name: "Rounded", family: "ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', 'Nunito', 'Varela Round', sans-serif" },
  { id: "hand", name: "Handwriting", family: "'Segoe Print', 'Bradley Hand', 'Comic Sans MS', 'Chalkboard SE', cursive" },
  { id: "condensed", name: "Condensed", family: "'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue', sans-serif-condensed, sans-serif" },
];
export const fontFamily = (id?: string) => (FONTS.find((f) => f.id === id) ?? FONTS[0]).family;

/** What an item's text can be drawn as, besides its font and size. */
export type TextStyle = Pick<BaseElement, "bold" | "italic" | "underline" | "strike">;
/** Item types whose text takes a font and a style (bold, italic, underline, strikethrough). */
export const STYLED_TEXT_TYPES: ElementType[] = ["sticky", "rect", "ellipse", "diamond", "text", "card", "table", "topic", "shape", "frame", "cloud"];
/** The canvas font style of an item's text ("italic bold", "600"…); `weight` is what it has when it isn't bold. */
export const fontStyleOf = (el: TextStyle, weight = "normal") => `${el.italic ? "italic " : ""}${el.bold ? "bold" : weight}`;
/** Underline and strikethrough, as the canvas and CSS both spell them; "" for neither. */
export const textDecorationOf = (el: TextStyle) => [el.underline ? "underline" : "", el.strike ? "line-through" : ""].filter(Boolean).join(" ");
/** The same style for a text field or an SVG text. */
export const textStyleCss = (el: TextStyle, weight?: number) => ({
  fontWeight: el.bold ? 700 : weight, fontStyle: el.italic ? ("italic" as const) : undefined, textDecoration: textDecorationOf(el) || undefined,
});
/** The patch that turns one style on, or off when every item already has it. */
export const toggleTextStyle = (els: TextStyle[], key: keyof TextStyle): TextStyle => ({ [key]: !els.every((e) => e[key]) });

/**
 * Item types whose words take a color of their own (`textColor`): everything on the board that is written by hand or
 * named. A text's color is its `stroke`, so it is not listed; see textColorOf and textColorPatch, which cover both.
 */
export const TEXT_COLOR_TYPES: ElementType[] = ["sticky", "rect", "ellipse", "diamond", "shape", "cloud", "topic", "card", "table", "frame", "connector", "doc", "folder", "calendar", "embed", "model"];
/** Whether an item's words can be given a color: a text, a connector with a caption, or any other type in TEXT_COLOR_TYPES. */
export const takesTextColor = (el: Pick<BaseElement, "type" | "text">) =>
  el.type === "text" || (el.type === "connector" ? !!el.text : TEXT_COLOR_TYPES.includes(el.type));
/** The color chosen for an item's words; none when they follow the item's own (automatic) color. */
export const textColorOf = (el: Pick<BaseElement, "type" | "stroke" | "textColor">): string | undefined => (el.type === "text" ? el.stroke : el.textColor);
/** The patch that gives an item's words a color; no color puts them back to automatic (a text turns to its default ink). */
export const textColorPatch = (el: Pick<BaseElement, "type">, color: string | undefined): Partial<BaseElement> =>
  el.type === "text" ? { stroke: color ?? "#111827" } : { textColor: color };

export type TextAlign = "left" | "center" | "right";
export type TextValign = "top" | "middle" | "bottom";
/**
 * Item types whose text also sits at the top, middle or bottom of the item. A text grows with its words and a frame's
 * title is one line above the frame, so neither has anywhere to move to.
 */
export const VALIGN_TYPES: ElementType[] = ["sticky", "rect", "ellipse", "diamond", "card", "table", "topic", "shape", "cloud"];
/** Where an item's text sits across: what was chosen, or its type's own (left for text, cards, tables and frame titles; centered otherwise). */
export const textAlignOf = (el: Pick<BaseElement, "type" | "align">): TextAlign =>
  el.align ?? (el.type === "text" || el.type === "table" || el.type === "card" || el.type === "frame" ? "left" : "center");
/** Where an item's text sits up and down: what was chosen, or its type's own (the top on a task card, the middle otherwise). */
export const textValignOf = (el: Pick<BaseElement, "type" | "valign">): TextValign =>
  !VALIGN_TYPES.includes(el.type) ? "top" : el.valign ?? (el.type === "card" ? "top" : "middle");
/** How far down a block of text `textHeight` tall starts inside `room`, for a vertical alignment. Text taller than the room starts at the top. */
export const valignOffset = (valign: TextValign, room: number, textHeight: number) =>
  Math.max(0, room - textHeight) * (valign === "top" ? 0 : valign === "middle" ? 0.5 : 1);
/**
 * A frame's title sits above the frame: at its left, centered over it, or at its right. `width` is how wide the title
 * (or the box that stands for it) is; a title wider than the frame starts at the frame's left.
 */
export const frameTitleX = (el: Pick<BaseElement, "type" | "align" | "width">, width: number) => {
  const a = textAlignOf(el);
  return a === "left" || width >= el.width ? 0 : a === "center" ? (el.width - width) / 2 : el.width - width;
};
/** The size a frame's title is written at, in board units, before it grows for a zoomed-out board. */
export const FRAME_TITLE_SIZE = 15;
/**
 * How many times bigger a frame's title is drawn when the board is zoomed out, so the names stay readable from far away.
 * It grows more slowly than the board shrinks (so on screen it still gets smaller, only less), up to 12 times, and never
 * so much that a title that fitted over its frame (`titleWidth` at its own size) runs past the frame's width.
 * At 100% and closer it is 1: the title is its own size.
 */
export const frameTitleScale = (zoom: number, frameWidth = Infinity, titleWidth = 0) => {
  if (!(zoom > 0) || zoom >= 1) return 1;
  const grow = Math.min(zoom ** -0.7, 12);
  return Math.max(1, titleWidth > 0 ? Math.min(grow, frameWidth / titleWidth) : grow);
};
