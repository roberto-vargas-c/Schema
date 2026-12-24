"use client";

import { snapResize } from "./snap";
import { withGroups, makeGroupId } from "./arrange";
import { copyItems, itemsBox, itemsToCopy, itemsToDragCopy, readClip, writeClip, type Clip, type DocNode } from "./clip";
import { useDarkMode } from "@/components/ThemeToggle";
import { DARK_BOARD, darkInk, forDark } from "@/lib/board/darkMode";
import { forwardRef, Fragment, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { Stage, Layer, Rect, Arrow, Transformer, Line, Group, Circle, Shape, Text as KText, Label as KLabel, Tag } from "react-konva";
import Konva from "konva";
import { COPY_DROP_MS, LAND_IMPACT, LAND_MS, LAND_STAGGER_MS, LAND_TOTAL_MS, PEEL_MS, copyDropPose, landGrow, landPose, landUnits, peelPose, sparkles, type LandUnit } from "@/lib/board/landing";
import { SELECT_PULSE_MS, newlySelected, pulseUnits, selectPose } from "@/lib/board/selectPulse";
import type { KonvaEventObject } from "konva/lib/Node";
import { DD } from "konva/lib/DragAndDrop";
import {
  makeElement,
  newId,
  type BoardElement,
  type ConnectorElement,
  type ElementType,
  type PenElement,
  type MeasureElement,
  type SymbolElement,
  type EmbedElement,
  type VideoElement,
  type ModelElement,
  type WallElement,
  type ConnectorSide,
  type ConnectorStyle,
  type TableElement,
  type TableSize,
  DEFAULT_TABLE_SIZE,
  type TopicElement,
  type ImageElement,
  type StickerElement,
  type CalendarElement,
  type GenElement,
  hasPoints,
  fontFamily,
  fontStyleOf,
  textStyleCss,
  textAlignOf,
  textValignOf,
  valignOffset,
  frameTitleX,
  FRAME_TITLE_SIZE,
  toggleTextStyle,
  STYLED_TEXT_TYPES,
  type TextStyle,
  arrowSize,
} from "@/lib/board/types";
import { cellPaint, changeTracks, edgeControls, moveColumnLine, resizeRow, tableGrid, trackAt, tracks, type EdgeButton } from "@/lib/board/table";
import { columnName, isFormula, shownCells } from "@/lib/board/tableFormulas";
import { CELLS_CLIP, cellStyle, cellsToText, clearCells, copyCells, movePick, pasteCells, pickRange, readCellsClip, textToCells, toggleCellStyle, withCellStyles, type TablePick } from "@/lib/board/tableCells";
import { ElementNode, frameTitleZoom, GHOST_OPACITY, resizedStickyFont, stickyFontSize, stickyPad, textHeight } from "./ElementNode";
import { PenStroke } from "./PenStroke";
import { dayPatch, dueByDay, eventsByDay, hiddenByCalendars, layoutDays, type GoogleEvent } from "@/lib/board/calendar";
import { TIP_BY_ID, tipColor, type PenTip } from "@/lib/board/penTips";
import { smoothPressureStroke, type Smoothing } from "@/lib/board/smoothing";
import { eventPressure, keptPressures } from "@/lib/board/pressure";
import { erasePieces, pieceElements } from "@/lib/board/erase";
import { loadImage, THUMB_SIDE } from "./imageCache";
import { PERF_PROFILES, type PerfProfile } from "@/lib/board/performance";
import { stickerUrl } from "@/lib/board/stickers";
import { SHAPE_BY_ID, type ShapeStyle } from "@/lib/board/shapes";
import {
  DEFAULT_PX_PER_METER, formatArea, formatLength, metersPerPxAt, polygonArea, polylineLength, snapAngle, SYMBOL_BY_ID,
  type BoardScale, type Unit,
} from "@/lib/board/arch";
import type { BoardApi, Peer } from "./useBoard";
import type { CursorStyle, GridStyle } from "./boardPrefs";
import { PeerCursors } from "./PeerCursors";
import {
  bounds,
  clampScale,
  connectorPoints,
  cssNum,
  worldToScreenStyle,
  connectorPath,
  connectorTarget,
  pathMiddle,
  connectionPoints,
  contains,
  intersects,
  marqueeTakesConnector,
  penStrokeHit,
  normRect,
  unionRect,
  type Camera,
  type Rect as R,
} from "./geometry";
import { tr } from "@/lib/i18n";
import { flowWires, genBusy, shownPicture } from "@/lib/board/gen";
import { FlowWire } from "./FlowWire";
import { snipPixels, snipShade, snipTarget, snipView, type SnipTarget } from "@/lib/board/snip";
import { createWheelClassifier, zoomEase } from "@/lib/board/wheel";
import { installCulling, withFullDetail, type CullBox } from "./boardDraw";

export type Tool =
  | "select" | "hand" | "sticky" | "text" | "rect" | "ellipse" | "diamond" | "connector" | "pen" | "frame" | "comment"
  // architecture
  | "measure" | "area" | "wall" | "cloud" | "highlighter" | "calibrate" | "symbol"
  // wipes ink under it, or whole pen strokes (eraserMode)
  | "eraser"
  // takes a picture of part of the board: drag an area, or click an item, a frame or empty space (the whole view)
  | "snip"
  // content blocks
  | "card" | "table" | "mindmap" | "shape";

export type CanvasHandle = {
  zoomBy: (factor: number) => void;
  zoomTo: (scale: number) => void;
  /** Shows the whole board; `animate` glides there instead of jumping. */
  fitContent: (animate?: boolean) => void;
  /** Glides the camera to `target` without re-rendering the board on the way. */
  animateTo: (target: Camera, ms?: number) => void;
  /** Camera that fits a world rect on screen (used for presenting frames). */
  cameraFor: (r: R, pad?: number) => Camera;
  size: () => { width: number; height: number };
  /** Starts writing on a note, text box or shape, as a double-click does. */
  edit: (id: string) => void;
  viewportCenter: () => { x: number; y: number };
  /** Puts the picked item (`placing`) down where its preview is now. */
  placeHere: () => void;
  /** Move the camera (zooming out if needed, never in) so a world rect is on screen, leaving `rightInset` px free for a side panel. */
  reveal: (r: R, rightInset?: number) => void;
  /**
   * Render part of the board to a PNG data URL. `rect` is in board units (default: everything,
   * padded); `pixelsPerUnit` is the target resolution, lowered if the image would be too big.
   */
  exportImage: (opts?: { rect?: R; pixelsPerUnit?: number; type?: "image/png" | "image/jpeg" }) => { url: string; rect: R } | null;
  /**
   * Only items near the view are drawn. Before exporting, call this with the rects to export (null: the whole board) so
   * the items in them are drawn and their pictures loaded; call `endExport` afterwards.
   */
  prepareExport: (rects: (R | undefined)[] | null) => Promise<void>;
  endExport: () => void;
  /**
   * Plays the landing of items the person just put on the board (call it right after adding them): they come down onto
   * the board and a ripple leaves the spot. `soft`: they stay where they are and only the ripple plays (a note that opens
   * for typing at once). `drop`: they are copies let go at the end of an Alt-drag, already where they stay: they turn
   * solid and press into the board. Does nothing with reduced motion.
   */
  land: (ids: string[], opts?: { soft?: boolean; drop?: boolean }) => void;
};

/** Browsers refuse canvases much larger than this. */
const MAX_EXPORT_SIDE = 14000;
const MAX_EXPORT_AREA = 120_000_000;

export type WheelMode = "auto" | "zoom" | "pan";

type Props = {
  elements: BoardElement[];
  api: BoardApi;
  peers: Peer[];
  canEdit: boolean;
  tool: Tool;
  setTool: (t: Tool) => void;
  selection: string[];
  setSelection: (ids: string[]) => void;
  camera: Camera;
  setCamera: (c: Camera | ((c: Camera) => Camera)) => void;
  penColor: string;
  /** Stroke width for the pen / highlighter in screen-independent board units. */
  penWidth?: number;
  /** Tip the pen tool draws with (the highlighter tool always uses the highlighter tip). */
  penTip?: PenTip;
  /** How much pen and highlighter strokes are smoothed (the saved line is the smoothed one). */
  penSmoothing?: Smoothing;
  /** A stylus's pressure changes the width of pen, pencil and fine liner strokes (mouse and touch draw evenly either way). */
  penPressure?: boolean;
  /** "precise" wipes only the ink under the eraser (splitting strokes); "stroke" removes whole strokes. */
  eraserMode?: "precise" | "stroke";
  /** A pen, highlighter or eraser stroke just started (the pen menu closes so it doesn't cover the drawing). */
  onDrawStart?: () => void;
  onOpenVideo?: (el: VideoElement) => void;
  /** A 3D model was double-clicked (or its 3D button pressed): open it to turn it. */
  onOpenModel?: (el: ModelElement) => void;
  onOpenDoc?: (id: string) => void;
  /** Opens a folder's panel (double-click), for viewers too. */
  onOpenFolder?: (id: string) => void;
  /** Opens a calendar's agenda (double-click), for viewers too. */
  onOpenCalendar?: (id: string) => void;
  /** Events from the Google calendar each board calendar shows, by calendar id. */
  googleEvents?: Map<string, GoogleEvent[]>;
  /** An element waiting to be put down: shown as a ghost under the pointer; a click calls onPlace. */
  placing?: BoardElement | null;
  /** Elements that go down with `placing` as one group (a swatch's caption), placed where they sit relative to it. */
  placingWith?: BoardElement[];
  /** `placing` keeps its own size instead of being sized to the zoom (so a material board's swatches all match). */
  placingKeepsSize?: boolean;
  /** Puts the picked item down centered at `at`, sized as its ghost (`el`) shows it. */
  onPlace?: (at: { x: number; y: number }, el: BoardElement, withEls: BoardElement[]) => void;
  onCancelPlace?: () => void;
  showAuthors?: boolean;
  /** A document was duplicated: copy its content to the new one. */
  onCopyDoc?: (fromId: string, toId: string) => void;
  /** This board's id, so a paste knows whether the items came from here. */
  boardId?: string;
  /** A document's body as plain data, for copying it to the clipboard. */
  readDoc?: (id: string) => DocNode[];
  /** Fills a pasted document's (empty) body. */
  writeDoc?: (id: string, body: DocNode[]) => void;
  /** What the scroll wheel does: auto (mouse zooms, trackpad pans), always zoom, or always pan. */
  wheelMode?: WheelMode;
  /** Wheel, key and button zooms glide to their target; off for people who asked for less motion. */
  smoothZoom?: boolean;
  /** The camera on every step of a live pan or zoom, before the board is re-rendered at it (for the zoom readout). */
  onLiveCamera?: (c: Camera) => void;
  /** A fast drag pan keeps gliding after it is let go and slows down to a stop (on unless turned off). */
  panGlide?: boolean;
  /** Connector style for new connectors. */
  connectorStyle?: ConnectorStyle;
  /** Architecture: board fallback scale, display unit, symbol being placed, calibrate callback. */
  boardScale?: BoardScale;
  unit?: Unit;
  placingSymbol?: string | null;
  onCalibrate?: (line: { x1: number; y1: number; x2: number; y2: number }) => void;
  /** Shape id for the "shape" tool (triangle, cylinder, …). */
  placingShape?: string;
  /** Fill and line colors the shape tools put new shapes down in. */
  shapeStyle?: ShapeStyle;
  /** Rows and columns (including the header row) of the table the table tool adds. */
  tableSize?: TableSize;
  onOpenEmbed?: (el: EmbedElement) => void;
  /** Call cards: who is in each card's call and what its buttons do, by card id. */
  callRooms?: Map<string, import("@/lib/board/callCard").CallRoom>;
  /** Double-click on a site map: go inside it to pan, zoom or restyle it. */
  onOpenSiteMap?: (el: ImageElement) => void;
  /** The cell last clicked in a table (outlined while the table is selected), and a click picking another one. */
  tableCell?: TablePick | null;
  onTableCell?: (cell: TablePick) => void;
  /** Opens a PDF item (or one of its laid-out pages) to read full screen; returns false when the element isn't one. */
  onOpenPdf?: (el: ImageElement) => boolean;
  /** The markup drawn in the PDF editor on the page an image shows, if any. */
  pdfMarksOf?: (el: ImageElement) => { marks: import("@/lib/board/pdfEdit").PdfMark[]; widthPt: number } | undefined;
  onComment: (p: { x: number; y: number }) => void;
  /** The screenshot tool picked a part of the board (board units). */
  onSnip?: (rect: R) => void;
  /** The part of the board a screenshot was just taken of and is being looked at before it is added: it stays outlined. */
  snipShown?: R | null;
  overlay?: React.ReactNode;
  /** Called when the user pans or zooms by hand (stops following someone). */
  onManualCamera?: () => void;
  /** While a vote is open, clicking an element casts a vote instead of selecting it. */
  onVote?: (id: string) => void;
  badges?: Map<string, { count: number; mine: number }>;
  hiddenIds?: Set<string>;
  /** Hide all chrome-like affordances (selection, transformer) e.g. while presenting. */
  presenting?: boolean;
  /** View settings from the board menu. */
  grid?: GridStyle;
  background?: string | null;
  showCursors?: boolean;
  /** How other people's cursors look (see PeerCursors). */
  cursorStyle?: CursorStyle;
  showConnectors?: boolean;
  showDimensions?: boolean;
  /** Performance level settings: zoom redraw rate, canvas resolution, how much is drawn off screen. */
  perf?: PerfProfile;
  /** Items the person puts on the board land with a small animation (off with reduced motion). */
  landMotion?: boolean;
};

/** Items coming down onto the board (see CanvasHandle.land), until they settle and are drawn with the rest again. */
type Landing = {
  key: number; start: number; units: (LandUnit & { grow: number })[];
  /** Copies set down at the end of an Alt-drag (copyDropPose) instead of items coming down from above (landPose). */
  drop?: boolean;
};
/** How long a landing's items are drawn moving, before they are drawn with the rest again. */
const landingMs = (l: Landing) => (l.drop ? COPY_DROP_MS : LAND_MS) + LAND_STAGGER_MS;
/** On a view that already draws more items than this, new ones appear in place and only the ripple plays: nothing extra to draw. */
const LAND_LIFT_MAX_DRAWN = 600;
/** An Alt-drag of more items than this pulls its copies off without the little animation. */
const PEEL_MAX = 60;
/** Props that make a group scale around the middle of `b` instead of the board's origin. */
const aroundCenter = (b: R) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2, offsetX: b.x + b.width / 2, offsetY: b.y + b.height / 2 });
let landSeq = 0;

const SHAPE_TOOLS: Partial<Record<Tool, ElementType>> = { rect: "rect", ellipse: "ellipse", diamond: "diamond", frame: "frame", shape: "shape", table: "table" };
/** Default cell size of a new table, in board pixels. */
const TABLE_CELL = { width: 160, height: 40 };
const TEXT_TYPES = new Set<ElementType>(["sticky", "rect", "ellipse", "diamond", "text", "frame", "cloud", "card", "topic", "shape"]);

type Gesture =
  | { kind: "pan"; startX: number; startY: number; cam: Camera }
  /**
   * A finger (or pen) holding a picked item's preview: it moves with the finger, kept at the same offset (dx, dy) from it.
   * Lifting leaves it there; a tap on it (no move) puts it down.
   */
  | { kind: "place"; dx: number; dy: number; sx: number; sy: number; moved: boolean }
  | { kind: "marquee"; x0: number; y0: number; x1: number; y1: number; additive: boolean; /** The screenshot tool's box, and the item under where it started. */ snip?: boolean; hit?: string }
  | { kind: "shape"; type: ElementType; x0: number; y0: number; x1: number; y1: number }
  /** A connector being drawn: each end is attached only when it is on a connection point or an outline (`connectorTarget`). */
  | { kind: "connector"; fromId?: string; fromSide?: ConnectorSide; toId?: string; toSide?: ConnectorSide; x0: number; y0: number; x1: number; y1: number }
  /** `pressures` (one per point) only while a stylus that reports pressure draws with a tip that uses it. */
  | { kind: "pen"; points: number[]; tip: PenTip; pressures?: number[] }
  /** Eraser drag: strokes it has touched so far (hidden at once, removed together on release). */
  | { kind: "erase"; ids: string[]; x: number; y: number; path: number[] }
  | { kind: "line"; purpose: "measure" | "wall" | "calibrate"; x0: number; y0: number; x1: number; y1: number }
  | { kind: "area"; points: number[]; cx: number; cy: number; wall?: boolean }
  /**
   * A line of a table being dragged: the line after column `index` (`axis` "col") or under row `index` ("row").
   * `shares` and `height` are what the table shows now; they are saved on release.
   */
  | { kind: "tableLine"; id: string; axis: "col" | "row"; index: number; start: number; shares: number[]; height: number; moved: boolean }
  /** Cells of a table being picked by dragging from cell (r, c). */
  | { kind: "cells"; id: string; r: number; c: number };

export const Canvas = forwardRef<CanvasHandle, Props>(function Canvas(props, ref) {
  const { elements: allElements, api, peers, canEdit, tool, setTool, selection, setSelection, camera, setCamera, penColor, onComment, overlay,
    onManualCamera, onVote, badges, hiddenIds, presenting, boardScale = null, unit = "m", placingSymbol, onCalibrate,
    placingShape = "triangle", tableSize = DEFAULT_TABLE_SIZE, onOpenEmbed, onOpenVideo, onOpenSiteMap } = props;
  // Items on a calendar's other months or weeks are put away: not drawn, picked or hit.
  const offDays = useMemo(() => hiddenByCalendars(allElements), [allElements]);
  const elements = useMemo(() => (offDays.size ? allElements.filter((e) => !offDays.has(e.id)) : allElements), [allElements, offDays]);
  const calendars = useMemo(() => elements.filter((e): e is CalendarElement => e.type === "calendar").sort((a, b) => a.z - b.z), [elements]);
  const dueOnDays = useMemo(() => (calendars.length ? dueByDay(elements) : undefined), [calendars.length, elements]);
  const gEventsByDay = useMemo(() => {
    const m = new Map<string, Map<string, GoogleEvent[]>>();
    if (!props.googleEvents?.size) return m;
    const ids = new Set(allElements.map((e) => e.id));
    props.googleEvents.forEach((list, id) => m.set(id, eventsByDay(list, (x) => ids.has(x))));
    return m;
  }, [props.googleEvents, allElements]);
  const wheelMode = props.wheelMode ?? "auto";
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const penTip: PenTip = tool === "highlighter" ? "highlighter" : props.penTip ?? "pen";
  const penWidth = props.penWidth ?? TIP_BY_ID[penTip].defaultWidth;
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  /**
   * The canvas node of an item, by id. Asking Konva (`stage.findOne("#id")`) walks every node on the board each time, and a
   * drag of many items asks for every one of them on every pointer move: on a big board that froze the page. Item nodes are
   * the direct children of the layers, so they are listed once and looked up from there; the list is dropped whenever React
   * has changed what is on the canvas.
   */
  const nodeIndex = useRef<Map<string, Konva.Node> | null>(null);
  useLayoutEffect(() => { nodeIndex.current = null; });
  const nodeOf = (id: string): Konva.Node | undefined => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    let m = nodeIndex.current;
    if (!m) {
      m = nodeIndex.current = new Map();
      for (const layer of stage.children) for (const n of layer.children) {
        const nid = n.attrs.id as string | undefined;
        if (nid && !m.has(nid)) m.set(nid, n);
      }
    }
    const hit = m.get(id);
    return hit && hit.attrs.id === id && hit.getStage() === stage ? hit : undefined;
  };
  /** Holds the in-place text editor, so a live zoom moves and scales it together with the canvas. */
  const editLayerRef = useRef<HTMLDivElement>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const [size, setSize] = useState({ width: 800, height: 600 });
  const [gesture, setGesture] = useState<Gesture | null>(null);
  /** With the screenshot tool: the item under the mouse (none over empty space); null while the mouse is off the board. */
  const [snipOver, setSnipOver] = useState<{ id: string | null } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const shiftDown = useRef(false);
  const [guides, setGuides] = useState<number[][]>([]);
  /** A table line under the mouse: the resize cursor shows while it is. */
  const [lineHover, setLineHover] = useState<"col" | "row" | null>(null);
  /** The table the mouse is over (its edge buttons show), and whether it is on one of those buttons. */
  const [tableHover, setTableHover] = useState<string | null>(null);
  const [edgeHover, setEdgeHover] = useState<string | null>(null);
  const dark = useDarkMode();
  const [shiftHeld, setShiftHeld] = useState(false);
  // New items keep the same size on screen whatever the zoom: zoomed out they are added bigger, zoomed in smaller.
  // At 100% they are their usual size. (Plan symbols keep their real-world size instead.)
  const zoomK = Math.min(20, Math.max(0.05, 1 / camera.scale));
  // Something wider or taller than most of the view (a big table on a phone) is shrunk to fit it.
  const fitZoom = <T extends BoardElement>(el: T): T => {
    const fit = Math.min(1, (0.8 * size.width) / (el.width * zoomK * camera.scale), (0.8 * size.height) / (el.height * zoomK * camera.scale));
    const k = zoomK * fit;
    if (Math.abs(k - 1) < 0.01) return el;
    el.width *= k;
    el.height *= k;
    if (el.fontSize) el.fontSize = Math.max(1, Math.round(el.fontSize * k));
    return el;
  };
  /** The shape a shape-tool drag puts down: the dragged box, or the default size centered on a plain click or tap. */
  const shapeFromDrag = (g: { type: ElementType; x0: number; y0: number; x1: number; y1: number }): BoardElement => {
    let r = normRect(g.x0, g.y0, g.x1, g.y1);
    const el = g.type === "table"
      ? makeElement("table", 0, 0, {
          width: tableSize.cols * TABLE_CELL.width, height: tableSize.rows * TABLE_CELL.height,
          cells: Array.from({ length: tableSize.rows }, () => Array(tableSize.cols).fill("")),
        } as Partial<BoardElement>)
      : makeElement(g.type, 0, 0);
    if (g.type === "cloud") Object.assign(el, { fill: "transparent", stroke: "#dc2626", fontSize: 16, text: "" });
    if (g.type === "shape") {
      (el as { shape?: string }).shape = placingShape;
      const size = SHAPE_BY_ID.get(placingShape)?.size;
      if (size) Object.assign(el, { width: size[0], height: size[1] });
    }
    if (props.shapeStyle && (g.type === "shape" || g.type === "rect" || g.type === "ellipse" || g.type === "diamond")) {
      Object.assign(el, { fill: props.shapeStyle.fill, stroke: props.shapeStyle.stroke });
    }
    fitZoom(el);
    if (r.width < 8 && r.height < 8) r = { x: g.x0 - el.width / 2, y: g.y0 - el.height / 2, width: el.width, height: el.height };
    Object.assign(el, r);
    return el;
  };
  // Ghost preview of what a click will put down: a picked sticker/doc, a shape, or the sticky, card, text or symbol tool.
  const [ghostPt, setGhostPt] = useState<{ x: number; y: number } | null>(null);
  const ghostFor = useMemo((): BoardElement | null => {
    if (!canEdit) return null;
    if (props.placing) {
      const el = props.placingKeepsSize ? { ...props.placing } : fitZoom({ ...props.placing });
      return { ...el, x: -el.width / 2, y: -el.height / 2 };
    }
    const shapeType = tool === "cloud" ? "cloud" : SHAPE_TOOLS[tool];
    if (shapeType) return shapeFromDrag({ type: shapeType, x0: 0, y0: 0, x1: 0, y1: 0 });
    if (tool === "sticky" || tool === "text" || tool === "card" || tool === "mindmap") {
      const el = makeElement(tool === "mindmap" ? "topic" : tool, 0, 0);
      if (tool !== "mindmap") fitZoom(el);
      return { ...el, x: -el.width / 2, y: -el.height / 2 };
    }
    if (tool === "symbol" && placingSymbol) {
      const def = SYMBOL_BY_ID.get(placingSymbol);
      if (!def) return null;
      const k = metersPerPxAt(elements, ghostPt ?? { x: 0, y: 0 }, boardScale);
      const pxPerM = k ? 1 / k : DEFAULT_PX_PER_METER;
      const w = def.size[0] * pxPerM, h = def.size[1] * pxPerM;
      return Object.assign(makeElement("symbol", -w / 2, -h / 2, { width: w, height: h, fill: "#ffffff", stroke: "#111827" }), { symbol: def.id });
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.placing, props.placingKeepsSize, props.shapeStyle, tool, placingSymbol, placingShape, tableSize, zoomK, size.width, size.height, canEdit, boardScale, elements.length]);
  // What goes down with a placed item, at the same scale and offset from it as when it was picked.
  const ghostWith = useMemo((): BoardElement[] => {
    const src = props.placing;
    if (!src || !ghostFor || !props.placingWith?.length) return [];
    const k = ghostFor.width / (src.width || 1);
    return props.placingWith.map((e) => ({
      ...e, x: ghostFor.x + (e.x - src.x) * k, y: ghostFor.y + (e.y - src.y) * k, width: e.width * k, height: e.height * k,
      ...(e.fontSize ? { fontSize: Math.max(1, Math.round(e.fontSize * k)) } : {}),
    }) as BoardElement);
  }, [props.placing, props.placingWith, ghostFor]);
  /** Whether board point `p` is on the preview (or within a fingertip of it). */
  const ghostHit = (p: { x: number; y: number }) => {
    if (!ghostFor || !ghostPt) return false;
    const pad = 16 / camera.scale;
    return [ghostFor, ...ghostWith].some((g) => p.x >= ghostPt.x + g.x - pad && p.x <= ghostPt.x + g.x + g.width + pad
      && p.y >= ghostPt.y + g.y - pad && p.y <= ghostPt.y + g.y + g.height + pad);
  };
  /** A finger put down beside a touch preview: if it lifts without panning, the preview moves to `p`. */
  const placeTap = useRef<{ sx: number; sy: number; p: { x: number; y: number } } | null>(null);
  // Touch screens have no hover: show a freshly picked item in the middle of the view so it is
  // visible before it is put down. A mouse shows it under the pointer as soon as it moves.
  const lastPointerType = useRef("mouse");
  useEffect(() => {
    const f = (e: PointerEvent) => { lastPointerType.current = e.pointerType; };
    window.addEventListener("pointerdown", f, true);
    return () => window.removeEventListener("pointerdown", f, true);
  }, []);
  /** The picked item is being placed by touch: its preview waits on the board instead of following a hover. */
  const [touchPlacing, setTouchPlacing] = useState(false);
  useEffect(() => {
    setTouchPlacing(!!props.placing && lastPointerType.current !== "mouse");
    if (!props.placing || lastPointerType.current === "mouse") return;
    const c = cameraRef.current;
    setGhostPt({ x: (size.width / 2 - c.x) / c.scale, y: (size.height / 2 - c.y) / c.scale });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.placing]);
  // Zooming or panning without moving the pointer (zoom buttons, keys, a pinch) keeps the ghost where it was on screen,
  // under the pointer, at the board's new zoom, so it always shows the size it will be put down at.
  const ghostCam = useRef(camera);
  useEffect(() => {
    const o = ghostCam.current;
    ghostCam.current = camera;
    if (o === camera || !ghostFor) return;
    setGhostPt((g) => {
      if (!g) return g;
      const sx = g.x * o.scale + o.x, sy = g.y * o.scale + o.y;
      return { x: (sx - camera.x) / camera.scale, y: (sy - camera.y) / camera.scale };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera]);
  /**
   * While the connector tool is active: the element under the pointer (`near`, its connection points are shown as a hint)
   * and what an end put down here would attach to (`id`, and `side` when it is on a connection point).
   */
  const [hover, setHover] = useState<{ near?: string; id?: string; side?: ConnectorSide } | null>(null);
  useEffect(() => { if (tool !== "connector") setHover(null); }, [tool]);
  /** Where a connector end at `p` attaches; holding Alt (Option) keeps it free. */
  const connectorEndAt = (p: { x: number; y: number }, alt: boolean, excludeId?: string) => {
    const t = connectorTarget(elements, p, camera.scale, excludeId);
    return alt ? { near: t.near?.id } : { near: t.near?.id, id: t.id, side: t.side };
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => { shiftDown.current = e.shiftKey; setShiftHeld(e.shiftKey); };
    window.addEventListener("keydown", f);
    window.addEventListener("keyup", f);
    return () => { window.removeEventListener("keydown", f); window.removeEventListener("keyup", f); };
  }, []);
  const dragState = useRef<{
    start: Map<string, { x: number; y: number }>; children: Map<string, string[]>;
    /** Set when the drag began with Alt (Option on a Mac) held: it drops a copy and leaves the originals where they were. */
    dup?: { src: BoardElement[]; picked: string[]; dropped: boolean };
  } | null>(null);
  /** Alt (Option) was held when the pointer went down: a drag that starts from here duplicates. */
  const altAtDown = useRef(false);
  /**
   * During an Alt-drag, the items being copied (connectors included): a still copy of them stays drawn where they started while
   * the dragged ones move, so it looks like the copy is being pulled off the original.
   */
  const [dupGhost, setDupGhost] = useState<Set<string> | null>(null);
  /** Where dragged items are right now, before the drop is saved; connectors attached to them are drawn from here. */
  const liveRef = useRef<Map<string, { x: number; y: number }> | null>(null);

  const byId = useMemo(() => new Map(elements.map((e) => [e.id, e])), [elements]);
  /** The selection as a set: every drawn item asks whether it is selected on every render. */
  const selected = useMemo(() => new Set(selection), [selection]);
  const editing = editingId ? byId.get(editingId) : undefined;
  /** While exporting, the rects whose items must be drawn even if they are off screen ("all": the whole board). */
  const [exportRects, setExportRects] = useState<R[] | "all" | null>(null);
  /** Items that must stay drawn while off screen: the children a frame drag is moving. */
  const [pinned, setPinned] = useState<Set<string> | null>(null);
  /** Items just put on the board that are landing (see CanvasHandle.land). */
  const [landings, setLandings] = useState<Landing[]>([]);
  /** The ones drawn coming down, on the layer above the board, until they settle. */
  const landingIds = useMemo(() => {
    const ids = new Set<string>();
    for (const l of landings) for (const u of l.units) u.ids.forEach((id) => ids.add(id));
    return ids;
  }, [landings]);

  // ── Sizing ────────────────────────────────────────────────────────────────
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { boxRectAt.current = null; setSize({ width: el.clientWidth, height: el.clientHeight }); });
    ro.observe(el);
    setSize({ width: el.clientWidth, height: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // Konva's selection box measures every selected item again each time any one of them changes. When many change in
  // one go (a drop, an undo, clearing the selection, someone else moving them) that is every item times every item, and
  // the board stood still for seconds. With more than a few items the box is measured once, after the last change, still
  // before the next frame is drawn.
  useEffect(() => {
    const tr = trRef.current;
    if (!tr) return;
    const update = tr.update;
    let queued = false;
    tr.update = function (this: Konva.Transformer) {
      if (this.nodes().length <= 8) { update.call(this); return; }
      if (queued) return;
      queued = true;
      queueMicrotask(() => { queued = false; if (this.getStage()) update.call(this); });
    };
    return () => { tr.update = update; };
  }, []);

  // ── Transformer follows selection ─────────────────────────────────────────
  useEffect(() => {
    const tr = trRef.current;
    const stage = stageRef.current;
    if (!tr || !stage) return;
    const nodes = selection
      .filter((id) => {
        const e = byId.get(id);
        // An item still landing gets its handles once it is on the board.
        return e && e.type !== "connector" && !e.locked && id !== editingId && !landingIds.has(id);
      })
      .map((id) => nodeOf(id))
      .filter(Boolean) as Konva.Node[];
    tr.nodes(canEdit && !presenting && !onVote ? nodes : []);
    tr.getLayer()?.batchDraw();
  }, [selection, byId, canEdit, editingId, presenting, onVote, landingIds]);

  const toWorld = useCallback(
    (sx: number, sy: number) => ({ x: (sx - camera.x) / camera.scale, y: (sy - camera.y) / camera.scale }),
    [camera],
  );
  const pointerWorld = () => {
    const p = stageRef.current?.getPointerPosition();
    return p ? toWorld(p.x, p.y) : null;
  };

  // ── Camera controls ───────────────────────────────────────────────────────

  // Zooming with the wheel, a trackpad pinch or two fingers doesn't redraw the board on every step: the canvas already drawn is
  // scaled on screen right away (like Miro does), and the board is redrawn sharp while zooming as often as the performance
  // level allows (on every frame, a few times a second, or only once the gesture stops).
  const perf = props.perf ?? PERF_PROFILES.balanced;
  const perfRef = useRef(perf);
  perfRef.current = perf;
  const onLiveCameraRef = useRef(props.onLiveCamera);
  onLiveCameraRef.current = props.onLiveCamera;
  const live = useRef<{ cam: Camera; idle: number; frame: number; lastDraw: number; ending: boolean } | null>(null);
  /** The camera the canvas pixels were last drawn at (they lag React's camera until Konva's next frame). */
  const drawnCam = useRef<Camera>(camera);
  /** The board layer skips its hit graph (what Konva reads to find the item under the pointer) while zooming; drawn once at the end. */
  const hitStale = useRef(false);
  const mainLayerRef = useRef<Konva.Layer>(null);
  /** Where each drawn item is, for leaving the ones outside the canvas out of a redraw (see boardDraw). */
  const cullBoxes = useRef<Map<string, CullBox> | null>(null);
  const textBoxes = useRef(new WeakMap<BoardElement, CullBox>());
  const showLive = useCallback(() => {
    const l = live.current, el = stageRef.current?.container(), box = containerRef.current;
    if (!el) return;
    // HTML pinned to the board (comment pins, reactions) is placed from these variables, so it moves with the scaled canvas
    // while staying the same size on screen.
    const cam = l?.cam ?? cameraRef.current;
    box?.style.setProperty("--cam-x", `${cssNum(cam.x)}px`);
    box?.style.setProperty("--cam-y", `${cssNum(cam.y)}px`);
    box?.style.setProperty("--cam-s", cssNum(cam.scale, 6));
    // The canvas is scaled from the camera it was drawn at; the text editor from the camera React placed it at.
    const place = (n: HTMLElement | null, base: Camera) => {
      if (!n) return;
      if (!l || sameCam(l.cam, base)) { n.style.transform = ""; n.style.transformOrigin = ""; return; }
      const k = l.cam.scale / base.scale;
      n.style.transformOrigin = "0 0";
      n.style.transform = `matrix(${k}, 0, 0, ${k}, ${l.cam.x - base.x * k}, ${l.cam.y - base.y * k})`;
    };
    place(el, drawnCam.current);
    place(editLayerRef.current, cameraRef.current);
    if (box && l) {
      const g = gridStep(l.cam.scale);
      box.style.backgroundSize = `${g}px ${g}px`;
      box.style.backgroundPosition = `${l.cam.x}px ${l.cam.y}px`;
    }
  }, []);
  const flushHit = useCallback(() => {
    if (!hitStale.current) return;
    // What Konva reads to find the item under the pointer is drawn when the browser has a free moment, so it doesn't land
    // on the frames right after a gesture (soon enough that a click straight after still hits the right item).
    const run = () => {
      if (live.current || !hitStale.current) return;
      hitStale.current = false;
      mainLayerRef.current?.drawHit();
    };
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(run, { timeout: 120 });
    else window.setTimeout(run, 30);
  }, []);
  /** The zoom gesture is over and the board is drawn at its camera: back to the plain canvas. */
  const endLive = useCallback(() => {
    const l = live.current;
    if (!l) return;
    window.clearTimeout(l.idle);
    cancelAnimationFrame(l.frame);
    live.current = null;
    showLive();
    flushHit();
  }, [showLive, flushHit]);
  /**
   * Panning and zooming don't re-render the board in React. The board was re-rendered on every frame of a pan, the whole
   * page with it, and on every sharp redraw of a zoom. Now the canvas already drawn is moved and scaled on screen at once,
   * and Konva itself moves the stage and draws the board layer again, as often as it can keep up. React catches up when
   * the view nears the edge of the items it keeps around the view, when the zoom has changed a lot (pictures swap between
   * their preview and the full file, hairlines are sized for the zoom), and once the gesture stops.
   */
  const liveDraw = useRef({ frame: 0, next: 0, lastZoom: 0 });
  const drawLive = useCallback(() => {
    if (liveDraw.current.frame) return;
    liveDraw.current.frame = requestAnimationFrame(() => {
      const ld = liveDraw.current;
      ld.frame = 0;
      const l = live.current, st = stageRef.current;
      if (!l || !st) return;
      const p = perfRef.current, now = performance.now();
      const zoomed = st.scaleX() !== l.cam.scale, moved = zoomed || st.x() !== l.cam.x || st.y() !== l.cam.y;
      // The lightest level draws a zoom sharp only once it stops; the others at their own pace.
      const wait = now < ld.next || (zoomed && now - ld.lastZoom < p.zoomRedrawMs);
      if (!moved || (zoomed && p.zoomRedrawMs === Infinity)) { showLive(); return; }
      if (wait) { showLive(); drawLive(); return; }
      // Drawn right here, not on Konva's next frame as moving the stage would ask for.
      const auto = Konva.autoDrawEnabled;
      Konva.autoDrawEnabled = false;
      try { st.setAttrs({ x: l.cam.x, y: l.cam.y, scaleX: l.cam.scale, scaleY: l.cam.scale }); } finally { Konva.autoDrawEnabled = auto; }
      const t0 = performance.now();
      // Each draw ends in showLive (see the layer's draw event), so the canvas is placed for the camera it now shows.
      for (const layer of st.getLayers()) layer.draw();
      // A board that takes long to draw is drawn less often (drawing at most a fifth of the time), so the moved canvas keeps
      // up with the fingers and only the edges coming into view fill in a moment later.
      const took = performance.now() - t0;
      ld.next = took > 6 ? t0 + took * 5 : 0;
      if (zoomed) ld.lastZoom = t0;
    });
  }, [showLive]);
  useEffect(() => () => cancelAnimationFrame(liveDraw.current.frame), []);
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const liveCamera = useCallback((u: (c: Camera) => Camera) => {
    let l = live.current;
    const cam = u(l?.cam ?? cameraRef.current);
    if (!l) l = live.current = { cam, idle: 0, frame: 0, lastDraw: performance.now(), ending: false };
    l.cam = cam;
    l.ending = false;
    onLiveCameraRef.current?.(cam);
    window.clearTimeout(l.idle);
    const draw = (end: boolean) => {
      const c = live.current;
      if (!c) return;
      c.lastDraw = performance.now();
      c.ending = end;
      // Nothing left to draw (the last sharp redraw was already at this camera).
      if (end && cameraRef.current === c.cam && sameCam(drawnCam.current, c.cam)) { endLive(); return; }
      setCamera(c.cam);
    };
    const p = perfRef.current;
    l.idle = window.setTimeout(() => draw(true), p.settleMs);
    // The canvas is placed, and drawn again if there's time, once per screen refresh, however many events came in.
    drawLive();
    const react = cameraRef.current, sz = sizeRef.current;
    if (cam.scale === react.scale) {
      // A pan: React only has to put in the items coming into view, before the pan goes past the ones already there.
      const ahead = Math.max(sz.width, sz.height) * p.margin * 0.5;
      if (Math.abs(cam.x - react.x) > ahead || Math.abs(cam.y - react.y) > ahead) draw(false);
      return;
    }
    if (p.zoomRedrawMs === Infinity || performance.now() - l.lastDraw < Math.max(120, p.zoomRedrawMs)) return;
    // A zoom: React is needed when the view reaches past the items it keeps around its own view, or the zoom doubled or halved.
    const k = cam.scale / react.scale, m = (Math.max(sz.width, sz.height) / react.scale) * p.margin * 0.75;
    const out = -cam.x / cam.scale < -react.x / react.scale - m || -cam.y / cam.scale < -react.y / react.scale - m
      || (sz.width - cam.x) / cam.scale > (sz.width - react.x) / react.scale + m || (sz.height - cam.y) / cam.scale > (sz.height - react.y) / react.scale + m;
    if (out || k > 2 || k < 0.5) draw(false);
  }, [setCamera, endLive, drawLive]);
  // ── Glide: a pan let go of while moving fast keeps going and slows down, like a puck on an air hockey table ──
  const panGlideRef = useRef(props.panGlide ?? true);
  panGlideRef.current = props.panGlide ?? true;
  /** Where the pointer (or the middle of two fingers) was lately while panning, in the board's box. */
  const panTrail = useRef<{ t: number; x: number; y: number; s?: number }[]>([]);
  const glide = useRef(0);
  /** A zoom on its way to where the wheel, a key or a button sent it, and a camera move in progress (animateTo). */
  const zoomAnim = useRef<{ frame: number; target: number; sx: number; sy: number; last: number } | null>(null);
  const camAnim = useRef(0);
  const stopZoomAnim = useCallback(() => { if (zoomAnim.current) { cancelAnimationFrame(zoomAnim.current.frame); zoomAnim.current = null; } }, []);
  const stopGlide = useCallback(() => {
    cancelAnimationFrame(glide.current); glide.current = 0;
    cancelAnimationFrame(camAnim.current); camAnim.current = 0;
  }, []);
  useEffect(() => stopZoomAnim, [stopZoomAnim]);
  useEffect(() => stopGlide, [stopGlide]);
  const trackPan = (x: number, y: number, scale?: number) => {
    const t = performance.now(), trail = panTrail.current;
    trail.push({ t, x, y, s: scale });
    while (trail.length > 2 && t - trail[0].t > 100) trail.shift();
  };
  const startGlide = useCallback(() => {
    const trail = panTrail.current;
    panTrail.current = [];
    stopGlide();
    if (!panGlideRef.current || trail.length < 2) return;
    const now = performance.now(), last = trail[trail.length - 1];
    // Held still before letting go: no glide.
    if (now - last.t > 50) return;
    const first = trail.find((p) => last.t - p.t <= 100) ?? trail[0];
    const dt = last.t - first.t;
    if (dt < 8) return;
    // Two fingers that were also pinching zoom, not pan: no glide.
    if (first.s && last.s && Math.abs(last.s / first.s - 1) > 0.03) return;
    let vx = (last.x - first.x) / dt, vy = (last.y - first.y) / dt; // px per ms
    const speed = Math.hypot(vx, vy);
    if (speed < 0.35) return;
    // Very fast flicks are capped, so a board can't fly away out of sight.
    const cap = 6;
    if (speed > cap) { vx *= cap / speed; vy *= cap / speed; }
    let prev = now;
    const step = (t: number) => {
      const ms = Math.min(50, t - prev);
      prev = t;
      // Friction: the speed halves about every 225 ms, so a flick glides for under a second.
      const k = Math.exp(-ms / 325);
      // The distance covered in this frame at a speed that falls off smoothly.
      const travel = 325 * (1 - k);
      liveCamera((c) => ({ ...c, x: c.x + vx * travel, y: c.y + vy * travel }));
      vx *= k; vy *= k;
      glide.current = Math.hypot(vx, vy) > 0.02 ? requestAnimationFrame(step) : 0;
    };
    glide.current = requestAnimationFrame(step);
  }, [liveCamera, stopGlide]);
  const startGlideRef = useRef(startGlide);
  startGlideRef.current = startGlide;
  const stopGlideRef = useRef(stopGlide);
  stopGlideRef.current = stopGlide;

  /** Pans by a distance on screen, without re-rendering the board (see liveCamera). */
  const livePan = useCallback((dx: number, dy: number) => liveCamera((c) => ({ ...c, x: c.x - dx, y: c.y - dy })), [liveCamera]);
  // React placed the text editor at the new camera: rescale it from there. The canvas follows when Konva draws (below).
  useLayoutEffect(() => {
    const l = live.current;
    if (!l) return;
    // A pan Konva already drew at this camera: React's render may not draw again, so nothing else would end it.
    if (l.ending && sameCam(l.cam, camera) && sameCam(drawnCam.current, camera)) endLive();
    else showLive();
  }, [camera, showLive, endLive]);
  // Each time the board layer is drawn, scale the canvas from the camera it now shows. Konva draws on the next frame, and
  // this runs in that same frame, so the picture never jumps. While zooming, the hit graph waits for the end.
  useEffect(() => {
    const layer = mainLayerRef.current;
    if (!layer) return;
    // Items around the view stay mounted, ready to scroll in, but only the ones on the canvas are drawn.
    const uncull = installCulling(layer, () => (trRef.current?.isTransforming() ? null : cullBoxes.current));
    if (stageRef.current) stageRef.current.attrs.lod = true;
    const origHit = layer.drawHit;
    layer.drawHit = function (this: Konva.Layer, ...a: Parameters<Konva.Layer["drawHit"]>) {
      if (live.current) { hitStale.current = true; return this; }
      return origHit.apply(this, a);
    } as Konva.Layer["drawHit"];
    const onDraw = () => {
      const st = layer.getStage();
      if (!st) return;
      drawnCam.current = { x: st.x(), y: st.y(), scale: st.scaleX() };
      const l = live.current;
      if (!l) return;
      if (l.ending && sameCam(l.cam, drawnCam.current)) endLive();
      else showLive();
    };
    layer.on("draw.live", onDraw);
    return () => { layer.off("draw.live"); layer.drawHit = origHit; uncull(); };
  }, [showLive, endLive]);
  useEffect(() => () => { if (live.current) { window.clearTimeout(live.current.idle); cancelAnimationFrame(live.current.frame); } }, []);
  // Canvas resolution: the device's own, or fewer pixels on lighter levels (a 2× tablet screen at 1× needs a quarter of the
  // memory and drawing work).
  const devicePixelRatio = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const pixelRatio = Math.max(1, Math.min(devicePixelRatio, perf.maxPixelRatio));
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    for (const layer of stage.getLayers()) {
      if (layer.getCanvas().getPixelRatio() === pixelRatio) continue;
      layer.getCanvas().setPixelRatio(pixelRatio);
      layer.batchDraw();
    }
  }, [pixelRatio]);
  /**
   * Where the board's box is on the page. Measured once per gesture: asking the browser on every wheel or finger event,
   * right after the last one moved the canvas, makes it lay the page out again each time.
   */
  const boxRectAt = useRef<DOMRect | null>(null);
  const boxRect = useCallback(() => {
    if (live.current && boxRectAt.current) return boxRectAt.current;
    return (boxRectAt.current = containerRef.current?.getBoundingClientRect() ?? null);
  }, []);
  const zoomLiveAround = useCallback((factor: number, sx: number, sy: number) => {
    liveCamera((c) => {
      const scale = clampScale(c.scale * factor);
      const wx = (sx - c.x) / c.scale, wy = (sy - c.y) / c.scale;
      return { scale, x: sx - wx * scale, y: sy - wy * scale };
    });
  }, [liveCamera]);
  // ── Smooth zoom: a wheel notch, a zoom key or a zoom button names where the zoom should end up, and the board glides
  // there in a few frames (like Figma and Miro) instead of jumping a whole step at once. More notches while it is still
  // moving push the target further. A trackpad pinch is not smoothed: it follows the fingers.
  const smoothRef = useRef(props.smoothZoom ?? true);
  smoothRef.current = props.smoothZoom ?? true;
  const zoomToward = useCallback((scale: number | ((target: number) => number), sx: number, sy: number) => {
    stopGlide();
    let z = zoomAnim.current;
    const cur = (live.current?.cam ?? cameraRef.current).scale;
    const from = z ? Math.exp(z.target) : cur;
    const to = clampScale(typeof scale === "function" ? scale(from) : scale);
    if (!smoothRef.current) { stopZoomAnim(); zoomLiveAround(to / cur, sx, sy); return; }
    if (!z) z = zoomAnim.current = { frame: 0, target: 0, sx, sy, last: -1 };
    z.target = Math.log(to); z.sx = sx; z.sy = sy;
    if (z.frame) return;
    const step = (t: number) => {
      const a = zoomAnim.current;
      if (!a) return;
      const ms = a.last < 0 ? 16 : Math.min(64, t - a.last);
      a.last = t;
      const left = a.target - Math.log((live.current?.cam ?? cameraRef.current).scale);
      const done = Math.abs(left) < 0.002;
      zoomLiveAround(Math.exp(done ? left : left * zoomEase(ms)), a.sx, a.sy);
      if (done) zoomAnim.current = null; else a.frame = requestAnimationFrame(step);
    };
    z.frame = requestAnimationFrame(step);
  }, [stopGlide, stopZoomAnim, zoomLiveAround]);
  const zoomAround = useCallback((factor: number, sx: number, sy: number) => zoomToward((t) => t * factor, sx, sy), [zoomToward]);
  /**
   * Moves the camera to `target` over `ms`, easing out, without re-rendering the board on the way (see liveCamera). The
   * point in the middle of the view travels in a straight line while the zoom changes evenly, so a move that also zooms
   * doesn't swing sideways.
   */
  const animateTo = useCallback((target: Camera, ms = 300) => {
    stopGlide(); stopZoomAnim();
    const from = live.current?.cam ?? cameraRef.current;
    if (!smoothRef.current || ms <= 0 || sameCam(from, target)) { if (live.current) liveCamera(() => target); else setCamera(target); return; }
    const sz = sizeRef.current, hw = sz.width / 2, hh = sz.height / 2;
    const c0 = { x: (hw - from.x) / from.scale, y: (hh - from.y) / from.scale }, c1 = { x: (hw - target.x) / target.scale, y: (hh - target.y) / target.scale };
    const l0 = Math.log(from.scale), l1 = Math.log(target.scale);
    let t0 = -1;
    const step = (t: number) => {
      if (t0 < 0) t0 = t - 16;
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      const scale = k === 1 ? target.scale : Math.exp(l0 + (l1 - l0) * e);
      const cam = k === 1 ? target : { scale, x: hw - (c0.x + (c1.x - c0.x) * e) * scale, y: hh - (c0.y + (c1.y - c0.y) * e) * scale };
      liveCamera(() => cam);
      camAnim.current = k < 1 ? requestAnimationFrame(step) : 0;
    };
    camAnim.current = requestAnimationFrame(step);
  }, [liveCamera, setCamera, stopGlide, stopZoomAnim]);

  /** A pointer's place in the board's box (which, unlike the canvas, never moves on screen mid-gesture). */
  const boxPoint = (ev: { clientX: number; clientY: number }) => {
    const r = boxRect();
    return { x: ev.clientX - (r?.left ?? 0), y: ev.clientY - (r?.top ?? 0) };
  };

  // Read the container directly: the size state lags one render behind on first mount.
  const liveSize = () => {
    const el = containerRef.current;
    return el && el.clientWidth ? { width: el.clientWidth, height: el.clientHeight } : size;
  };

  /** Shows the whole board. `animate` glides there (the button and the shortcut); opening a board jumps. */
  const fitContent = (animate = false) => {
    const size = liveSize();
    const go = (c: Camera) => (animate ? animateTo(c, 320) : setCamera(c));
    const b = unionRect(elements.map(bounds));
    if (!b) return go({ x: size.width / 2, y: size.height / 2, scale: 1 });
    // Leave room for the toolbar (left) and top bar, and for frame titles drawn above frames.
    const padX = 90, padTop = 100, padBottom = 70;
    const bb = { ...b, y: b.y - 30, height: b.height + 30 };
    const scale = clampScale(Math.min((size.width - padX * 2) / Math.max(bb.width, 1), (size.height - padTop - padBottom) / Math.max(bb.height, 1), 1.5));
    go({ scale, x: size.width / 2 - (bb.x + bb.width / 2) * scale, y: padTop + (size.height - padTop - padBottom) / 2 - (bb.y + bb.height / 2) * scale });
  };
  const viewKeys = useRef({ zoomAround, zoomToward, fitContent });
  viewKeys.current = { zoomAround, zoomToward, fitContent };

  // ── Landing ───────────────────────────────────────────────────────────────
  // Items the person puts on the board come down onto it. While they do, they are drawn on the light layer above the
  // board, so each frame redraws only them; the board itself is drawn again once, when they settle. The ripple and
  // sparkles are HTML that keeps to itself (LandSpots), so they never re-render or redraw the board. A view that is
  // already heavy to draw gets only those.
  const overlayLayerRef = useRef<Konva.Layer>(null);
  const landNodes = useRef(new Map<string, { group?: Konva.Group | null; shadow?: Konva.Shape | null }>());
  const landMotion = props.landMotion !== false;
  const landMotionRef = useRef(landMotion);
  landMotionRef.current = landMotion;
  const land = useCallback((ids: string[], opts?: { soft?: boolean; drop?: boolean }) => {
    if (!landMotionRef.current || !ids.length || document.hidden) return;
    const cam = live.current?.cam ?? cameraRef.current, box = containerRef.current;
    const els = ids.map((id) => api.get(id)).filter((e): e is BoardElement => !!e && Number.isFinite(e.x) && Number.isFinite(e.y));
    // Lighter performance levels draw fewer items moving.
    const max = perfRef.current.zoomRedrawMs > 100 ? 12 : 40;
    const heavy = drawnCount.current > LAND_LIFT_MAX_DRAWN;
    const w = box?.clientWidth ?? 0, h = box?.clientHeight ?? 0;
    const onScreen = (b: R) => (b.x + b.width) * cam.scale + cam.x > 0 && b.x * cam.scale + cam.x < w && (b.y + b.height) * cam.scale + cam.y > 0 && b.y * cam.scale + cam.y < h;
    const units = landUnits(
      els.map((e) => ({ id: e.id, type: e.type, groupId: e.groupId, box: e.type === "connector" ? { x: e.x, y: e.y, width: 0, height: 0 } : bounds(e) })).filter((it) => it.type !== "connector" || els.length > 1),
      max, (it) => heavy || !!opts?.soft || it.type === "video" || !!els.find((e) => e.id === it.id)?.rotation,
    ).filter((u) => u.box.width > 0 && u.box.height > 0 && onScreen(u.box))
      .map((u) => ({ ...u, grow: landGrow(Math.max(u.box.width, u.box.height) * cam.scale) }));
    if (!units.length) return;
    if (opts?.drop) {
      // Copies let go together were dragged as one piece: one ripple goes around all of them.
      const x0 = Math.min(...units.map((u) => u.box.x)), y0 = Math.min(...units.map((u) => u.box.y));
      const all = { x: x0, y: y0, width: Math.max(...units.map((u) => u.box.x + u.box.width)) - x0, height: Math.max(...units.map((u) => u.box.y + u.box.height)) - y0 };
      spotsRef.current?.add([{ box: all, oval: units.length === 1 && units[0].oval, delay: 0 }], cam.scale);
    } else spotsRef.current?.add(units.map((u) => ({ box: u.box, oval: u.oval, delay: u.lifted ? u.delay + LAND_MS * LAND_IMPACT : 0 })), cam.scale);
    const lifted = units.filter((u) => u.lifted);
    if (lifted.length) setLandings((ls) => [...ls, { key: ++landSeq, start: performance.now(), units: lifted, drop: opts?.drop }]);
  }, [api]);
  const spotsRef = useRef<LandSpotsHandle>(null);
  const drawnCount = useRef(0);
  const landingsRef = useRef(landings);
  landingsRef.current = landings;
  const landing = landings.length > 0;
  useEffect(() => {
    if (!landing) return;
    let raf = 0;
    const tick = () => {
      const now = performance.now();
      let settle = false;
      for (const l of landingsRef.current) {
        const t = now - l.start;
        l.units.forEach((u, i) => {
          const n = landNodes.current.get(`${l.key}-${i}`);
          if (!n?.group) return;
          const pose = l.drop ? copyDropPose((t - u.delay) / COPY_DROP_MS, u.grow, GHOST_OPACITY) : landPose((t - u.delay) / LAND_MS, u.grow);
          n.group.setAttrs({ scaleX: pose.scale, scaleY: pose.scale, opacity: pose.opacity });
          n.shadow?.setAttrs({ lift: pose.lift, strength: pose.shadow, k: pose.scale });
        });
        if (t >= landingMs(l)) settle = true;
      }
      overlayLayerRef.current?.batchDraw();
      if (settle) setLandings((ls) => ls.filter((l) => now - l.start < landingMs(l)));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [landing]);

  // ── Selecting ─────────────────────────────────────────────────────────────
  // What gets selected is answered with an outline that closes onto it (see selectPulse). The outlines are plain Konva
  // shapes on the light layer above the board, added and removed here without a render, so selecting redraws nothing of
  // the board itself. Each one follows its item, which can be dragged while it plays.
  const pulseGroupRef = useRef<Konva.Group>(null);
  const pulses = useRef<{ shape: Konva.Shape; node?: Konva.Node; start: number }[]>([]);
  const pulseAnim = useRef<Konva.Animation | null>(null);
  const prevSelection = useRef(selection);
  const darkRef = useRef(dark);
  darkRef.current = dark;
  useEffect(() => {
    const fresh = newlySelected(prevSelection.current, selection);
    prevSelection.current = selection;
    const stage = stageRef.current, group = pulseGroupRef.current;
    if (!fresh.length || !stage || !group || !landMotionRef.current || presenting || document.hidden) return;
    const units = pulseUnits(fresh.map((id) => byId.get(id))
      // An item that is still landing, or being typed in, has its own motion or none.
      .filter((e): e is BoardElement => !!e && e.type !== "connector" && e.id !== editingId && !landingIds.has(e.id))
      .map((e) => ({ id: e.id, box: bounds(e), rotation: e.rotation })));
    if (!units.length) return;
    const now = performance.now();
    for (const u of units) {
      const shape = new Konva.Shape({ listening: false, perfectDrawEnabled: false, x: u.box.x, y: u.box.y, rotation: u.rotation,
        w: u.box.width, h: u.box.height, p: 0, dark: darkRef.current, sceneFunc: selectPulseScene });
      group.add(shape);
      pulses.current.push({ shape, node: u.id ? nodeOf(u.id) ?? undefined : undefined, start: now + u.delay });
    }
    pulseAnim.current ??= new Konva.Animation(() => {
      const t = performance.now();
      pulses.current = pulses.current.filter((pl) => {
        const p = (t - pl.start) / SELECT_PULSE_MS;
        if (p >= 1) { pl.shape.destroy(); return false; }
        if (pl.node?.getStage()) pl.shape.setAttrs({ x: pl.node.x(), y: pl.node.y(), rotation: pl.node.rotation() });
        pl.shape.setAttr("p", p);
        return true;
      });
      if (!pulses.current.length) pulseAnim.current?.stop();
    }, group.getLayer());
    if (!pulseAnim.current.isRunning()) pulseAnim.current.start();
  }, [selection]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => {
    pulseAnim.current?.stop();
    pulseAnim.current = null;
    pulses.current.forEach((pl) => pl.shape.destroy());
    pulses.current = [];
  }, []);

  const startEditRef = useRef<(id: string) => void>(() => {});
  const placeHereRef = useRef<() => void>(() => {});
  placeHereRef.current = () => {
    if (!props.placing || !ghostFor || !canEdit) return;
    const c = cameraRef.current;
    const p = ghostPt ?? { x: (size.width / 2 - c.x) / c.scale, y: (size.height / 2 - c.y) / c.scale };
    props.onPlace?.(p, ghostFor, ghostWith);
  };
  useImperativeHandle(ref, () => ({
    edit: (id) => startEditRef.current(id),
    land,
    zoomBy: (f) => zoomAround(f, size.width / 2, size.height / 2),
    zoomTo: (s) => zoomToward(s, size.width / 2, size.height / 2),
    fitContent,
    animateTo,
    cameraFor: (r, pad = 60) => {
      const size = liveSize();
      const scale = clampScale(Math.min((size.width - pad * 2) / Math.max(r.width, 1), (size.height - pad * 2) / Math.max(r.height, 1)));
      return { scale, x: size.width / 2 - (r.x + r.width / 2) * scale, y: size.height / 2 - (r.y + r.height / 2) * scale };
    },
    size: () => liveSize(),
    viewportCenter: () => { const size = liveSize(); return toWorld(size.width / 2, size.height / 2); },
    placeHere: () => placeHereRef.current(),
    reveal: (r, rightInset = 0) => {
      const size = liveSize();
      const padX = 90, padTop = 100, padBottom = 70;
      const area = { left: padX, top: padTop, right: size.width - rightInset - 24, bottom: size.height - padBottom };
      const bb = { ...r, y: r.y - 30, height: r.height + 30 };
      const sx = bb.x * camera.scale + camera.x, sy = bb.y * camera.scale + camera.y;
      if (sx >= area.left && sy >= area.top && sx + bb.width * camera.scale <= area.right && sy + bb.height * camera.scale <= area.bottom) return;
      const w = Math.max(area.right - area.left, 100), h = Math.max(area.bottom - area.top, 100);
      const scale = clampScale(Math.min(camera.scale, w / Math.max(bb.width, 1), h / Math.max(bb.height, 1)));
      setCamera({ scale, x: area.left + w / 2 - (bb.x + bb.width / 2) * scale, y: area.top + h / 2 - (bb.y + bb.height / 2) * scale });
    },
    exportImage: (opts) => {
      const stage = stageRef.current;
      const all = unionRect(elements.map(bounds));
      const rect = opts?.rect ?? (all ? { x: all.x - 40, y: all.y - 70, width: all.width + 80, height: all.height + 110 } : null);
      if (!stage || !rect || rect.width <= 0 || rect.height <= 0) return null;
      const prevNodes = trRef.current?.nodes() ?? [];
      trRef.current?.nodes([]);
      let ppu = opts?.pixelsPerUnit ?? 2;
      ppu = Math.min(ppu, MAX_EXPORT_SIDE / rect.width, MAX_EXPORT_SIDE / rect.height, Math.sqrt(MAX_EXPORT_AREA / (rect.width * rect.height)));
      const s = camera.scale;
      // Frame titles grow on a zoomed-out board; a picture of the board has them at their own size.
      const titles = stage.find<Konva.Text>(".outside").map((t) => ({ t, y: t.y(), fontSize: t.fontSize() }));
      for (const { t, y, fontSize } of titles) { t.y(y * FRAME_TITLE_SIZE / fontSize); t.fontSize(FRAME_TITLE_SIZE); }
      try {
        const url = withFullDetail(() => stage.toDataURL({
          x: rect.x * s + camera.x, y: rect.y * s + camera.y, width: rect.width * s, height: rect.height * s,
          pixelRatio: ppu / s, mimeType: opts?.type ?? "image/png", quality: 0.92,
        }));
        return { url, rect };
      } finally {
        for (const { t, y, fontSize } of titles) { t.y(y); t.fontSize(fontSize); }
        trRef.current?.nodes(prevNodes);
      }
    },
    prepareExport: async (rects) => {
      const want = rects === null || rects.some((r) => !r) ? null : (rects as R[]);
      const inside = want ? elements.filter((e) => e.type !== "connector" && want.some((r) => intersects(r, worldBox(e, byId)))) : elements;
      // Load the pictures first, so they are drawn as soon as their nodes mount.
      const srcs = new Set<string>();
      for (const e of inside) {
        if (e.type === "image") srcs.add((e as ImageElement).src);
        else if (e.type === "gen") { const p = shownPicture(e as GenElement); if (p) srcs.add(p.src); }
        else if (e.type === "sticker" && (e as StickerElement).sticker) { const u = stickerUrl((e as StickerElement).sticker!); if (u) srcs.add(u); }
      }
      await Promise.all([...srcs].map((src) => Promise.race([loadImage(src), new Promise((r) => setTimeout(r, 15000))])));
      setExportRects(want ?? "all");
      // Let React and Konva draw the newly mounted nodes.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    },
    endExport: () => setExportRects(null),
  }), [zoomAround, zoomToward, animateTo, size, camera, elements, setCamera, toWorld, byId, land]);

  const onWheel = (e: KonvaEventObject<WheelEvent>) => wheel(e.evt);
  const wheelKind = useRef(createWheelClassifier()).current;
  const wheel = (ev: WheelEvent) => {
    ev.preventDefault();
    // The point under the pointer on screen (the canvas may be scaled on screen mid-zoom, so not Konva's pointer position).
    const box = boxRect();
    if (!box) return;
    onManualCamera?.();
    const sx = ev.clientX - box.left, sy = ev.clientY - box.top;
    // Pinch on a trackpad arrives as ctrl+wheel. Otherwise the setting decides: "auto" zooms with a mouse wheel and pans
    // with two fingers on a trackpad. The device is worked out once per run of events (see lib/board/wheel), so a fast
    // swipe never turns into a zoom halfway.
    const mouseWheel = wheelKind({ deltaX: ev.deltaX, deltaY: ev.deltaY, deltaMode: ev.deltaMode, wheelDeltaY: (ev as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY, timeStamp: ev.timeStamp }) === "mouse";
    const zoom = ev.ctrlKey || ev.metaKey || (!ev.shiftKey && (wheelMode === "zoom" || (wheelMode === "auto" && mouseWheel)));
    if (zoom) {
      const dy = ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaMode === 2 ? ev.deltaY * 400 : ev.deltaY;
      // A pinch zooms about twice as far as the fingers move, and follows them exactly.
      if (ev.ctrlKey && !mouseWheel) { stopGlide(); stopZoomAnim(); zoomLiveAround(Math.exp(-Math.max(-300, Math.min(300, dy)) * 0.02), sx, sy); return; }
      // A wheel notch zooms about 1.4×, whatever the system reports for it (100 on Windows, a few pixels that grow with
      // speed on a Mac), and glides there.
      const notch = mouseWheel && ev.deltaMode === 0 && Math.abs(dy) < 100 ? Math.sign(dy) * Math.max(Math.abs(dy), 50) : dy;
      const f = Math.exp(-Math.max(-300, Math.min(300, notch)) * 0.0034);
      if (mouseWheel) zoomToward((t) => t * f, sx, sy); else { stopGlide(); stopZoomAnim(); zoomLiveAround(f, sx, sy); }
    } else {
      stopGlide(); stopZoomAnim();
      // Lines (Firefox's mouse wheel) and pages in pixels, as for zooming. Shift turns a mouse wheel's scroll sideways.
      const px = ev.deltaMode === 1 ? 33 : ev.deltaMode === 2 ? 400 : 1;
      let dx = ev.deltaX * px, dy = ev.deltaY * px;
      if (ev.shiftKey && !dx) { dx = dy; dy = 0; }
      livePan(dx, dy);
    }
  };

  // The text editor sits above the canvas, so wheel and pinch over it would never reach the stage: zoom and pan from there too.
  const wheelRef = useRef(wheel);
  wheelRef.current = wheel;
  useEffect(() => {
    const el = editLayerRef.current;
    if (!el) return;
    const f = (e: WheelEvent) => wheelRef.current(e);
    el.addEventListener("wheel", f, { passive: false });
    return () => el.removeEventListener("wheel", f);
  }, []);

  // ── Touch: two-finger pinch to zoom and pan (iPad, touch screens); Safari trackpad pinch ──
  const pinch = useRef<{ pts: Map<number, { x: number; y: number }>; start?: { d: number; mx: number; my: number; cam: Camera } }>({ pts: new Map() });
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const local = (e: PointerEvent) => { const r = boxRect() ?? el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const begin = () => {
      const [a, b] = [...pinch.current.pts.values()];
      pinch.current.start = { d: Math.hypot(b.x - a.x, b.y - a.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, cam: live.current?.cam ?? cameraRef.current };
      setGesture(null);
      placeTap.current = null;
      cancelItemGestures.current();
      onManualCamera?.();
      stopGlideRef.current(); stopZoomAnim();
      panTrail.current = [];
    };
    const down = (e: PointerEvent) => {
      stopGlideRef.current(); stopZoomAnim();
      // A press right after a gesture, before the idle moment that redraws what Konva picks items from: draw it now.
      if (!live.current && hitStale.current) { hitStale.current = false; mainLayerRef.current?.drawHit(); }
      if (e.pointerType !== "touch") return;
      // Fingers on a viewer opened over the board (a 3D model) turn and zoom that, not the board.
      if ((e.target as Element | null)?.closest?.("[data-own-gestures]")) return;
      pinch.current.pts.set(e.pointerId, local(e));
      if (pinch.current.pts.size === 2) begin();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "touch" || !pinch.current.pts.has(e.pointerId)) return;
      pinch.current.pts.set(e.pointerId, local(e));
      const st = pinch.current.start;
      if (!st || pinch.current.pts.size < 2) return;
      e.stopPropagation();
      // Konva picks up an item under either finger from its own touch events, which no pointer listener can stop: drop them here.
      cancelItemGestures.current();
      const [a, b] = [...pinch.current.pts.values()];
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const scale = clampScale(st.cam.scale * (d / st.d));
      const wx = (st.mx - st.cam.x) / st.cam.scale, wy = (st.my - st.cam.y) / st.cam.scale;
      liveCamera(() => ({ scale, x: mx - wx * scale, y: my - wy * scale }));
      trackPan(mx, my, d);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      pinch.current.pts.delete(e.pointerId);
      if (pinch.current.pts.size < 2 && pinch.current.start) {
        pinch.current.start = undefined;
        cancelItemGestures.current();
        // Swallow the leftover finger so it doesn't start a selection.
        pinch.current.pts.clear();
        pinchEnded.current = performance.now();
        // Two fingers flicked across the board glide on, like a drag pan.
        startGlideRef.current();
      }
    };
    // Safari on a Mac sends trackpad pinches as gesture events instead of ctrl+wheel.
    let gScale = 1;
    const gStart = (e: Event) => { e.preventDefault(); gScale = 1; stopGlideRef.current(); stopZoomAnim(); };
    const gChange = (e: Event) => {
      e.preventDefault();
      const ge = e as Event & { scale: number; clientX: number; clientY: number };
      const r = boxRect() ?? el.getBoundingClientRect();
      zoomLiveAround(Math.pow(ge.scale / gScale, 2), ge.clientX - r.left, ge.clientY - r.top); // twice the fingers, like a trackpad pinch
      gScale = ge.scale;
    };
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("pointermove", move, true);
    el.addEventListener("pointerup", up, true);
    el.addEventListener("pointercancel", up, true);
    el.addEventListener("gesturestart", gStart);
    el.addEventListener("gesturechange", gChange);
    return () => {
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("pointermove", move, true);
      el.removeEventListener("pointerup", up, true);
      el.removeEventListener("pointercancel", up, true);
      el.removeEventListener("gesturestart", gStart);
      el.removeEventListener("gesturechange", gChange);
    };
  }, [liveCamera, zoomLiveAround, onManualCamera, boxRect, stopZoomAnim]);
  const pinchEnded = useRef(0);
  /** Set while a pinch cancels an item drag or resize: the drag/transform end handlers put the items back instead of saving. */
  const cancellingItems = useRef(false);
  /**
   * A second finger turns the touch into a pinch: an item the first finger was dragging, resizing or about to pick up
   * goes back to where it was and stays there while the board zooms.
   */
  const cancelItemGestures = useRef(() => {});
  cancelItemGestures.current = () => {
    const tr = trRef.current;
    if (!DD._dragElements.size && !tr?.isTransforming()) return;
    cancellingItems.current = true;
    try {
      if (tr?.isTransforming()) tr.stopTransform();
      DD._dragElements.forEach((elem, key) => {
        if (elem.dragStatus === "dragging") elem.node.stopDrag();
        DD._dragElements.delete(key);
      });
    } finally {
      cancellingItems.current = false;
    }
  };
  const lastAreaDown = useRef<{ x: number; y: number; t: number } | null>(null);
  const pinching = () => !!pinch.current.start || performance.now() - pinchEnded.current < 150;

  // ── Keyboard ─────────────────────────────────────────────────────────────
  useEffect(() => {
    const isTyping = () => {
      const a = document.activeElement;
      return a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || (a as HTMLElement | null)?.isContentEditable;
    };
    const down = (e: KeyboardEvent) => {
      if (isTyping()) return;
      const mod = e.metaKey || e.ctrlKey;
      if (e.code === "Space") { setSpaceDown(true); e.preventDefault(); return; }
      // Zoom from the keyboard: Ctrl/Cmd with + and −, Ctrl/Cmd+0 for 100%, Shift+1 to see the whole board.
      const vk = viewKeys.current, mid = sizeRef.current;
      if (mod && !e.altKey && (e.key === "=" || e.key === "+")) { e.preventDefault(); vk.zoomAround(1.25, mid.width / 2, mid.height / 2); return; }
      if (mod && !e.altKey && (e.key === "-" || e.key === "_")) { e.preventDefault(); vk.zoomAround(1 / 1.25, mid.width / 2, mid.height / 2); return; }
      if (mod && !e.altKey && e.key === "0") { e.preventDefault(); vk.zoomToward(1, mid.width / 2, mid.height / 2); return; }
      if (e.shiftKey && !mod && !e.altKey && e.code === "Digit1") { e.preventDefault(); vk.fitContent(true); return; }
      if (e.key === "Escape") { props.onCancelPlace?.(); setGesture(null); setSelection([]); setTool("select"); return; }
      if (e.key === "Enter" && finishAreaRef.current()) return;
      if (mod && e.key.toLowerCase() === "a") {
        e.preventDefault();
        // With cells of a table picked, all of its cells; otherwise everything on the board.
        const picked = cellPick();
        if (picked) props.onTableCell?.({ id: picked.t.id, r: 0, c: 0, r2: picked.t.cells.length - 1, c2: (picked.t.cells[0]?.length ?? 1) - 1 });
        else setSelection(elements.map((x) => x.id));
        return;
      }
      if (!canEdit) return;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) api.redo(); else api.undo(); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); api.redo(); return; }
      if ((e.key === "Tab" || e.key === "Enter") && selection.length === 1 && byId.get(selection[0])?.type === "topic") {
        e.preventDefault();
        addTopic(byId.get(selection[0]) as TopicElement, e.key === "Tab" ? "child" : "sibling");
        return;
      }
      // With cells of a table picked, the keys work on them: styles, Delete to empty them, arrows to move the pick
      // (Shift to stretch it) and Enter to type in the first one.
      const cells = cellPick();
      const cellStyleKey = cells && textStyleKey(e);
      if (cells && cellStyleKey) {
        e.preventDefault();
        api.update(cells.t.id, { cellStyles: withCellStyles(cells.t, cells.range, toggleCellStyle(cells.t, cells.range, cellStyleKey)) ?? null } as unknown as Partial<BoardElement>);
        return;
      }
      if (cells && (e.key === "Delete" || e.key === "Backspace")) {
        e.preventDefault();
        const next = clearCells(cells.t.cells, cells.range);
        if (next.some((row, r) => row.some((v, c) => v !== cells.t.cells[r][c]))) api.update(cells.t.id, { cells: next } as Partial<BoardElement>);
        return;
      }
      if (cells && e.key.startsWith("Arrow") && !mod && !e.altKey) {
        e.preventDefault();
        props.onTableCell?.(movePick(cells.pick, e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0, e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0, e.shiftKey, cells.t));
        return;
      }
      if (cells && e.key === "Enter" && !mod && !cells.t.rotation) { e.preventDefault(); setEditingCell([cells.pick.r, cells.pick.c]); setEditingId(cells.t.id); return; }
      const styleKey = textStyleKey(e);
      if (styleKey) {
        const texts = selection.map((id) => byId.get(id)).filter((x): x is BoardElement => !!x && !x.locked && STYLED_TEXT_TYPES.includes(x.type));
        if (texts.length) { e.preventDefault(); const patch = toggleTextStyle(texts, styleKey); api.updateMany(texts.map((x) => ({ id: x.id, patch }))); return; }
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selection.length) { e.preventDefault(); api.remove(selection); setSelection([]); return; }
      if (mod && e.key.toLowerCase() === "g" && selection.length) {
        e.preventDefault();
        const gid = e.shiftKey || selection.length < 2 ? undefined : makeGroupId();
        api.updateMany(selection.map((id) => ({ id, patch: { groupId: gid } })));
        return;
      }
      // Copy and paste go through the system clipboard events below, so a copy from another app wins.
      if (mod && e.key.toLowerCase() === "d") {
        const src = selection.map((id) => byId.get(id)!).filter(Boolean);
        if (!src.length) return;
        e.preventDefault();
        const copies = copyItems(src, 24, 24);
        src.forEach((s, i) => { if (s.type === "doc") props.onCopyDoc?.(s.id, copies[i].id); });
        api.add(copies);
        land(copies.map((c) => c.id));
        setSelection(copies.map((c) => c.id));
        return;
      }
      if (e.key.startsWith("Arrow") && !(e.altKey && e.shiftKey) && selection.length) {
        e.preventDefault();
        const d = e.shiftKey ? 20 : 2;
        const dx = e.key === "ArrowLeft" ? -d : e.key === "ArrowRight" ? d : 0;
        const dy = e.key === "ArrowUp" ? -d : e.key === "ArrowDown" ? d : 0;
        api.updateMany(selection.map((id) => byId.get(id)).filter((x): x is BoardElement => !!x && x.type !== "connector")
          .map((x) => ({ id: x.id, patch: { x: x.x + dx, y: x.y + dy } })));
        return;
      }
      if (mod || e.altKey) return;
      const shortcuts: Record<string, Tool> = {
        v: "select", h: "hand", n: "sticky", t: "text", r: "rect", o: "ellipse", l: "connector", p: "pen", f: "frame", c: "comment", e: "eraser",
        m: "measure", a: "area", w: "wall", k: "calibrate", q: "cloud", i: "highlighter", g: "mindmap", d: "card",
      };
      const t = shortcuts[e.key.toLowerCase()];
      if (t) setTool(t);
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") setSpaceDown(false); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, [api, byId, canEdit, elements, selection, setSelection, setTool]);

  // Copy and cut put the items on the system clipboard, so they paste on this board or any other, in any tab.
  const pasteRun = useRef({ key: "", n: 0 });
  useEffect(() => {
    const typing = () => {
      const a = document.activeElement;
      return a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || (a as HTMLElement | null)?.isContentEditable;
    };
    const onCopy = (e: ClipboardEvent) => {
      if (typing() || !selection.length || !e.clipboardData) return;
      // Picked cells of a table are what is copied (as text a spreadsheet takes too); cutting empties them.
      const cells = cellPick();
      if (cells) {
        const clip = copyCells(cells.t, cells.range);
        e.preventDefault();
        // Other apps get what the cells show (an equation's result); a paste into a table gets the equations themselves.
        e.clipboardData.setData("text/plain", cellsToText(copyCells({ ...cells.t, cells: shownCells(cells.t.cells) }, cells.range).cells));
        // Cells that are cut keep naming the same cells where they land; copies name them as far away as before.
        if (e.type === "cut") delete clip.at;
        e.clipboardData.setData(CELLS_CLIP, JSON.stringify(clip));
        if (e.type === "cut") api.update(cells.t.id, { cells: clearCells(cells.t.cells, cells.range) } as Partial<BoardElement>);
        return;
      }
      const src = itemsToCopy(selection, elements);
      if (!src.length) return;
      const docs: Clip["docs"] = {};
      for (const s of src) if (s.type === "doc" && props.readDoc) docs[s.id] = props.readDoc(s.id);
      e.preventDefault();
      writeClip(e.clipboardData, { v: 1, board: props.boardId ?? "", elements: src, docs });
      pasteRun.current = { key: "", n: 0 };
      if (e.type === "cut" && canEdit) {
        api.remove(src.map((x) => x.id));
        setSelection([]);
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      if (typing() || !canEdit || !e.clipboardData) return;
      const clip = readClip(e.clipboardData);
      // With cells of a table picked, copied cells or text from a spreadsheet go into them, from the block's top left cell.
      const cells = cellPick();
      if (cells) {
        const own = readCellsClip(e.clipboardData.getData(CELLS_CLIP)), text = e.clipboardData.getData("text/plain");
        const grid = own ?? (!clip && text ? { cells: textToCells(text) } : null);
        if (grid) {
          e.preventDefault();
          e.stopImmediatePropagation();
          const { range, ...next } = pasteCells(cells.t, cells.range, grid);
          const after = { ...cells.t, ...next } as TableElement;
          api.update(cells.t.id, { cells: next.cells, cellStyles: next.cellStyles ?? null, colors: next.colors ?? null, ...fitRows(after, cells.t) } as unknown as Partial<BoardElement>);
          props.onTableCell?.({ id: cells.t.id, r: range.r0, c: range.c0, r2: range.r1, c2: range.c1 });
          return;
        }
      }
      if (!clip) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const box = itemsBox(clip.elements);
      if (!box) return;
      const view = { x: -camera.x / camera.scale, y: -camera.y / camera.scale, width: size.width / camera.scale, height: size.height / camera.scale };
      const key = `${clip.board}:${clip.elements.map((x) => x.id).join(",")}`;
      const run = pasteRun.current.key === key ? pasteRun.current.n + 1 : 1;
      pasteRun.current = { key, n: run };
      let dx: number, dy: number;
      if (clip.board === props.boardId && intersects(box, view)) {
        // Same board, still in view: each paste lands a step down and to the right of the last.
        dx = dy = 24 * run;
      } else {
        // Another board (or far away): centered in the view, then stepped like above.
        dx = view.x + view.width / 2 - (box.x + box.width / 2) + 24 * (run - 1);
        dy = view.y + view.height / 2 - (box.y + box.height / 2) + 24 * (run - 1);
      }
      const copies = copyItems(clip.elements, dx, dy);
      clip.elements.forEach((s, i) => {
        if (s.type !== "doc") return;
        const body = clip.docs[s.id];
        if (body) props.writeDoc?.(copies[i].id, body);
        else props.onCopyDoc?.(s.id, copies[i].id);
      });
      api.add(copies);
      land(copies.map((c) => c.id));
      setSelection(copies.map((c) => c.id));
    };
    window.addEventListener("copy", onCopy);
    window.addEventListener("cut", onCopy);
    window.addEventListener("paste", onPaste, true);
    return () => { window.removeEventListener("copy", onCopy); window.removeEventListener("cut", onCopy); window.removeEventListener("paste", onPaste, true); };
  }, [api, elements, canEdit, selection, setSelection, props, camera, size.width, size.height]);

  // ── Pointer handling ─────────────────────────────────────────────────────
  const elementIdFromTarget = (t: Konva.Node): string | null => {
    let n: Konva.Node | null = t;
    while (n && n !== stageRef.current) {
      if (n.name() === "element" || n.name() === "connector") return n.id();
      n = n.getParent();
    }
    return null;
  };

  /**
   * The item a screenshot would take when clicked here; lines between items don't count. The empty inside of a frame is the frame
   * (the topmost one there), though the pointer goes through it to the board for everything else.
   */
  const snipHit = (t: Konva.Node, p: { x: number; y: number }): BoardElement | undefined => {
    const id = elementIdFromTarget(t);
    const el = id ? byId.get(id) : undefined;
    if (el && el.type !== "connector") return el;
    let frame: BoardElement | undefined;
    for (const f of elements) {
      if (f.type !== "frame" || f.rotation || hiddenIds?.has(f.id) || (frame && f.z < frame.z)) continue;
      if (p.x >= f.x && p.y >= f.y && p.x <= f.x + f.width && p.y <= f.y + f.height) frame = f;
    }
    return frame;
  };
  /** What the screenshot tool takes for a dragged box (if any) and the item it started on or points at. */
  const snipFor = (drag: R | null, hitId: string | null | undefined): SnipTarget => {
    const hit = hitId ? byId.get(hitId) : undefined;
    return snipTarget(drag, hit ? { box: worldBox(hit, byId), frame: hit.type === "frame" } : null, snipView(camera, liveSize()), camera.scale);
  };

  const minZ = () => elements.reduce((m, e) => Math.min(m, e.z), 0);

  // ── Table cells ──────────────────────────────────────────────────────────
  /** A press on a cell of the selected table that picks the cell when it turns out to be a click, not a drag of the table. */
  const cellTap = useRef<TablePick | null>(null);
  const pickNow = useRef(props.tableCell);
  pickNow.current = props.tableCell;
  /** The table whose cells are picked and the block they make; null while the table itself is what's selected. */
  const cellPick = () => {
    const t = selection.length === 1 ? byId.get(selection[0]) : undefined;
    if (!canEdit || !t || t.type !== "table" || t.locked) return null;
    const range = pickRange(pickNow.current, t as TableElement);
    return range ? { t: t as TableElement, pick: pickNow.current!, range } : null;
  };
  // Picked cells are let go of when their table stops being the one thing selected.
  const pickedCellsOf = props.tableCell?.r2 !== undefined ? props.tableCell.id : null;
  useEffect(() => {
    const pick = pickNow.current;
    if (pickedCellsOf && pick && !(selection.length === 1 && selection[0] === pickedCellsOf)) props.onTableCell?.({ id: pick.id, r: pick.r, c: pick.c });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedCellsOf, selection]);

  const onPointerDown = (e: KonvaEventObject<PointerEvent>) => {
    altAtDown.current = e.evt.altKey;
    if (pinching()) return;
    const p = pointerWorld();
    if (p && props.placing && canEdit && e.evt.button === 0) {
      // Touch has no hover, so the preview waits on the board: a finger on it drags it (from where it was held, so it
      // doesn't jump), a finger anywhere else pans the board, and a tap there moves the preview to it. A tap on the
      // preview, or the Place button, puts the item down.
      if (e.evt.pointerType !== "mouse") {
        const at = boxPoint(e.evt);
        if (ghostPt && ghostHit(p)) {
          setGesture({ kind: "place", dx: ghostPt.x - p.x, dy: ghostPt.y - p.y, sx: at.x, sy: at.y, moved: false });
          return;
        }
        placeTap.current = { sx: at.x, sy: at.y, p };
        onManualCamera?.();
        panTrail.current = [];
        trackPan(at.x, at.y);
        setGesture({ kind: "pan", startX: at.x, startY: at.y, cam: live.current?.cam ?? camera });
        return;
      }
      if (ghostFor) props.onPlace?.(p, ghostFor, ghostWith); return;
    }
    const sp = stageRef.current?.getPointerPosition();
    if (!p || !sp) return;
    if (editingId) commitEdit();
    const isTransformerPart = e.target.getParent()?.className === "Transformer";
    if (isTransformerPart) return;

    // Hand tool, space, or holding the middle or right mouse button pans.
    if (tool === "hand" || spaceDown || e.evt.button === 1 || e.evt.button === 2) {
      onManualCamera?.();
      const at = boxPoint(e.evt);
      panTrail.current = [];
      trackPan(at.x, at.y);
      setGesture({ kind: "pan", startX: at.x, startY: at.y, cam: live.current?.cam ?? camera });
      return;
    }
    if (onVote) {
      const id = elementIdFromTarget(e.target);
      const el = id ? byId.get(id) : undefined;
      if (el && el.type !== "connector" && el.type !== "frame") { onVote(el.id); return; }
      // Clicking empty space while voting pans the board.
      onManualCamera?.();
      const at = boxPoint(e.evt);
      panTrail.current = [];
      trackPan(at.x, at.y);
      setGesture({ kind: "pan", startX: at.x, startY: at.y, cam: live.current?.cam ?? camera });
      return;
    }
    if (tool === "comment") { onComment(p); setTool("select"); return; }
    if (tool === "snip") {
      setGesture({ kind: "marquee", x0: p.x, y0: p.y, x1: p.x, y1: p.y, additive: false, snip: true, hit: snipHit(e.target, p)?.id });
      return;
    }

    if (tool === "select" || !canEdit) {
      const id = elementIdFromTarget(e.target);
      const hitEl = id ? byId.get(id) : undefined;
      cellTap.current = null;
      if (hitEl?.type === "table" && !hitEl.rotation) {
        const { xs, ys } = tableGrid(hitEl as TableElement);
        const at = { id: hitEl.id, r: trackAt(ys, p.y - hitEl.y), c: trackAt(xs, p.x - hitEl.x) };
        // On a table that is already the one thing selected, clicks and drags work on its cells: Shift-click picks the
        // block from the cell clicked before to this one, a drag that starts on picked cells picks the block it crosses,
        // and a plain click picks one cell (once the mouse is let go, so the table can still be dragged away by it).
        const own = canEdit && !hitEl.locked && e.evt.button === 0 && selection.length === 1 && selection[0] === hitEl.id;
        const before = props.tableCell?.id === hitEl.id ? props.tableCell : null;
        if (own && e.evt.shiftKey && before) { props.onTableCell?.({ ...before, r2: at.r, c2: at.c }); return; }
        if (own && before?.r2 !== undefined) {
          props.onTableCell?.({ ...at, r2: at.r, c2: at.c });
          setGesture({ kind: "cells", ...at });
          return;
        }
        props.onTableCell?.(at);
        if (own) cellTap.current = at;
      }
      if (id) {
        // Grouped items are picked up together.
        const ids = withGroups([id], elements);
        if (e.evt.shiftKey) setSelection(selection.includes(id) ? selection.filter((s) => !ids.includes(s)) : Array.from(new Set([...selection, ...ids])));
        else if (!selection.includes(id)) setSelection(ids);
        return;
      }
      if (!e.evt.shiftKey) setSelection([]);
      setGesture({ kind: "marquee", x0: p.x, y0: p.y, x1: p.x, y1: p.y, additive: e.evt.shiftKey });
      return;
    }

    if (tool === "sticky" || tool === "text" || tool === "card" || tool === "mindmap") {
      const el = makeElement(tool === "mindmap" ? "topic" : tool, 0, 0);
      if (tool !== "mindmap") fitZoom(el);
      el.x = p.x - el.width / 2;
      el.y = p.y - el.height / 2;
      api.add([el]);
      // It opens for typing at once, so it stays put: only the ripple plays.
      land([el.id], { soft: true });
      setSelection([el.id]);
      setTool("select");
      setEditingId(el.id);
      return;
    }
    const shapeType = SHAPE_TOOLS[tool];
    if (shapeType) { setGesture({ kind: "shape", type: shapeType, x0: p.x, y0: p.y, x1: p.x, y1: p.y }); return; }
    if (tool === "connector") {
      const at = connectorEndAt(p, e.evt.altKey);
      setGesture({ kind: "connector", fromId: at.id, fromSide: at.side, x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      return;
    }
    if (tool === "pen" || tool === "highlighter") {
      props.onDrawStart?.();
      const pr = props.penPressure !== false && TIP_BY_ID[penTip].pressure ? eventPressure(e.evt) : undefined;
      setGesture({ kind: "pen", points: [p.x, p.y], tip: penTip, ...(pr !== undefined ? { pressures: [pr] } : {}) });
      return;
    }
    if (tool === "eraser") {
      props.onDrawStart?.();
      erasingNow.current = null;
      setGesture({ kind: "erase", ids: eraseAlong([], p.x, p.y, p.x, p.y), x: p.x, y: p.y, path: [p.x, p.y] });
      return;
    }
    if (tool === "measure" || tool === "calibrate") {
      setGesture({ kind: "line", purpose: tool, x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      return;
    }
    if (tool === "cloud") { setGesture({ kind: "shape", type: "cloud", x0: p.x, y0: p.y, x1: p.x, y1: p.y }); return; }
    if (tool === "area" || tool === "wall") {
      const wall = tool === "wall";
      if (gesture?.kind !== "area") {
        const sp = stageRef.current?.getPointerPosition();
        lastAreaDown.current = sp ? { x: sp.x, y: sp.y, t: performance.now() } : null;
        setGesture({ kind: "area", points: [p.x, p.y], cx: p.x, cy: p.y, wall }); return;
      }
      const [fx, fy] = gesture.points;
      // A second click on the same spot finishes the shape (Konva's dblclick also fires for two quick clicks far apart).
      const sp = stageRef.current?.getPointerPosition();
      const prev = lastAreaDown.current;
      lastAreaDown.current = sp ? { x: sp.x, y: sp.y, t: performance.now() } : null;
      if (sp && prev && performance.now() - prev.t < 450 && Math.hypot(sp.x - prev.x, sp.y - prev.y) < 6) { finishArea(); return; }
      if (gesture.points.length >= (wall ? 4 : 6) && Math.hypot(p.x - fx, p.y - fy) < 10 / camera.scale) { finishArea(true); return; }
      const lx = gesture.points[gesture.points.length - 2], ly = gesture.points[gesture.points.length - 1];
      // Shift keeps each new segment at 15° steps from the last corner.
      const q = shiftDown.current ? snapAngle(lx, ly, p.x, p.y) : p;
      if (Math.hypot(q.x - lx, q.y - ly) > 2 / camera.scale) setGesture({ ...gesture, points: [...gesture.points, q.x, q.y] });
      return;
    }
    if (tool === "symbol" && placingSymbol) {
      const def = SYMBOL_BY_ID.get(placingSymbol);
      if (!def) return;
      const k = metersPerPxAt(elements, p, boardScale);
      const pxPerM = k ? 1 / k : DEFAULT_PX_PER_METER;
      const w = def.size[0] * pxPerM, h = def.size[1] * pxPerM;
      const el = makeElement("symbol", p.x - w / 2, p.y - h / 2, { width: w, height: h, fill: "#ffffff", stroke: "#111827" }) as SymbolElement;
      el.symbol = def.id;
      api.add([el]);
      land([el.id]);
      setSelection([el.id]);
      setTool("select");
      return;
    }
  };

  // A pan with the right or middle button can end outside the board (or the window).
  const panning = gesture?.kind === "pan";
  // Let go of a pan however it ends (over the board, outside it, or the window losing focus): glide if it was moving fast.
  const wasPanning = useRef(false);
  useEffect(() => {
    if (wasPanning.current && !panning && !pinch.current.start) startGlide();
    wasPanning.current = panning;
  }, [panning, startGlide]);
  useEffect(() => {
    if (!panning) return;
    const end = () => setGesture(null);
    window.addEventListener("pointerup", end);
    window.addEventListener("blur", end);
    return () => { window.removeEventListener("pointerup", end); window.removeEventListener("blur", end); };
  }, [panning]);

  // A table line can be let go of outside the board too; the transformer follows the table's height while it moves.
  const upRef = useRef<() => void>(() => {});
  const tableLineDrag = gesture?.kind === "tableLine" || gesture?.kind === "cells";
  useEffect(() => {
    if (!tableLineDrag) return;
    // Over the board, the stage's own pointer-up ends the drag.
    const end = (ev: PointerEvent) => { if (!containerRef.current?.contains(ev.target as Node)) upRef.current(); };
    window.addEventListener("pointerup", end);
    return () => window.removeEventListener("pointerup", end);
  }, [tableLineDrag]);
  const tableLineHeight = gesture?.kind === "tableLine" ? gesture.height : 0;
  useEffect(() => { trRef.current?.forceUpdate(); trRef.current?.getLayer()?.batchDraw(); }, [tableLineHeight]);
  useEffect(() => setLineHover(null), [tool, editingId, canEdit, presenting]);

  const erasing = gesture?.kind === "erase" ? new Set(gesture.ids) : null;
  const preciseEraser = (props.eraserMode ?? "precise") === "precise";
  /** Eraser size on screen, in pixels (a fingertip on touch screens). */
  const eraserRadius = () => (coarsePointer() ? 14 : 9) / camera.scale;
  const [eraserPt, setEraserPt] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => { if (tool !== "eraser") setEraserPt(null); }, [tool]);
  useEffect(() => { if (tool !== "snip") setSnipOver(null); }, [tool]);
  /** Pen strokes the eraser touches moving from (x0,y0) to (x1,y1), added to `ids`. */
  const eraseAlong = (ids: string[], x0: number, y0: number, x1: number, y1: number): string[] => {
    const r = eraserRadius();
    // Sample the move so a fast swipe doesn't skip over thin strokes.
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / r));
    const hit = new Set(ids);
    for (const el of elements) {
      if (el.type !== "pen" || el.locked || hit.has(el.id) || hiddenIds?.has(el.id)) continue;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        if (penStrokeHit(el as PenElement, { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t }, r)) { hit.add(el.id); break; }
      }
    }
    return hit.size === ids.length ? ids : Array.from(hit);
  };

  const lastCursor = useRef(0);
  /** Redraws just the pen stroke being drawn (set by LivePen). */
  const livePen = useRef<{ tick: (() => void) | null; frame: number }>({ tick: null, frame: 0 });
  const registerLivePen = useCallback((f: (() => void) | null) => { livePen.current.tick = f; }, []);
  /** The eraser drag as of the latest event (the state catches up once per frame). */
  const erasingNow = useRef<Extract<Gesture, { kind: "erase" }> | null>(null);
  const eraseFrame = useRef(0);
  useEffect(() => () => { cancelAnimationFrame(livePen.current.frame); cancelAnimationFrame(eraseFrame.current); }, []);
  const onPointerMove = (e?: KonvaEventObject<PointerEvent>) => {
    if (pinch.current.start) return;
    const p = pointerWorld();
    const sp = stageRef.current?.getPointerPosition();
    if (!p || !sp) return;
    const now = performance.now();
    if (now - lastCursor.current > 40) { lastCursor.current = now; api.setCursor(p); }
    // A touch preview of a picked item stays put until it is dragged (the "place" gesture below).
    if (ghostFor && !(props.placing && e && e.evt.pointerType !== "mouse")) setGhostPt(p);
    if (tool === "eraser") setEraserPt(p);
    // The screenshot tool outlines what a click here would take. A finger has no hover: its outline comes with the touch itself.
    if (tool === "snip" && !gesture && e?.evt.pointerType === "mouse") {
      const id = snipHit(e.target, p)?.id ?? null;
      if (!snipOver || snipOver.id !== id) setSnipOver({ id });
    }
    const tapAt = placeTap.current;
    if (tapAt && e && Math.hypot(boxPoint(e.evt).x - tapAt.sx, boxPoint(e.evt).y - tapAt.sy) > TAP_SLOP) placeTap.current = null;
    let connectorEnd: ReturnType<typeof connectorEndAt> | undefined;
    if (tool === "connector") {
      connectorEnd = connectorEndAt(p, !!e?.evt.altKey, gesture?.kind === "connector" ? gesture.fromId : undefined);
      const h = connectorEnd;
      if (h.near !== hover?.near || h.id !== hover?.id || h.side !== hover?.side) setHover(h);
    }
    // The table under the mouse shows its edge buttons; the strip they sit in next to it counts as the table.
    if (!gesture && canEdit && tool === "select" && e?.evt.pointerType === "mouse") {
      const reach = edgeControls(1, 1, camera.scale, false).reach;
      let over: string | null = null;
      for (let i = elements.length - 1; i >= 0 && !over; i--) {
        const t = elements[i];
        if (t.type !== "table" || t.locked || t.rotation || hiddenIds?.has(t.id)) continue;
        if (p.x >= t.x && p.y >= t.y && p.x <= t.x + t.width + reach && p.y <= t.y + t.height + reach) over = t.id;
      }
      if (over !== tableHover) setTableHover(over);
    } else if (tableHover && gesture) setTableHover(null);
    if (!gesture) return;
    switch (gesture.kind) {
      case "cells": {
        const t = byId.get(gesture.id) as TableElement | undefined;
        if (!t) break;
        const { xs, ys } = tableGrid(t);
        const r2 = trackAt(ys, p.y - t.y), c2 = trackAt(xs, p.x - t.x), was = pickNow.current;
        if (was?.r2 !== r2 || was?.c2 !== c2) props.onTableCell?.({ id: t.id, r: gesture.r, c: gesture.c, r2, c2 });
        break;
      }
      case "tableLine": {
        const t = byId.get(gesture.id) as TableElement | undefined;
        if (!t) break;
        const { rows, cols } = tableGrid(t);
        const d = (gesture.axis === "col" ? p.x : p.y) - gesture.start;
        if (!gesture.moved && Math.abs(d) * camera.scale < 3) break;
        if (gesture.axis === "col") setGesture({ ...gesture, moved: true, shares: moveColumnLine(tracks(t.colWidths, cols), gesture.index, d, t.width) });
        else {
          const r = resizeRow(tracks(t.rowHeights, rows), gesture.index, d, t.height);
          setGesture({ ...gesture, moved: true, shares: r.rowHeights, height: r.height });
        }
        break;
      }
      case "place": {
        const at = e ? boxPoint(e.evt) : sp;
        const moved = gesture.moved || Math.hypot(at.x - gesture.sx, at.y - gesture.sy) > TAP_SLOP;
        if (moved) setGhostPt({ x: p.x + gesture.dx, y: p.y + gesture.dy });
        if (moved !== gesture.moved) setGesture({ ...gesture, moved });
        break;
      }
      case "pan": {
        // From the pointer's place on the page: the canvas itself may be moved on screen mid-pan.
        const at = e ? boxPoint(e.evt) : sp;
        trackPan(at.x, at.y);
        liveCamera(() => ({ ...gesture.cam, x: gesture.cam.x + at.x - gesture.startX, y: gesture.cam.y + at.y - gesture.startY }));
        break;
      }
      case "marquee":
      case "shape":
        setGesture({ ...gesture, x1: p.x, y1: p.y });
        break;
      case "connector":
        setGesture({ ...gesture, x1: p.x, y1: p.y, toId: connectorEnd?.id, toSide: connectorEnd?.side });
        break;
      case "pen": {
        // The stroke grows in place and only the line being drawn is redrawn, once per frame: re-rendering the whole board
        // on every pen event made drawing lag on tablets.
        const g = gesture, pts = g.points, prs = g.pressures;
        // A stylus that lifts slightly can report no pressure for an event: it keeps the last one.
        const pressureOf = (ev?: PointerEvent) => (prs ? eventPressure(ev) ?? prs[prs.length - 1] : undefined);
        if (shiftDown.current) {
          // Shift draws a straight line from where the stroke started (15° steps).
          const q = snapAngle(pts[0], pts[1], p.x, p.y);
          pts.length = 2;
          pts.push(q.x, q.y);
          if (prs) { const last = pressureOf(e?.evt)!; prs.length = 1; prs.push(last); }
        } else {
          // Events the browser merged into this one (a stylus reports far more often than the screen refreshes), so a
          // fast curve stays round instead of turning into corners. Points closer than a pixel on screen add nothing.
          const ev = e?.evt;
          const merged = ev && typeof ev.getCoalescedEvents === "function" ? ev.getCoalescedEvents() : [];
          const list: { x: number; y: number; ev?: PointerEvent }[] = [];
          if (ev && merged.length > 1) {
            const ox = sp.x - ev.clientX, oy = sp.y - ev.clientY;
            for (const m of merged) list.push({ ...toWorld(m.clientX + ox, m.clientY + oy), ev: m });
          } else list.push({ ...p, ev });
          const minD = 1 / camera.scale;
          for (const q of list) {
            const n = pts.length;
            if (n >= 2 && Math.abs(q.x - pts[n - 2]) < minD && Math.abs(q.y - pts[n - 1]) < minD) continue;
            pts.push(q.x, q.y);
            if (prs) prs.push(pressureOf(q.ev)!);
          }
        }
        if (!livePen.current.frame) livePen.current.frame = requestAnimationFrame(() => { livePen.current.frame = 0; livePen.current.tick?.(); });
        break;
      }
      case "erase": {
        // Applied once per frame, so a fast swipe doesn't re-render the board for every event.
        const g = erasingNow.current ?? gesture;
        const ids = eraseAlong(g.ids, g.x, g.y, p.x, p.y);
        erasingNow.current = { ...g, ids, x: p.x, y: p.y, path: [...g.path, p.x, p.y] };
        if (!eraseFrame.current) eraseFrame.current = requestAnimationFrame(() => { eraseFrame.current = 0; const next = erasingNow.current; if (next) setGesture((cur) => (cur?.kind === "erase" ? next : cur)); });
        break;
      }
      case "line": {
        const q = shiftDown.current ? snapAngle(gesture.x0, gesture.y0, p.x, p.y) : p;
        setGesture({ ...gesture, x1: q.x, y1: q.y });
        break;
      }
      case "area": {
        const n = gesture.points.length;
        const q = shiftDown.current ? snapAngle(gesture.points[n - 2], gesture.points[n - 1], p.x, p.y) : p;
        setGesture({ ...gesture, cx: q.x, cy: q.y });
        break;
      }
    }
  };

  /** The line a pen gesture leaves: smoothed, with its pressures when the stylus really varied them. */
  const penLine = (g: { points: number[]; pressures?: number[] }) => {
    const out = smoothPressureStroke(g.points, g.pressures, props.penSmoothing ?? "off", camera.scale);
    return { points: out.points, pressures: keptPressures(out.pressures, out.points.length / 2) };
  };

  const onPointerUp = (e?: KonvaEventObject<PointerEvent>) => {
    // A tap (not a pan) beside a touch preview moves the preview there.
    const tapAt = placeTap.current;
    placeTap.current = null;
    if (tapAt && props.placing && !pinch.current.start) setGhostPt(tapAt.p);
    // A finger has no hover: drop the eraser ring when it lifts.
    if (e && e.evt.pointerType !== "mouse") setEraserPt(null);
    const g = gesture?.kind === "erase" && erasingNow.current ? erasingNow.current : gesture;
    // A click (not a drag) on a cell of the selected table picks that cell.
    const tap = cellTap.current;
    cellTap.current = null;
    if (tap && !dragState.current) props.onTableCell?.({ ...tap, r2: tap.r, c2: tap.c });
    if (g?.kind === "area") return; // areas are finished with a double-click, Enter, or by clicking the first point
    erasingNow.current = null;
    cancelAnimationFrame(eraseFrame.current);
    eraseFrame.current = 0;
    setGesture(null);
    if (!g || g.kind === "cells") return;
    if (g.kind === "tableLine") {
      // A tap on a line that didn't move it picks the table, like a tap anywhere else on it.
      if (!g.moved) {
        if (!selection.includes(g.id)) setSelection(withGroups([g.id], elements));
        const t = byId.get(g.id), q = pointerWorld();
        if (t && q) {
          const { xs, ys } = tableGrid(t as TableElement);
          const at = { id: t.id, r: trackAt(ys, q.y - t.y), c: trackAt(xs, q.x - t.x) };
          // On the selected table the tap picks the cell under it, like a tap in the middle of a cell does.
          const own = selection.length === 1 && selection[0] === t.id && !t.locked, before = pickNow.current?.id === t.id ? pickNow.current : null;
          props.onTableCell?.(!own ? at : shiftDown.current && before ? { ...before, r2: at.r, c2: at.c } : { ...at, r2: at.r, c2: at.c });
        }
        return;
      }
      const t = byId.get(g.id) as TableElement | undefined;
      if (!t) return;
      // A narrower column wraps its text onto more lines: its rows grow to show it all.
      const patch = g.axis === "col" ? { colWidths: g.shares, ...fitRows({ ...t, colWidths: g.shares }, t) } : { rowHeights: g.shares, height: g.height };
      api.update(g.id, patch as Partial<BoardElement>);
      return;
    }
    if (g.kind === "place") {
      // A drag leaves the preview where it was let go; a tap on it puts the item down there.
      if (!g.moved) placeHereRef.current();
      return;
    }
    if (g.kind === "erase") {
      if (!g.ids.length) return;
      if (preciseEraser) {
        // Keep what the eraser didn't touch: each stroke it crossed is swapped for its pieces.
        const r = eraserRadius(), gone: string[] = [], pieces: BoardElement[] = [];
        for (const id of g.ids) {
          const el = byId.get(id) as PenElement | undefined;
          if (!el) continue;
          const left = erasePieces(el, g.path, r);
          if (!left) continue;
          gone.push(id);
          pieces.push(...pieceElements(el, left, newId));
        }
        if (gone.length) api.remove(gone);
        if (pieces.length) api.add(pieces);
      } else api.remove(g.ids);
      return;
    }
    if (g.kind === "line") {
      const len = Math.hypot(g.x1 - g.x0, g.y1 - g.y0);
      if (len < 5 / camera.scale) return;
      if (g.purpose === "calibrate") { onCalibrate?.({ x1: g.x0, y1: g.y0, x2: g.x1, y2: g.y1 }); setTool("select"); return; }
      if (g.purpose === "measure") {
        const x = Math.min(g.x0, g.x1), y = Math.min(g.y0, g.y1);
        const el = makeElement("dimension", x, y, {
          width: Math.max(1, Math.abs(g.x1 - g.x0)), height: Math.max(1, Math.abs(g.y1 - g.y0)), fill: "transparent", stroke: "#be123c",
        }) as MeasureElement;
        el.points = [g.x0 - x, g.y0 - y, g.x1 - x, g.y1 - y];
        api.add([el]);
        return;
      }
      // Wall: a rotated rect whose centerline runs from the start to the end point; 20 cm thick at plan scale.
      const k = metersPerPxAt(elements, { x: (g.x0 + g.x1) / 2, y: (g.y0 + g.y1) / 2 }, boardScale);
      const t = k ? 0.2 / k : 10;
      const a = Math.atan2(g.y1 - g.y0, g.x1 - g.x0);
      const el = makeElement("wall", g.x0 + Math.sin(a) * t / 2, g.y0 - Math.cos(a) * t / 2, {
        width: len, height: t, rotation: (a * 180) / Math.PI, fill: "#374151", stroke: "#1f2937",
      });
      api.add([el]);
      return;
    }
    if (g.kind === "marquee" && g.snip) {
      // A drag takes its box; a click takes the item under it, or the whole view on empty space: what was outlined. The tool
      // stays on while the picture is looked at, so dragging again takes another.
      setSnipOver(null);
      props.onSnip?.(snipFor(normRect(g.x0, g.y0, g.x1, g.y1), g.hit).rect);
      return;
    }
    if (g.kind === "marquee") {
      const r = normRect(g.x0, g.y0, g.x1, g.y1);
      if (r.width < 3 && r.height < 3) return;
      const items = elements.filter((el) => {
        if (el.type === "connector" || el.locked) return false;
        const b = bounds(el);
        return el.type === "frame" ? contains(r, b) : intersects(r, b);
      }).map((el) => el.id);
      // Connectors come along when their whole line is in the box, or when both items they join do.
      const picked = new Set(items);
      const links = elements.filter((el) => el.type === "connector" && !el.locked
        && marqueeTakesConnector(el as ConnectorElement, r, byId, picked)).map((el) => el.id);
      const hits = [...items, ...links];
      const grouped = withGroups(hits, elements);
      setSelection(g.additive ? Array.from(new Set([...selection, ...grouped])) : grouped);
    } else if (g.kind === "shape") {
      const el = shapeFromDrag(g);
      if (g.type === "frame") el.z = minZ() - 1;
      api.add([el]);
      land([el.id]);
      setSelection([el.id]);
      setTool("select");
    } else if (g.kind === "connector") {
      if (Math.hypot(g.x1 - g.x0, g.y1 - g.y0) < 10 / camera.scale && !g.toId) return;
      const end = (id: string | undefined, side: ConnectorSide | undefined, x: number, y: number) =>
        ({ ...(id ? { id } : {}), ...(id && side ? { side } : {}), x, y });
      const c = makeElement("connector", 0, 0) as ConnectorElement;
      Object.assign(c, {
        width: 0, height: 0, stroke: penColor === "#ffffff" ? "#334155" : penColor,
        from: end(g.fromId, g.fromSide, g.x0, g.y0),
        to: end(g.toId, g.toSide, g.x1, g.y1),
        arrowEnd: true, arrowStart: false, style: props.connectorStyle ?? "straight",
      });
      api.add([c]);
      setSelection([c.id]);
    } else if (g.kind === "pen") {
      if (g.points.length < 4) return;
      const { points: pts, pressures } = penLine(g);
      const xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1);
      const x = Math.min(...xs), y = Math.min(...ys);
      const el = makeElement("pen", x, y) as PenElement;
      Object.assign(el, {
        width: Math.max(1, Math.max(...xs) - x), height: Math.max(1, Math.max(...ys) - y),
        points: pts.map((v, i) => (i % 2 === 0 ? v - x : v - y)),
        stroke: tipColor(g.tip, penColor),
        strokeWidth: penWidth, opacity: TIP_BY_ID[g.tip].opacity, fill: "transparent",
        ...(g.tip !== "pen" ? { tip: g.tip } : {}),
        ...(pressures ? { pressures } : {}),
      });
      api.add([el]);
    }
  };
  upRef.current = () => { if (gesture?.kind === "tableLine" || gesture?.kind === "cells") onPointerUp(); };

  function finishArea(close = false): boolean {
    const g = gesture;
    if (g?.kind !== "area") return false;
    setGesture(null);
    // Drop near-duplicate points (a double-click adds the last point twice).
    const pts: number[] = [];
    for (let i = 0; i < g.points.length; i += 2) {
      const n = pts.length;
      if (n && Math.hypot(g.points[i] - pts[n - 2], g.points[i + 1] - pts[n - 1]) < 3 / camera.scale) continue;
      pts.push(g.points[i], g.points[i + 1]);
    }
    if (pts.length < (g.wall ? 4 : 6)) return true;
    const xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1);
    const x = Math.min(...xs), y = Math.min(...ys);
    const rel = pts.map((v, i) => (i % 2 === 0 ? v - x : v - y));
    if (g.wall) {
      // 20 cm thick at plan scale.
      const k = metersPerPxAt(elements, { x: (x + Math.max(...xs)) / 2, y: (y + Math.max(...ys)) / 2 }, boardScale);
      const el = makeElement("wall", x, y, {
        width: Math.max(1, Math.max(...xs) - x), height: Math.max(1, Math.max(...ys) - y), fill: "#374151", stroke: "#1f2937",
      }) as WallElement;
      Object.assign(el, { points: rel, thickness: k ? 0.2 / k : 10, closed: close && pts.length >= 6 });
      api.add([el]);
      return true;
    }
    const el = makeElement("area", x, y, {
      width: Math.max(1, Math.max(...xs) - x), height: Math.max(1, Math.max(...ys) - y),
      fill: "rgba(20,163,139,0.14)", stroke: "#0f766e",
    }) as MeasureElement;
    el.points = rel;
    api.add([el]);
    return true;
  }

  /** Mind map: add a child (to the right) or a sibling (below) of a topic, connected to its parent. */
  function addTopic(from: TopicElement, kind: "child" | "sibling") {
    const parentOf = (t: BoardElement) => {
      const c = elements.find((e) => e.type === "connector" && (e as ConnectorElement).to.id === t.id && byId.get((e as ConnectorElement).from.id ?? "")?.type === "topic");
      return c ? (byId.get((c as ConnectorElement).from.id!) as TopicElement) : undefined;
    };
    const parent = kind === "child" ? from : parentOf(from);
    if (!parent) { addTopic(from, "child"); return; }
    const kids = elements.filter((e) => e.type === "connector" && (e as ConnectorElement).from.id === parent.id)
      .map((c) => byId.get((c as ConnectorElement).to.id ?? ""))
      .filter((k): k is BoardElement => !!k && k.type === "topic");
    const level = parent.level + 1;
    const palette = ["#0f8573", "#2563eb", "#7c3aed", "#db2777", "#ea580c", "#ca8a04"];
    const color = level === 1 ? palette[kids.length % palette.length] : parent.stroke;
    const last = kids.sort((a, b) => a.y - b.y).at(-1);
    const h = 44;
    const x = parent.x + parent.width + 80;
    const y = last ? last.y + last.height + 18 : parent.y + parent.height / 2 - h / 2;
    const el = makeElement("topic", x, y, { width: 170, height: h, fill: "#ffffff", stroke: color, text: "", fontSize: 15 }) as TopicElement;
    el.root = parent.root;
    el.level = level;
    const c = makeElement("connector", 0, 0) as ConnectorElement;
    Object.assign(c, {
      width: 0, height: 0, stroke: color, arrowEnd: false, arrowStart: false, style: "curved",
      from: { id: parent.id, x: parent.x + parent.width, y: parent.y + parent.height / 2 },
      to: { id: el.id, x, y: y + h / 2 },
    });
    api.add([el, c]);
    setSelection([el.id]);
    setEditingCell(null);
    setEditingId(el.id);
  }

  const finishAreaRef = useRef(finishArea);
  finishAreaRef.current = finishArea;

  /** Text shown on dimension and area elements, using the plan scale under them. */
  const measureLabel = (el: BoardElement): string | undefined => {
    if (el.type !== "dimension" && el.type !== "area") return undefined;
    const m = el as MeasureElement;
    const k = metersPerPxAt(elements, { x: el.x + el.width / 2, y: el.y + el.height / 2 }, boardScale);
    if (el.type === "dimension") {
      const len = polylineLength(m.points);
      return k ? formatLength(len * k, unit) : tr("{v0} px (no scale)", { v0: Math.round(len) });
    }
    const a = polygonArea(m.points), per = polylineLength(m.points, true);
    return k ? `${formatArea(a * k * k, unit)}\nP ${formatLength(per * k, unit)}` : tr("{v0} px² (no scale)", { v0: Math.round(a) });
  };
  const livePreview = (x0: number, y0: number, x1: number, y1: number) => {
    const k = metersPerPxAt(elements, { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, boardScale);
    const len = Math.hypot(x1 - x0, y1 - y0);
    return k ? formatLength(len * k, unit) : `${Math.round(len)} px`;
  };

  // ── Drag & transform ─────────────────────────────────────────────────────
  const onDragStart = (id: string, evt?: MouseEvent | PointerEvent | TouchEvent) => {
    cellTap.current = null;
    if (!dragState.current) {
      dragState.current = { start: new Map(), children: new Map() };
      // Alt-drag (Option-drag on a Mac) duplicates: the copy is what moves, the originals stay put. Decided once, when the drag
      // begins, for every item in it (Konva starts the other selected items' drags without the key state).
      if (canEdit && (altAtDown.current || (!!evt && "altKey" in evt && evt.altKey))) {
        const ids = selection.includes(id) ? selection : withGroups([id], elements);
        const src = itemsToDragCopy(ids, elements);
        if (src.length) {
          dragState.current.dup = { src, picked: ids, dropped: false };
          setDupGhost(new Set(src.map((e) => e.id)));
        }
      }
    }
    const ds = dragState.current;
    const el = byId.get(id);
    if (!el) return;
    ds.start.set(id, { x: el.x, y: el.y });
    if (el.type === "frame") {
      const fb = bounds(el);
      const kids = elements.filter((o) => o.id !== id && o.type !== "connector" && o.type !== "frame" && !selected.has(o.id) && contains(fb, bounds(o)));
      ds.children.set(id, kids.map((k) => k.id));
      kids.forEach((k) => ds.start.set(k.id, { x: k.x, y: k.y }));
      if (kids.length) setPinned((p) => new Set([...(p ?? []), ...kids.map((k) => k.id)]));
    }
    if (el.type === "calendar" && !ds.dup) {
      // A calendar takes along the items on its days (those of other months too) and anything else lying on it.
      const fb = bounds(el);
      const kids = allElements.filter((o) => o.id !== id && !selected.has(o.id) && !o.locked
        && (o.meta?.day?.cal === id || (o.type !== "connector" && o.type !== "frame" && o.type !== "calendar" && contains(fb, bounds(o)))));
      ds.children.set(id, kids.map((k) => k.id));
      kids.forEach((k) => ds.start.set(k.id, { x: k.x, y: k.y }));
      const shownKids = kids.filter((k) => !offDays.has(k.id)).map((k) => k.id);
      if (shownKids.length) setPinned((p) => new Set([...(p ?? []), ...shownKids]));
    }
  };

  const onDragMove = (id: string, evt?: MouseEvent | PointerEvent | TouchEvent) => {
    const ds = dragState.current;
    const node = nodeOf(id);
    // Smart guides: a single dragged item snaps to the edges and centers of other items. Ctrl/⌘ drags freely, and so does Alt
    // when it wasn't held at the start (an Alt-drag duplicates, so Alt stays down the whole time and snapping stays on).
    const free = !!evt && ((evt.altKey && !ds?.dup) || evt.ctrlKey || evt.metaKey);
    if (node && selection.length <= 1 && !free) {
      const el = byId.get(id);
      if (el && !el.rotation) {
        // A copy also lines up with its original, which is still where it was.
        const snap = snapToOthers({ x: node.x(), y: node.y(), width: el.width, height: el.height }, elements, ds?.dup ? "" : id, 6 / camera.scale);
        if (snap.dx || snap.dy) node.position({ x: node.x() + snap.dx, y: node.y() + snap.dy });
        setGuides(snap.guides);
      }
    }
    const kids = ds?.children.get(id);
    const s = ds?.start.get(id);
    if (ds && kids?.length && node && s) {
      const dx = node.x() - s.x, dy = node.y() - s.y;
      for (const k of kids) {
        const kn = nodeOf(k);
        const ks = ds.start.get(k);
        if (kn && ks) kn.position({ x: ks.x + dx, y: ks.y + dy });
      }
    }
    // Konva tells every dragged item about each pointer move, one after the other: the lines are redrawn once, after the last.
    if (!followQueued.current) {
      followQueued.current = true;
      queueMicrotask(() => { followQueued.current = false; followRef.current(); });
    }
  };

  /**
   * Redraw the connectors attached to the items being dragged, from where those items are right now,
   * so lines (mind map branches included) follow the drag instead of jumping on drop.
   */
  const followConnectors = () => {
    const ds = dragState.current;
    const stage = stageRef.current;
    if (!ds || !stage) return;
    const live = new Map<string, { x: number; y: number }>();
    for (const mid of ds.start.keys()) {
      const n = nodeOf(mid);
      if (n) live.set(mid, { x: n.x(), y: n.y() });
    }
    liveRef.current = live;
    const at = withLive(byId, live);
    for (const e of elements) {
      if (e.type !== "connector") continue;
      const c = e as ConnectorElement;
      if (!live.has(c.from.id ?? "") && !live.has(c.to.id ?? "")) continue;
      // While duplicating, a line to an item left behind stays on the original; lines between copied items move with the copy.
      if (ds.dup && !ds.dup.src.some((s) => s.id === c.id)) continue;
      const arrow = nodeOf(c.id);
      if (!arrow) continue;
      const { points, bezier } = connectorPath(c, at);
      arrow.setAttrs({ points, bezier });
    }
  };

  const followQueued = useRef(false);
  const followRef = useRef(followConnectors);
  followRef.current = followConnectors;
  /**
   * Where the dragged items were dropped. Konva ends the drag of every selected item in turn: their new places are saved
   * together once the last has ended, as one change (one undo step, one message to the others on the board), not one each.
   */
  const dropped = useRef<{ id: string; patch: Partial<BoardElement> }[]>([]);
  const saveDropped = (patches: { id: string; patch: Partial<BoardElement> }[]) => {
    if (!dropped.current.length) queueMicrotask(() => { const all = dropped.current; dropped.current = []; api.updateMany(all); });
    dropped.current.push(...patches);
  };

  const onDragEnd = (id: string) => {
    if (guides.length) setGuides([]);
    const stage = stageRef.current;
    const ds = dragState.current;
    const node = nodeOf(id);
    if (!node) return;
    if (ds?.dup) { endDuplicate(id, node); return; }
    if (cancellingItems.current) {
      // A pinch took over: the item and what it carries go back to where the drag started, and nothing is saved.
      for (const k of [id, ...(ds?.children.get(id) ?? [])]) {
        const ks = ds?.start.get(k);
        if (ks) nodeOf(k)?.position(ks);
      }
      followConnectors();
      if (ds?.children.get(id)?.length) setPinned(null);
      ds?.children.delete(id);
      ds?.start.delete(id);
      if (ds && ds.start.size === 0) dragState.current = null;
      if (!dragState.current) liveRef.current = null;
      return;
    }
    const patches: { id: string; patch: Partial<BoardElement> }[] = [{ id, patch: { x: node.x(), y: node.y() } }];
    // Dropped on a calendar's day it goes on that day (a task card takes it as its due date); dragged off, it leaves it.
    const moved = byId.get(id);
    const carried = [...(ds?.children.values() ?? [])].some((ks) => ks.includes(id));
    if (moved && !carried) {
      const dp = dayPatch({ ...moved, x: node.x(), y: node.y() } as BoardElement, calendars);
      if (dp) patches[0].patch = { ...patches[0].patch, ...dp };
    }
    const s0 = ds?.start.get(id);
    for (const k of ds?.children.get(id) ?? []) {
      const kn = nodeOf(k);
      const ks = ds?.start.get(k);
      if (kn) patches.push({ id: k, patch: { x: kn.x(), y: kn.y() } });
      // A child that wasn't drawn (off screen) moves by the same amount as the frame.
      else if (ks && s0) patches.push({ id: k, patch: { x: ks.x + node.x() - s0.x, y: ks.y + node.y() - s0.y } });
    }
    saveDropped(patches);
    if (ds?.children.get(id)?.length) setPinned(null);
    ds?.children.delete(id);
    ds?.start.delete(id);
    if (ds && ds.start.size === 0) dragState.current = null;
    if (!dragState.current) liveRef.current = null;
    // Konva fires dragend for every node in a multi-selection; clear state once the last one ends.
    queueMicrotask(() => {
      if (dragState.current && !stage?.isDragging?.()) dragState.current = null;
      if (!dragState.current) liveRef.current = null;
    });
  };

  /**
   * The end of an Alt-drag. The first item to end drops the copy for all of them: the dragged items go back where they started,
   * and copies (made like a paste) are added where they were let go, in one step, so one undo takes the copy away. Konva then ends
   * the drag of each other selected item, which only clears its state.
   */
  const endDuplicate = (id: string, node: Konva.Node) => {
    const ds = dragState.current!;
    const dup = ds.dup!;
    const stage = stageRef.current;
    if (!dup.dropped) {
      dup.dropped = true;
      const s0 = ds.start.get(id);
      const dx = s0 ? node.x() - s0.x : 0, dy = s0 ? node.y() - s0.y : 0;
      for (const [k, at] of ds.start) nodeOf(k)?.position(at);
      followConnectors();
      liveRef.current = null;
      setDupGhost(null);
      if ([...ds.children.values()].some((ks) => ks.length)) setPinned(null);
      // A pinch that takes over (or a drag that went nowhere) leaves the board as it was.
      if (!cancellingItems.current && (dx || dy)) {
        // Adding puts a copy dropped on a calendar's day on that day.
        const copies = copyItems(dup.src, dx, dy);
        dup.src.forEach((s, i) => { if (s.type === "doc") props.onCopyDoc?.(s.id, copies[i].id); });
        api.add(copies);
        land(copies.map((c) => c.id), { drop: true });
        // The copies of what was selected end up selected, ready to be dragged again (a frame's contents go along with it).
        setSelection(copies.filter((_, i) => dup.picked.includes(dup.src[i].id)).map((c) => c.id));
      }
    }
    ds.children.delete(id);
    ds.start.delete(id);
    if (ds.start.size === 0) dragState.current = null;
    queueMicrotask(() => {
      if (dragState.current && !stage?.isDragging?.()) dragState.current = null;
      if (!dragState.current) liveRef.current = null;
    });
  };

  // Smart guides while resizing: the dragged edge snaps to other items' edges, centers and sizes (Alt resizes freely).
  const resizeAlt = useRef(false);
  const resizeBound = (o: TrBox, n: TrBox): TrBox => {
    const tr = trRef.current;
    const min = keepMinSize(o, n);
    const anchor = tr?.getActiveAnchor() ?? "";
    if (min !== n || !tr || !anchor || anchor === "rotater" || n.rotation || resizeAlt.current) {
      setGuides((g) => (g.length ? [] : g));
      return min;
    }
    const { x: cx, y: cy, scale } = cameraRef.current;
    const skip = new Set(tr.nodes().map((nd) => nd.id()));
    const others = elements.filter((e) => !skip.has(e.id) && e.type !== "connector" && !e.rotation && e.type !== "pen");
    const thr = (matchMedia("(pointer: coarse)").matches ? 10 : 6) / scale;
    const world = { x: (n.x - cx) / scale, y: (n.y - cy) / scale, width: n.width / scale, height: n.height / scale };
    const snap = snapResize(world, anchor, others, thr, { keepRatio: tr.keepRatio() && anchor.includes("-") && !anchor.startsWith("middle") });
    setGuides((g) => (g.length || snap.guides.length ? snap.guides : g));
    const b = snap.box;
    return keepMinSize(o, { ...n, x: b.x * scale + cx, y: b.y * scale + cy, width: b.width * scale, height: b.height * scale });
  };

  // The size under a single item follows it while it is being resized (the item itself only changes when the resize ends).
  const sizeLabelLive = useRef<((b: SizeBox | null) => void) | null>(null);
  const onTransform = () => {
    const nodes = trRef.current?.nodes() ?? [];
    const node = nodes.length === 1 ? nodes[0] : undefined;
    const el = node && byId.get(node.id());
    if (!node || !el) return;
    sizeLabelLive.current?.({ x: node.x(), y: node.y(), width: Math.max(20, el.width * node.scaleX()), height: Math.max(20, el.height * node.scaleY()) });
  };

  const onTransformEnd = (id: string) => {
    setGuides([]);
    const node = nodeOf(id);
    const el = byId.get(id);
    if (!node || !el) return;
    if (cancellingItems.current) {
      // A pinch took over: undo the resize or turn so far.
      node.setAttrs({ x: el.x, y: el.y, rotation: el.rotation ?? 0, scaleX: 1, scaleY: 1 });
      trRef.current?.forceUpdate();
      sizeLabelLive.current?.(null);
      return;
    }
    const sx = node.scaleX(), sy = node.scaleY();
    node.scale({ x: 1, y: 1 });
    const patch: Partial<BoardElement> & { points?: number[] } = {
      x: node.x(), y: node.y(), rotation: node.rotation(),
      width: Math.max(20, el.width * sx), height: Math.max(20, el.height * sy),
    };
    if (hasPoints(el)) patch.points = el.points.map((v, i) => (i % 2 === 0 ? v * sx : v * sy));
    if (el.type === "text") patch.fontSize = Math.max(8, Math.round((el.fontSize ?? 16) * sy));
    // Sticky note words grow and shrink with the note (and still shrink further to fit, see stickyFontSize).
    if (el.type === "sticky") patch.fontSize = resizedStickyFont(el, sx, sy);
    if (el.type === "calendar") {
      // The items on its days move to where their days now are.
      api.updateMany([{ id, patch }, ...layoutDays({ ...el, ...patch } as CalendarElement, allElements)]);
      return;
    }
    api.update(id, patch);
  };

  // ── Text editing ─────────────────────────────────────────────────────────
  useEffect(() => { startEditRef.current = (id) => { setEditingCell(null); startEdit(id); }; });
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState("");
  const [editingCell, setEditingCell] = useState<[number, number] | null>(null);
  const startEdit = (id: string) => {
    const el = byId.get(id);
    if (!el) return;
    if (el.type === "embed") { onOpenEmbed?.(el as EmbedElement); return; }
    if (el.type === "video") { onOpenVideo?.(el as VideoElement); return; }
    if (el.type === "model") { if (!hiddenIds?.has(id)) props.onOpenModel?.(el as ModelElement); return; }
    if (el.type === "doc") { props.onOpenDoc?.(el.id); return; }
    if (el.type === "folder") { props.onOpenFolder?.(el.id); return; }
    if (el.type === "calendar") { props.onOpenCalendar?.(el.id); return; }
    if (el.type === "image" && !hiddenIds?.has(id) && !onVote && props.onOpenPdf?.(el as ImageElement)) return;
    if (!canEdit || hiddenIds?.has(id) || onVote) return;
    if (el.type === "image" && (el as ImageElement).siteMap && onOpenSiteMap) { onOpenSiteMap(el as ImageElement); return; }
    if (el.type === "table") {
      const p = pointerWorld();
      const t = el as TableElement;
      if (!p || el.rotation) return;
      const { xs, ys } = tableGrid(t);
      const r = trackAt(ys, p.y - el.y), c = trackAt(xs, p.x - el.x);
      // Typing in a cell picks it, so the style keys and buttons work on that cell.
      props.onTableCell?.({ id, r, c, r2: r, c2: c });
      setEditingCell([r, c]);
      setEditingId(id);
      return;
    }
    if (!TEXT_TYPES.has(el.type)) return;
    setEditingCell(null);
    setEditingId(id);
  };
  // Load the draft and focus the editor synchronously, before the next keystroke is handled,
  // so fast typing right after Tab/Enter/double-click lands in the right element or cell.
  const editKey = editing ? `${editing.id}|${editingCell?.[0] ?? ""}|${editingCell?.[1] ?? ""}` : "";
  const loadedKey = useRef("");
  /** Text the editor should show before it is focused and selected; null when nothing is pending. */
  const needsFocus = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!editKey || !editing) { loadedKey.current = ""; return; }
    if (loadedKey.current === editKey) return;
    loadedKey.current = editKey;
    const text = editing.type === "table" && editingCell ? (editing as TableElement).cells[editingCell[0]]?.[editingCell[1]] ?? "" : editing.text ?? "";
    setDraft(text);
    needsFocus.current = text;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editKey]);
  useLayoutEffect(() => {
    const ta = textareaRef.current;
    if (needsFocus.current === null || !ta || ta.value !== needsFocus.current) return;
    needsFocus.current = null;
    ta.focus();
    ta.select();
  });

  const commitEdit = () => {
    const el = editingId ? byId.get(editingId) : undefined;
    setEditingId(null);
    if (!el) return;
    if (el.type === "table") {
      const cell = editingCell;
      setEditingCell(null);
      if (!cell) return;
      const cells = (el as TableElement).cells.map((row) => [...row]);
      // Line breaks stay in the cell; empty lines left at the end don't.
      if (cells[cell[0]]) cells[cell[0]][cell[1]] = draft.replace(/\n+$/, "");
      // The row grows when the new text wraps onto more lines than it has room for.
      api.update(el.id, { cells, ...fitRows({ ...(el as TableElement), cells }, el as TableElement) } as Partial<BoardElement>);
      return;
    }
    const patch: Partial<BoardElement> = { text: draft };
    if (el.type === "text") {
      const ta = textareaRef.current;
      if (ta) patch.height = Math.max(el.fontSize ?? 24, ta.scrollHeight / camera.scale);
      if (!draft.trim()) { api.remove([el.id]); return; }
    }
    api.update(el.id, patch);
  };

  const editorStyle = (): React.CSSProperties | undefined => {
    if (!editing) return undefined;
    const s = camera.scale;
    // The field's 2px border counts against its padding, so the words sit where they are drawn and the last line has room.
    const edge = (px: number) => Math.max(0, px - 2);
    if (editing.type === "table" && editingCell) {
      const { xs, ys } = tableGrid(editing as TableElement);
      const [r, c] = editingCell;
      const rh = (ys[r + 1] ?? editing.height) - (ys[r] ?? 0), cw = (xs[c + 1] ?? editing.width) - (xs[c] ?? 0);
      return {
        position: "absolute", left: (editing.x + (xs[c] ?? 0)) * s + camera.x, top: (editing.y + (ys[r] ?? 0)) * s + camera.y,
        // The height and the space above the words are set by the effect below, once the words are laid out.
        width: cw * s, height: rh * s, paddingLeft: 8 * s, paddingRight: 8 * s,
        fontSize: (editing.fontSize ?? 14) * s, lineHeight: 1.25, background: "#ffffff", color: cellPaint(editing as TableElement, r, c).ink ?? editing.textColor ?? "#0f172a",
        fontFamily: fontFamily(editing.font), textAlign: cellStyle(editing as TableElement, r, c).align,
        ...textStyleCss(cellStyle(editing as TableElement, r, c)),
      };
    }
    if (editing.type === "card") {
      const down = valignOffset(textValignOf(editing), editing.height - 46, textHeight(editing, draft, editing.width - 30, editing.fontSize ?? 16, "600"));
      return {
        position: "absolute", left: (editing.x + 14) * s + camera.x, top: (editing.y + 8) * s + camera.y,
        width: (editing.width - 22) * s, height: (editing.height - 40) * s, padding: `${edge((4 + down) * s)}px ${4 * s}px 0`,
        fontSize: (editing.fontSize ?? 16) * s, lineHeight: 1.25, background: "#ffffff", color: editing.textColor ?? "#0f172a",
        fontFamily: fontFamily(editing.font), textAlign: textAlignOf(editing), ...textStyleCss(editing, 600),
      };
    }
    const isFrame = editing.type === "frame";
    const sticky = editing.type === "sticky";
    const pad = (sticky ? stickyPad(editing) : editing.type === "text" ? 0 : 10) * s;
    // A frame's title is edited at the size it is drawn at, which grows when the board is zoomed out.
    const fk = isFrame ? frameTitleZoom(editing, s) : 1;
    const size = isFrame ? FRAME_TITLE_SIZE * fk : sticky ? stickyFontSize(editing, draft) : editing.fontSize ?? 16;
    const titleW = Math.min(editing.width, 320 * fk);
    // Inside a note or a shape the words stay where they are drawn: at its top, middle or bottom.
    const down = isFrame || editing.type === "text" ? 0
      : valignOffset(textValignOf(editing), editing.height - (pad / s) * 2, textHeight(editing, draft, editing.width - (pad / s) * 2, size));
    return {
      position: "absolute",
      left: (isFrame ? editing.x + frameTitleX(editing, titleW) : editing.x) * s + camera.x,
      top: (isFrame ? editing.y - 28 * fk : editing.y) * s + camera.y,
      width: (isFrame ? titleW : editing.width) * s,
      height: isFrame ? 26 * fk * s : editing.type === "text" ? undefined : editing.height * s,
      minHeight: editing.type === "text" ? (editing.fontSize ?? 24) * 1.3 * s : undefined,
      padding: `${edge(pad + down * s)}px ${pad}px ${edge(pad)}px`,
      // A sticky note's editor uses the size its words are drawn at, which shrinks as you type more than fits.
      fontSize: size * s,
      lineHeight: 1.25,
      fontFamily: fontFamily(editing.font),
      ...textStyleCss(editing, isFrame ? 600 : undefined),
      textAlign: textAlignOf(editing),
      background: editing.type === "text" || isFrame ? "rgba(255,255,255,0.9)" : editing.type === "topic" && (editing as TopicElement).level > 0 ? "#ffffff" : editing.fill,
      color: editing.type === "text" ? editing.stroke : editing.textColor ?? (editing.type === "topic" && (editing as TopicElement).level === 0 ? "#ffffff" : "#111827"),
      borderRadius: editing.type === "topic" ? Math.min(editing.height / 2, 28) * s : undefined,
      transform: `rotate(${editing.rotation}deg)`,
      transformOrigin: "top left",
    };
  };

  // The editor is as tall as its words need, so all of them show while typing (never only the first lines): it starts
  // at the item's or the cell's own height and grows past it. In a table cell the words stay at the top, middle or bottom, as drawn.
  useLayoutEffect(() => {
    const ta = textareaRef.current, st = editorStyle();
    if (!ta || !editing || !st) return;
    const BORDER = 4; // 2 px on each side, inside the height
    const base = typeof st.height === "number" ? st.height : typeof st.minHeight === "number" ? st.minHeight : 0;
    const cell = editing.type === "table" && !!editingCell, pad = 4 * camera.scale;
    if (cell) ta.style.paddingTop = ta.style.paddingBottom = `${pad}px`;
    ta.style.height = "0px";
    const need = ta.scrollHeight + BORDER, height = Math.max(base, need);
    // The words stay where the cell draws them: at its top, middle or bottom.
    if (cell) ta.style.paddingTop = `${pad + valignOffset(textValignOf(editing), height, need)}px`;
    ta.style.height = `${height}px`;
  });

  // ── Render ───────────────────────────────────────────────────────────────
  const lineCursor = gesture?.kind === "tableLine" ? gesture.axis : lineHover;
  const cursor = dupGhost ? "copy" : edgeHover && !gesture ? "pointer" : lineCursor ? (lineCursor === "col" ? "col-resize" : "row-resize") : gesture?.kind === "pan" ? "grabbing" : tool === "hand" || spaceDown ? "grab" : tool === "select" ? "default" : tool === "eraser" ? "none" : "crosshair";
  const s = camera.scale;
  // The screenshot tool's preview: the box being dragged, else the part a taken picture shows, else what a click here would take.
  const snipMark: { target: SnipTarget; taken?: boolean; label?: string } | null = (() => {
    if (tool !== "snip") return null;
    const say = (t: SnipTarget) => {
      if (t.of === "area") { const px = snipPixels(t.rect); return `${px.width} × ${px.height} px`; }
      return t.of === "frame" ? tr("Click to capture this frame") : t.of === "item" ? tr("Click to capture this item") : tr("Click to capture the whole view, or drag over a part");
    };
    if (gesture?.kind === "marquee" && gesture.snip) {
      const target = snipFor(normRect(gesture.x0, gesture.y0, gesture.x1, gesture.y1), gesture.hit);
      return { target, label: target.of === "area" ? say(target) : undefined };
    }
    if (props.snipShown) return { target: { rect: props.snipShown, of: "area" }, taken: true };
    if (!snipOver || gesture) return null;
    const target = snipFor(null, snipOver.id);
    return { target, label: say(target) };
  })();
  // Grid dots shrink with the zoom, and the spacing doubles when they'd get too dense.
  const gridSize = gridStep(s);
  const dotR = Math.max(0.45, Math.min(1.3, 1.1 * Math.sqrt(s)));
  const gridColor = dark ? "#334155" : "#cbd5e1";
  const gridImage = props.grid === "none" || s <= 0.06 ? undefined
    : props.grid === "lines" ? `linear-gradient(to right, ${gridColor}80 1px, transparent 1px), linear-gradient(to bottom, ${gridColor}80 1px, transparent 1px)`
    : `radial-gradient(circle, ${gridColor} ${dotR}px, transparent ${dotR + 0.5}px)`;
  // Width × height of a single selected item, shown under it.
  const sized = props.showDimensions && selection.length === 1 && !gesture ? byId.get(selection[0]) : undefined;
  const sizedBox = sized && sized.type !== "connector" && sized.type !== "pen" ? bounds(sized) : null;
  // In real units when the item sits on a scaled plan (or the board has a scale), otherwise in board pixels.
  const sizeLabel = (b: SizeBox) => {
    const k = metersPerPxAt(elements, { x: b.x + b.width / 2, y: b.y + b.height / 2 }, boardScale);
    return k ? `${formatLength(b.width * k, unit)} × ${formatLength(b.height * k, unit)}` : `${Math.round(b.width)} × ${Math.round(b.height)}`;
  };
  const peerSel = peers.flatMap((p) => (p.selection ?? []).map((id) => ({ id, color: p.color })));

  // Element nodes get the same handler functions on every render, so a pan or zoom doesn't redraw them.
  const handlers = useRef({ onDragStart, onDragMove, onDragEnd, onTransform, onTransformEnd, startEdit, resizeBound });
  handlers.current = { onDragStart, onDragMove, onDragEnd, onTransform, onTransformEnd, startEdit, resizeBound };
  const stable = useMemo(() => ({
    onDragStart: (id: string, evt?: MouseEvent | PointerEvent | TouchEvent) => handlers.current.onDragStart(id, evt),
    onDragMove: (id: string, evt?: MouseEvent | PointerEvent | TouchEvent) => handlers.current.onDragMove(id, evt),
    onDragEnd: (id: string) => handlers.current.onDragEnd(id),
    onTransformEnd: (id: string) => handlers.current.onTransformEnd(id),
    onDblClick: (id: string) => handlers.current.startEdit(id),
    boundBox: (o: TrBox, n: TrBox) => handlers.current.resizeBound(o, n),
    // Konva hands the pointer event only to this one: note whether Alt is held to resize without snapping.
    anchorBound: (_old: Konva.Vector2d, pos: Konva.Vector2d, e: { altKey?: boolean }) => { resizeAlt.current = !!e?.altKey; return pos; },
    transform: () => handlers.current.onTransform(),
    endTransform: () => setGuides([]),
  }), []);
  // Dark-mode copies are kept per element, so an unchanged element stays the same object.
  const darkCopies = useRef(new WeakMap<BoardElement, BoardElement>());
  // A redraw in the middle of a drag (smart guides, a peer's edit) keeps connectors on the dragged items.
  const liveById = liveRef.current ? withLive(byId, liveRef.current) : byId;
  const shown = (raw: BoardElement) => {
    if (!dark) return raw;
    let d = darkCopies.current.get(raw);
    if (!d) { d = forDark(raw); darkCopies.current.set(raw, d); }
    return d;
  };
  // Lines into AI image nodes are drawn as wires.
  const wires = useMemo(() => flowWires(elements), [elements]);
  // A connector's path and dash are kept while it and its ends are unchanged: a new array would make Konva redraw the
  // whole board whenever the canvas re-renders.
  const connectorCache = useRef(new Map<string, { c: ConnectorElement; a?: BoardElement; b?: BoardElement; v: { points: number[]; bezier: boolean; dash?: number[] } }>());
  const connectorView = (c: ConnectorElement) => {
    // Ends are read from liveById, so a redraw mid-drag keeps the connector on the dragged items.
    // While duplicating, only lines between copied items follow the drag; the rest stay on the originals.
    const ends = dupGhost && !dupGhost.has(c.id) ? byId : liveById;
    const a = c.from.id ? ends.get(c.from.id) : undefined, b = c.to.id ? ends.get(c.to.id) : undefined;
    const hit = connectorCache.current.get(c.id);
    if (hit && hit.c === c && hit.a === a && hit.b === b) return hit.v;
    const w = (c.weight ?? 2) / 2;
    const v = { ...connectorPath(c, ends), dash: c.pattern === "dashed" ? [10 * w, 7 * w] : c.pattern === "dotted" ? [0.1, 6 * w] : undefined };
    if (connectorCache.current.size > 5000) connectorCache.current.clear();
    connectorCache.current.set(c.id, { c, a, b, v });
    return v;
  };
  // Only items in or near the view are drawn (and their pictures loaded): half a screen of margin on every side,
  // so items are ready before they scroll in. Selected, edited and playing items are always kept.
  const view = useMemo(() => {
    const w = size.width / s, h = size.height / s, m = Math.max(w, h) * perf.margin;
    return { x: -camera.x / s - m, y: -camera.y / s - m, width: w + m * 2, height: h + m * 2 };
  }, [camera.x, camera.y, s, size.width, size.height, perf.margin]);
  const drawn = useMemo(() => {
    if (exportRects === "all") return elements;
    const rects = exportRects ? [view, ...exportRects] : [view];
    const keep = new Set<string>(selection);
    if (editingId) keep.add(editingId);
    pinned?.forEach((id) => keep.add(id));
    return elements.filter((e) => e.type === "video" || keep.has(e.id) || rects.some((r) => intersects(r, worldBox(e, byId))));
  }, [elements, byId, view, exportRects, selection, editingId, pinned]);
  drawnCount.current = drawn.length;
  cullBoxes.current = useMemo(() => {
    if (exportRects) return null;
    const m = new Map<string, CullBox>();
    for (const e of drawn) {
      if (e.type === "text") {
        // Text can run on below its box: its box is measured from the node once and kept for as long as the item is unchanged.
        let b = textBoxes.current.get(e);
        if (!b) textBoxes.current.set(e, (b = { ...worldBox(e, byId), nx: e.x, ny: e.y, measure: true }));
        m.set(e.id, b);
        continue;
      }
      const b = worldBox(e, byId);
      // A curved or angled connector swings outside the box around its two ends.
      const grow = e.type === "connector" ? Math.max(b.width, b.height) * 0.3 + 80 : 0;
      m.set(e.id, { x: b.x - grow, y: b.y - grow, width: b.width + grow * 2, height: b.height + grow * 2, nx: e.x, ny: e.y, line: e.type === "connector" || undefined });
    }
    return m;
  }, [drawn, byId, exportRects]);
  // Pictures drawn at no more than their preview's size use the preview (never in an export, which wants every pixel).
  // Lighter levels stretch the preview further before loading the full picture.
  const isSmall = (el: BoardElement) => {
    if (exportRects) return false;
    if (el.type === "gen") return el.width * s * pixelRatio <= THUMB_SIDE * perf.previewStretch;
    // A model's picture is 960 px wide: its preview does when the item is drawn small.
    if (el.type === "model") return Math.max(el.width, el.height) * s * pixelRatio <= THUMB_SIDE * perf.previewStretch;
    if (el.type !== "image") return false;
    const c = (el as ImageElement).crop;
    const shown = Math.max(el.width / (c?.width || 1), el.height / (c?.height || 1));
    return shown * s * pixelRatio <= THUMB_SIDE * perf.previewStretch;
  };
  /**
   * During an Alt-drag, an item being copied is drawn twice: a still copy where it started (not listening, so clicks go through it),
   * just under the one the pointer is pulling away. The still copy looks like the original, which is what it will be once dropped.
   */
  // The copy coming off: for a moment the dragged copy fades from solid to see-through and the original it leaves swells a
  // little and settles (peelPose). Set straight on the nodes, frame by frame, so nothing re-renders while the drag goes on.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!dupGhost || !stage || !landMotionRef.current || dupGhost.size > PEEL_MAX || drawnCount.current > LAND_LIFT_MAX_DRAWN) return;
    const cam = cameraRef.current;
    const parts = [...dupGhost].flatMap((id) => {
      const node = nodeOf(id);
      if (!node) return [];
      const el = byId.get(id), left = nodeOf(`${id}~left`);
      // The dragged copy is already drawn see-through; `to` is that, and it starts from the item as it was.
      return [{ node, left, to: node.opacity(), grow: el && left ? landGrow(Math.max(el.width, el.height) * cam.scale) : 0 }];
    });
    if (!parts.length) return;
    const start = performance.now();
    let raf = 0;
    const tick = () => {
      const p = (performance.now() - start) / PEEL_MS;
      for (const it of parts) {
        const pose = peelPose(p, it.grow);
        it.node.opacity(it.to * (1 + (1 / GHOST_OPACITY - 1) * pose.solid));
        it.left?.setAttrs({ scaleX: pose.scale, scaleY: pose.scale });
      }
      mainLayerRef.current?.batchDraw();
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      // Let go before it finished: the copies are drawn as they should be from here on.
      for (const it of parts) { it.node.opacity(it.to); it.left?.setAttrs({ scaleX: 1, scaleY: 1 }); }
    };
  }, [dupGhost]); // eslint-disable-line react-hooks/exhaustive-deps

  const withStill = (raw: BoardElement, drawnItem: React.ReactNode) => {
    // Always the same shape (still copy or nothing, then the item), so starting a drag never remounts the node being dragged.
    let still: React.ReactNode = null;
    const el = dupGhost?.has(raw.id) ? shown(raw) : null;
    if (!el || (el.type === "connector" && props.showConnectors === false)) { /* nothing left behind */ }
    else if (el.type === "connector") {
      const c = el as ConnectorElement;
      const { points, bezier } = connectorPath(c, byId);
      const w = (c.weight ?? 2) / 2;
      const wire = bezier && points.length >= 8 ? wires.get(c.id) : undefined;
      still = wire ? <FlowWire key={`${c.id}~still`} listening={false} points={points} wire={wire} weight={c.weight} dark={dark} captioned={!!c.text} /> : (
        <Arrow key={`${c.id}~still`} listening={false} points={points} bezier={bezier} lineJoin="round" lineCap="round"
          dash={c.pattern === "dashed" ? [10 * w, 7 * w] : c.pattern === "dotted" ? [0.1, 6 * w] : undefined}
          stroke={c.stroke} fill={c.stroke} strokeWidth={c.weight ?? 2} pointerLength={arrowSize(c.weight)} pointerWidth={arrowSize(c.weight)}
          pointerAtBeginning={c.arrowStart} pointerAtEnding={c.arrowEnd} />
      );
    } else {
      still = (
        <Group key={`${el.id}~still`} id={`${el.id}~left`} listening={false} {...aroundCenter(bounds(el))}>
          <ElementNode el={{ ...el, id: `${el.id}~still` } as BoardElement} dark={dark} measure={measureLabel(el)}
            zoom={el.type === "dimension" || el.type === "area" || el.type === "frame" ? s : 1} small={isSmall(el)} selected={false} draggable={false} editing={false}
            due={el.type === "calendar" ? dueOnDays : undefined} gevents={el.type === "calendar" ? gEventsByDay.get(el.id) : undefined} room={el.type === "embed" ? props.callRooms?.get(el.id) : undefined}
            onDragStart={noop} onDragMove={noop} onDragEnd={noop} onTransformEnd={noop} onDblClick={noop} />
        </Group>
      );
    }
    return <Fragment key={raw.id}>{still}{drawnItem}</Fragment>;
  };

  // ── Table lines ──────────────────────────────────────────────────────────
  // The table whose line is being dragged is drawn with the sizes the drag gives it until they are saved.
  const tableLive = (el: BoardElement): BoardElement => {
    if (gesture?.kind !== "tableLine" || gesture.id !== el.id || !gesture.moved) return el;
    return gesture.axis === "col" ? { ...el, colWidths: gesture.shares } as BoardElement : { ...el, rowHeights: gesture.shares, height: gesture.height } as BoardElement;
  };
  const startTableLine = (e: KonvaEventObject<PointerEvent>, t: TableElement, axis: "col" | "row", index: number) => {
    if (e.evt.button !== 0 || pinching() || tool !== "select" || spaceDown) return;
    e.cancelBubble = true;
    if (editingId) commitEdit();
    const p = pointerWorld();
    if (!p) return;
    // Where a column line meets a row line both strips are under the finger: the nearer line is the one taken.
    const { xs, ys } = tableGrid(t);
    const near = (ls: number[], v: number, from: number, to: number) => {
      let best = -1, dist = Infinity;
      for (let i = from; i <= to; i++) { const d = Math.abs(ls[i] - v); if (d < dist) { dist = d; best = i; } }
      return { index: best - 1, dist };
    };
    const nc = near(xs, p.x - t.x, 1, xs.length - 2), nr = near(ys, p.y - t.y, 1, ys.length - 1);
    if (nc.index >= 0 && nc.dist < nr.dist) { axis = "col"; index = nc.index; }
    else if (nr.index >= 0 && nr.dist <= nc.dist) { axis = "row"; index = nr.index; }
    const shares = axis === "col" ? tracks(t.colWidths, tableGrid(t).cols) : tracks(t.rowHeights, tableGrid(t).rows);
    setGesture({ kind: "tableLine", id: t.id, axis, index, start: axis === "col" ? p.x : p.y, shares, height: t.height, moved: false });
  };
  // Every line inside a table, and the line under its last row, can be dragged: an invisible strip along each, wider on a
  // selected table so a finger finds it. Lines too close together on screen to grab are left out.
  const tableLines = canEdit && tool === "select" && !presenting && !onVote && !spaceDown ? elements.map((raw) => {
    if (raw.type !== "table" || raw.locked || raw.rotation || hiddenIds?.has(raw.id) || editingId === raw.id) return null;
    const t = tableLive(raw) as TableElement;
    const { xs, ys } = tableGrid(t);
    const sel = selected.has(t.id);
    // Picked cells are tinted and outlined; a cell that was only clicked along with its table has a dashed outline.
    const pick = sel && props.tableCell?.id === t.id && selection.length === 1 ? props.tableCell : null;
    const block = pickRange(pick, t);
    // While cells are picked the strips are thin again, so a drag across cells doesn't catch a line on its way.
    const hit = (sel && !block ? 22 : 9) / s;
    const active = gesture?.kind === "tableLine" && gesture.id === t.id ? gesture : null;
    const strip = (axis: "col" | "row", index: number, at: number, room: number) => {
      if (room * s < 14) return null;
      const on = active?.axis === axis && active.index === index;
      const box = axis === "col"
        ? { x: t.x + at - hit / 2, y: t.y, width: hit, height: t.height }
        : { x: t.x, y: t.y + at - hit / 2, width: t.width, height: hit };
      return (
        <Group key={`${axis}${index}`}>
          <Rect {...box} fill="rgba(0,0,0,0)" name="table-line"
            onPointerDown={(e) => startTableLine(e, t, axis, index)}
            onMouseEnter={() => setLineHover(axis)} onMouseLeave={() => setLineHover(null)} />
          {on && <Line points={axis === "col" ? [t.x + at, t.y, t.x + at, t.y + t.height] : [t.x, t.y + at, t.x + t.width, t.y + at]}
            stroke="#14a38b" strokeWidth={2 / s} listening={false} />}
        </Group>
      );
    };
    return (
      <Group key={`lines-${t.id}`}>
        {block && (
          <Rect x={t.x + xs[block.c0]} y={t.y + ys[block.r0]} width={xs[block.c1 + 1] - xs[block.c0]} height={ys[block.r1 + 1] - ys[block.r0]}
            fill="rgba(20,163,139,0.14)" stroke="#14a38b" strokeWidth={2 / s} listening={false} />
        )}
        {!block && pick && xs[pick.c + 1] !== undefined && ys[pick.r + 1] !== undefined && (
          <Rect x={t.x + xs[pick.c]} y={t.y + ys[pick.r]} width={xs[pick.c + 1] - xs[pick.c]} height={ys[pick.r + 1] - ys[pick.r]}
            stroke="#14a38b" strokeWidth={2 / s} dash={[6 / s, 4 / s]} listening={false} />
        )}
        {xs.slice(1, -1).map((x, i) => strip("col", i, x, Math.min(x - xs[i], xs[i + 2] - x)))}
        {ys.slice(1).map((y, i) => strip("row", i, y, y - ys[i]))}
      </Group>
    );
  }) : null;

  // ── Names of cells ───────────────────────────────────────────────────────
  // While an equation is being typed, and while cells of a table that has equations are picked, the table shows the
  // letter of each column above it and the number of each row before it: the names equations call cells by (B2).
  const tableNames = canEdit && !presenting ? (() => {
    const t = (editing?.type === "table" && editingCell ? editing : cellPick()?.t) as TableElement | undefined;
    if (!t || t.rotation || hiddenIds?.has(t.id)) return null;
    if (!(editing === t ? isFormula(draft) || draft.trim() === "=" : t.cells.some((row) => row.some(isFormula)))) return null;
    const { xs, ys } = tableGrid(t);
    const fs = 11 / s, on = editing === t ? editingCell : null;
    const tag = (key: string, x: number, y: number, width: number, height: number, text: string, hot: boolean, align: "center" | "right") => (
      <KText key={key} x={x} y={y} width={width} height={height} text={text} fontSize={fs} fontStyle={hot ? "bold" : "normal"} align={align} verticalAlign="middle"
        fill={hot ? "#0f766e" : dark ? "#94a3b8" : "#64748b"} wrap="none" listening={false} />
    );
    return (
      <Group key={`names-${t.id}`} x={t.x} y={t.y} listening={false}>
        {xs.slice(0, -1).map((x, c) => (xs[c + 1] - x) * s < 16 ? null : tag(`c${c}`, x, -18 / s, xs[c + 1] - x, 16 / s, columnName(c), on?.[1] === c, "center"))}
        {ys.slice(0, -1).map((y, r) => (ys[r + 1] - y) * s < 12 ? null : tag(`r${r}`, -52 / s, y, 40 / s, ys[r + 1] - y, String(r + 1), on?.[0] === r, "right"))}
      </Group>
    );
  })() : null;

  // ── Table edge buttons ───────────────────────────────────────────────────
  // A selected table, and the one under the mouse, has a + and a − outside its right edge (columns) and under its bottom
  // edge (rows). They keep their size on screen at any zoom and are bigger for fingers.
  const tableEdges = canEdit && tool === "select" && !presenting && !onVote && !spaceDown && !gesture ? elements.map((raw) => {
    if (raw.type !== "table" || raw.locked || hiddenIds?.has(raw.id) || editingId === raw.id) return null;
    const sel = selection.length === 1 && selection[0] === raw.id;
    if (!sel && (tableHover !== raw.id || selected.has(raw.id))) return null;
    const t = raw as TableElement;
    const { rows, cols } = tableGrid(t);
    const ui = edgeControls(t.width, t.height, s, coarsePointer());
    const ink = dark ? "#e2e8f0" : "#334155", paper = dark ? "#1e293b" : "#ffffff", rule = dark ? "#475569" : "#cbd5e1";
    const act = (b: EdgeButton) => {
      const edit = changeTracks(t, b.axis, b.by);
      if (!edit) return;
      api.update(t.id, edit as unknown as Partial<BoardElement>);
      if (!sel) setSelection(withGroups([t.id], elements));
    };
    return (
      <Group key={`edges-${t.id}`} x={t.x} y={t.y} rotation={t.rotation ?? 0}>
        {ui.pills.map((pill, i) => (
          <Rect key={`p${i}`} {...pill} cornerRadius={ui.size / 2} fill={paper} stroke={rule} strokeWidth={1 / s}
            shadowColor="#0f172a" shadowOpacity={0.12} shadowBlur={6} shadowOffsetY={1} shadowForStrokeEnabled={false}
            onPointerDown={(e) => { e.cancelBubble = true; }} />
        ))}
        {ui.buttons.map((b) => {
          const key = `${t.id}:${b.axis}${b.by}`, off = b.by < 0 && (b.axis === "row" ? rows : cols) <= 1, on = edgeHover === key && !off;
          const arm = ui.size * 0.22;
          return (
            <Group key={key} x={b.x} y={b.y} opacity={off ? 0.3 : 1} name="table-edge"
              onPointerDown={(e) => { e.cancelBubble = true; }}
              onClick={(e) => { if (e.evt.button === 0 && !off) act(b); }} onTap={() => { if (!off) act(b); }}
              onMouseEnter={() => setEdgeHover(key)} onMouseLeave={() => setEdgeHover((k) => (k === key ? null : k))}>
              <Circle radius={ui.size / 2 - 2 / s} fill={on ? "#14a38b" : "rgba(0,0,0,0)"} />
              <Line points={[-arm, 0, arm, 0]} stroke={on ? "#ffffff" : ink} strokeWidth={1.8 / s} lineCap="round" listening={false} />
              {b.by > 0 && <Line points={[0, -arm, 0, arm]} stroke={on ? "#ffffff" : ink} strokeWidth={1.8 / s} lineCap="round" listening={false} />}
            </Group>
          );
        })}
      </Group>
    );
  }) : null;

  // A table whose cells are picked stays put: drags on it pick cells.
  const pickedCells = cellPick();
  /** One item as the board draws it. `coming`: on the layer above the board while it comes down (it can't be picked up yet). */
  const drawItem = (raw: BoardElement, coming = false): React.ReactNode => {
    if (erasing?.has(raw.id)) {
      if (!preciseEraser || gesture?.kind !== "erase") return null;
      // Precise eraser: show what will be left of the stroke as the eraser moves over it.
      const pen = shown(raw) as PenElement;
      const left = erasePieces(pen, gesture.path, eraserRadius()) ?? [{ points: pen.points, pressures: pen.pressures }];
      return (
        <Group key={raw.id} x={pen.x} y={pen.y} rotation={pen.rotation ?? 0} listening={false}>
          {left.map((piece, i) => (
            <PenStroke key={i} points={piece.points} pressures={piece.pressures} stroke={pen.stroke} width={pen.strokeWidth} tip={pen.tip} opacity={pen.opacity ?? 1} />
          ))}
        </Group>
      );
    }
    const el = tableLive(shown(raw));
    // The copy an Alt-drag is pulling along is faint until it is dropped; the still one left behind looks like the original.
    const ghost = !!dupGhost?.has(raw.id);
    if (el.type === "connector") {
      if (props.showConnectors === false) return null;
      const c = el as ConnectorElement;
      const { points: pts, bezier, dash } = connectorView(c);
      const sel = selected.has(c.id);
      const wire = bezier && pts.length >= 8 ? wires.get(c.id) : undefined;
      const arrow = wire ? (
        <FlowWire key={c.id} id={c.id} points={pts} wire={wire} weight={c.weight} selected={sel} dark={dark} busy={genBusy(wire.node)}
          captioned={!!c.text} opacity={ghost ? GHOST_OPACITY : 1} />
      ) : (
        <Arrow key={c.id} id={c.id} name="connector" points={pts} bezier={bezier} lineJoin="round"
          dash={dash} stroke={sel ? "#0f8573" : c.stroke} fill={sel ? "#0f8573" : c.stroke}
          strokeWidth={c.weight ?? 2} hitStrokeWidth={Math.max(16, (c.weight ?? 2) + 8)} pointerLength={arrowSize(c.weight)} pointerWidth={arrowSize(c.weight)}
          pointerAtBeginning={c.arrowStart} pointerAtEnding={c.arrowEnd} lineCap="round" opacity={ghost ? GHOST_OPACITY : 1} />
      );
      if (!c.text) return arrow;
      // A caption (from Miro, say) sits on the middle of the line, on a patch of the board's color.
      const mid = pathMiddle(pts, bezier), fs = c.fontSize ?? 14;
      return [
        arrow,
        <KLabel key={`${c.id}-caption`} x={mid.x} y={mid.y} offsetY={fs * 0.75} listening={false} opacity={ghost ? GHOST_OPACITY : 1}
          ref={(l) => { if (l) l.offsetX(l.getText().width() / 2); }}>
          <Tag fill={dark ? DARK_BOARD : props.background ?? "#f8fafc"} cornerRadius={3} />
          <KText text={c.text} fontSize={fs} padding={3} fill={c.textColor ?? (dark ? "#e2e8f0" : "#1a1a1a")} align="center" />
        </KLabel>,
      ];
    }
    return (
      <ElementNode key={el.id} el={el} dark={dark} showAuthor={props.showAuthors} measure={measureLabel(el)} pdfMarks={el.type === "image" ? props.pdfMarksOf?.(el as ImageElement) : undefined}
        zoom={el.type === "dimension" || el.type === "area" || el.type === "frame" ? s : 1} small={isSmall(el)} editingCell={editingId === el.id ? editingCell : null} selected={selected.has(el.id)} editing={editingId === el.id && el.type !== "frame" ? true : editingId === el.id} ghost={ghost}
        draggable={!coming && canEdit && tool === "select" && !spaceDown && !el.locked && editingId !== el.id && !onVote && !presenting && pickedCells?.t.id !== el.id}
        hidden={hiddenIds?.has(el.id) ?? false} due={el.type === "calendar" ? dueOnDays : undefined} gevents={el.type === "calendar" ? gEventsByDay.get(el.id) : undefined} room={el.type === "embed" ? props.callRooms?.get(el.id) : undefined}
        onDragStart={stable.onDragStart} onDragMove={stable.onDragMove} onDragEnd={stable.onDragEnd} onTransformEnd={stable.onTransformEnd} onDblClick={stable.onDblClick} />
    );
  };

  return (
    <div
      ref={containerRef}
      data-board-canvas
      className="absolute inset-0 overflow-hidden"
      style={{
        cursor,
        touchAction: "none",
        // Dark mode keeps its own canvas color; the board's background color applies in light mode.
        backgroundColor: dark ? DARK_BOARD : props.background ?? "#f8fafc",
        backgroundImage: gridImage,
        backgroundSize: `${gridSize}px ${gridSize}px`,
        backgroundPosition: `${camera.x}px ${camera.y}px`,
        ["--cam-x" as string]: `${cssNum(camera.x)}px`,
        ["--cam-y" as string]: `${cssNum(camera.y)}px`,
        ["--cam-s" as string]: cssNum(camera.scale, 6),
      }}
      onPointerLeave={(e) => { api.setCursor(null); if (!(props.placing && e.pointerType !== "mouse")) setGhostPt(null); setHover(null); setEraserPt(null); setTableHover(null); setEdgeHover(null); setSnipOver(null); }}
      onMouseDown={(e) => {
        // Clicking the canvas must not move focus to <body>: that would blur a text editor
        // the click just opened. Release focus from any other field so shortcuts keep working.
        if (!(e.target instanceof HTMLCanvasElement)) return;
        e.preventDefault();
        const active = document.activeElement as HTMLElement | null;
        if (active && active !== textareaRef.current && active !== document.body) active.blur();
      }}
    >
      <Stage
        ref={stageRef}
        width={size.width}
        height={size.height}
        x={camera.x}
        y={camera.y}
        scaleX={s}
        scaleY={s}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onContextMenu={(e) => e.evt.preventDefault()}
      >
        <Layer ref={mainLayerRef}>
          {drawn.map((raw) => withStill(raw, landingIds.has(raw.id) ? null : drawItem(raw)))}
          {tableLines}
          {tableEdges}
          {tableNames}
          {/* Props that are new objects on every render would redraw the whole board each time the canvas re-renders. */}
          <Transformer ref={trRef} rotateEnabled flipEnabled={false}
            rotationSnaps={shiftHeld ? SNAPS_45 : SNAPS_90} rotationSnapTolerance={shiftHeld ? 22.5 : 4} anchorSize={9} borderStroke="#0f8573" anchorStroke="#0f8573" anchorCornerRadius={2}
            ignoreStroke boundBoxFunc={stable.boundBox} anchorDragBoundFunc={stable.anchorBound} onTransform={stable.transform} onTransformEnd={stable.endTransform} />
        </Layer>
        <Layer listening={false} ref={overlayLayerRef}>
          {landings.map((l) => l.units.map((u, i) => {
            const k = `${l.key}-${i}`, cx = u.box.x + u.box.width / 2, cy = u.box.y + u.box.height / 2;
            const inUnit = u.ids.length > 1 ? new Set(u.ids) : null;
            const items = inUnit ? elements.filter((e) => inUnit.has(e.id)) : [byId.get(u.ids[0])].filter((e): e is BoardElement => !!e);
            const reg = (part: "group" | "shadow") => (n: Konva.Node | null) => {
              const cur = landNodes.current.get(k) ?? {};
              if (n) landNodes.current.set(k, { ...cur, [part]: n });
              else if (cur[part]) { const { [part]: _gone, ...rest } = cur; if (Object.keys(rest).length) landNodes.current.set(k, rest); else landNodes.current.delete(k); }
            };
            // They start invisible, a little above the board (a dropped copy: as it was dragged); the landing loop moves them
            // from the next frame on.
            const k0 = l.drop ? 1 : 1 + u.grow;
            return (
              <Fragment key={k}>
                <Shape ref={reg("shadow")} sceneFunc={landShadowScene} bx={u.box.x} by={u.box.y} bw={u.box.width} bh={u.box.height}
                  oval={u.oval} dark={dark} lift={l.drop ? 0.35 : 1} strength={0} k={k0} />
                <Group ref={reg("group")} x={cx} y={cy} offsetX={cx} offsetY={cy} scaleX={k0} scaleY={k0} opacity={l.drop ? GHOST_OPACITY : 0}>
                  {items.map((raw) => drawItem(raw, true))}
                </Group>
              </Fragment>
            );
          }))}
          {/* The outlines that answer a selection; its children are added in code, never by React. */}
          <Group ref={pulseGroupRef} listening={false} />
          {selection.map((id) => {
            const el = byId.get(id);
            if (!el || el.type === "connector" || (canEdit && !el.locked)) return null;
            return <Rect key={id} x={el.x - 4} y={el.y - 4} width={el.width + 8} height={el.height + 8} stroke="#0f8573" strokeWidth={1.5 / s} dash={[6 / s, 4 / s]} />;
          })}
          {peerSel.map(({ id, color }) => {
            const el = byId.get(id);
            if (!el || el.type === "connector") return null;
            return <Rect key={`${id}-${color}`} x={el.x - 6} y={el.y - 6} width={el.width + 12} height={el.height + 12} stroke={color} strokeWidth={2 / s} cornerRadius={4} />;
          })}
          {badges && Array.from(badges.entries()).map(([id, b]) => {
            const el = byId.get(id);
            if (!el || (!b.count && !b.mine)) return null;
            const r = 14 / s;
            return (
              <Group key={`vote-${id}`} x={el.x + el.width} y={el.y}>
                <Circle radius={r} fill={b.mine ? "#0f8573" : "#334155"} stroke="white" strokeWidth={2 / s} />
                <KText text={String(b.count || b.mine)} fontSize={13 / s} fontStyle="bold" fill="white" width={r * 2} height={r * 2} x={-r} y={-r} align="center" verticalAlign="middle" />
              </Group>
            );
          })}
          {gesture?.kind === "marquee" && !gesture.snip && (
            <Rect {...normRect(gesture.x0, gesture.y0, gesture.x1, gesture.y1)} fill="rgba(20,163,139,0.08)" stroke="#14a38b" strokeWidth={1 / s} />
          )}
          {gesture?.kind === "shape" && (() => {
            // While dragging (or holding a finger down on a phone), the ghost is the real shape at the size it will be put down.
            const el = shapeFromDrag(gesture);
            return (
              <Group listening={false}>
                <Group opacity={0.55}>
                  <ElementNode el={el} draggable={false} editing={false} selected={false} zoom={s}
                    onDragStart={() => {}} onDragMove={() => {}} onDragEnd={() => {}} onTransformEnd={() => {}} onDblClick={() => {}} />
                </Group>
                <Rect x={el.x} y={el.y} width={el.width} height={el.height} stroke="#0f8573" dash={[6 / s, 4 / s]} strokeWidth={1.5 / s} />
              </Group>
            );
          })()}
          {gesture?.kind === "connector" && (() => {
            const preview = {
              from: { id: gesture.fromId, side: gesture.fromSide, x: gesture.x0, y: gesture.y0 },
              to: { id: gesture.toId, side: gesture.toSide, x: gesture.x1, y: gesture.y1 }, style: props.connectorStyle,
            } as ConnectorElement;
            const { points, bezier } = connectorPath(preview, byId);
            return <Arrow points={points} bezier={bezier} stroke="#0f8573" fill="#0f8573" strokeWidth={2} dash={[8, 6]} />;
          })()}
          {tool === "eraser" && eraserPt && (
            <Circle x={eraserPt.x} y={eraserPt.y} radius={eraserRadius()} stroke="#64748b" strokeWidth={1.5 / s}
              fill="rgba(148,163,184,0.15)" listening={false} />
          )}
          {gesture?.kind === "pen" && (
            // Shown smoothed as it is drawn, so the line you see is the line that gets saved.
            // The stroke grows in place, so it is copied for Konva to see a new line.
            <LivePen register={registerLivePen} render={() => (
              <PenStroke {...penLine({ points: gesture.points.slice(), pressures: gesture.pressures?.slice() })} stroke={dark ? darkInk(tipColor(gesture.tip, penColor)) : tipColor(gesture.tip, penColor)} width={penWidth} tip={gesture.tip}
                opacity={TIP_BY_ID[gesture.tip].opacity} />
            )} />
          )}
          {gesture?.kind === "line" && (
            <>
              <Line points={[gesture.x0, gesture.y0, gesture.x1, gesture.y1]}
                stroke={gesture.purpose === "wall" ? "#374151" : gesture.purpose === "calibrate" ? "#7c3aed" : "#be123c"}
                strokeWidth={gesture.purpose === "wall" ? 6 / s : 2 / s} dash={gesture.purpose === "wall" ? undefined : [6 / s, 4 / s]} />
              <KText x={gesture.x1 + 10 / s} y={gesture.y1 + 10 / s} text={livePreview(gesture.x0, gesture.y0, gesture.x1, gesture.y1)}
                fontSize={13 / s} fill="#111827" fontStyle="600" />
            </>
          )}
          {gesture?.kind === "area" && gesture.wall && (
            <>
              <Line points={[...gesture.points, gesture.cx, gesture.cy]} stroke="#374151" opacity={0.75} lineJoin="miter" lineCap="square"
                strokeWidth={(() => { const k = metersPerPxAt(elements, { x: gesture.cx, y: gesture.cy }, boardScale); return k ? 0.2 / k : 10; })()} />
              <Circle x={gesture.points[0]} y={gesture.points[1]} radius={5 / s} fill="#0f766e" />
              <KText x={gesture.cx + 12 / s} y={gesture.cy + 12 / s} fontSize={12 / s} fill="#374151"
                text={livePreview(gesture.points[gesture.points.length - 2], gesture.points[gesture.points.length - 1], gesture.cx, gesture.cy) + ("\n" + tr("Click for corners. Double-click or Enter to finish, click the first point to close"))} />
            </>
          )}
          {gesture?.kind === "area" && !gesture.wall && (
            <>
              <Line points={[...gesture.points, gesture.cx, gesture.cy]} closed fill="rgba(20,163,139,0.12)" stroke="#0f766e" strokeWidth={1.5 / s} dash={[6 / s, 4 / s]} />
              <Circle x={gesture.points[0]} y={gesture.points[1]} radius={5 / s} fill="#0f766e" />
              <KText x={gesture.cx + 12 / s} y={gesture.cy + 12 / s} fontSize={12 / s} fill="#0f766e"
                text={gesture.points.length >= 4 ? tr("Double-click, press Enter or click the first point to finish") : tr("Click to add corners")} />
            </>
          )}
          {guides.map((g, i) => (
            <Line key={`guide${i}`} points={g} stroke="#e11d48" strokeWidth={1 / s} listening={false} />
          ))}
          {ghostFor && ghostPt && (!gesture || gesture.kind === "place" || (props.placing && gesture.kind === "pan")) && (
            <Group x={ghostPt.x} y={ghostPt.y} listening={false}>
              <Group opacity={0.55}>
                {[ghostFor, ...ghostWith].map((g) => (
                  <ElementNode key={g.id} el={g} draggable={false} editing={false} selected={false} zoom={s}
                    onDragStart={() => {}} onDragMove={() => {}} onDragEnd={() => {}} onTransformEnd={() => {}} onDblClick={() => {}} />
                ))}
              </Group>
              {props.placing && touchPlacing && (() => {
                // A touch preview waits on the board to be dragged: outline it so it reads as something to pick up.
                const xs = [ghostFor, ...ghostWith], pad = 8 / s;
                const x0 = Math.min(...xs.map((g) => g.x)) - pad, y0 = Math.min(...xs.map((g) => g.y)) - pad;
                const x1 = Math.max(...xs.map((g) => g.x + g.width)) + pad, y1 = Math.max(...xs.map((g) => g.y + g.height)) + pad;
                return (
                  <Rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} stroke="#14a38b" strokeWidth={(gesture?.kind === "place" ? 2 : 1.5) / s}
                    dash={[6 / s, 4 / s]} cornerRadius={6 / s} fill={gesture?.kind === "place" ? "rgba(20,163,139,0.08)" : undefined} />
                );
              })()}
            </Group>
          )}
          {tool === "connector" && (() => {
            // Connection points: on the element under the pointer (a hint), and on the ones the connector's ends attach to.
            // An outline and points drawn solid mean "an end put down here attaches"; the point it takes is filled.
            const shown = new Map<string, ConnectorSide | "edge" | undefined>();
            const g = gesture?.kind === "connector" ? gesture : undefined;
            if (g?.fromId) shown.set(g.fromId, g.fromSide ?? "edge");
            if (hover?.near && !shown.has(hover.near)) shown.set(hover.near, undefined);
            if (hover?.id) shown.set(hover.id, hover.side ?? "edge");
            return [...shown].map(([id, take]) => {
              const el = byId.get(id);
              if (!el) return null;
              const b = bounds(el);
              return (
                <Group key={id} listening={false}>
                  <Rect {...b} stroke="#14a38b" strokeWidth={(take ? 2 : 1.25) / s} dash={take ? undefined : [5 / s, 4 / s]} cornerRadius={6 / s} />
                  {connectionPoints(b).map((q) => (
                    <Circle key={q.side} x={q.x} y={q.y} radius={(take === q.side ? 7 : 5) / s}
                      fill={take === q.side ? "#14a38b" : "#ffffff"} stroke="#0f8573" strokeWidth={1.5 / s} />
                  ))}
                </Group>
              );
            });
          })()}
        </Layer>
      </Stage>

      {/* Zero-size layer at the canvas origin: it takes the live-zoom transform without covering the board. */}
      <div ref={editLayerRef} className="absolute left-0 top-0 h-0 w-0">
      {editing && (
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitEdit}
          onKeyDown={(e) => {
            e.stopPropagation();
            // Ctrl/Cmd+B, I, U and Ctrl/Cmd+Shift+X style the item's text while typing.
            const styleKey = textStyleKey(e);
            if (styleKey) {
              e.preventDefault();
              const cells = editing.type === "table" ? cellPick() : null;
              if (cells) api.update(editing.id, { cellStyles: withCellStyles(cells.t, cells.range, toggleCellStyle(cells.t, cells.range, styleKey)) ?? null } as unknown as Partial<BoardElement>);
              else api.update(editing.id, toggleTextStyle([editing], styleKey));
              return;
            }
            if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey || editing.type === "frame" || editing.type === "topic"))) {
              e.preventDefault(); commitEdit();
            }
            // An equation is done with Enter, as in a spreadsheet (other cells take a new line).
            if (e.key === "Enter" && !e.shiftKey && !e.altKey && editing.type === "table" && isFormula(draft)) { e.preventDefault(); commitEdit(); }
            if (e.key === "Tab" && editing.type === "table" && editingCell) {
              e.preventDefault();
              const t = editing as TableElement;
              const cols = t.cells[0]?.length ?? 1, rows = t.cells.length;
              let [r, c] = editingCell;
              c += e.shiftKey ? -1 : 1;
              if (c >= cols) { c = 0; r = (r + 1) % rows; }
              if (c < 0) { c = cols - 1; r = (r - 1 + rows) % rows; }
              commitEdit();
              setEditingCell([r, c]);
              setEditingId(editing.id);
            }
          }}
          className="resize-none overflow-hidden rounded-sm border-2 border-brand-500 outline-none"
          style={editorStyle()}
        />
      )}
      </div>

      {sizedBox && (
        // Keyed by the item's box, so a resize that has ended (or another item) starts from the item as it is.
        <SizeLabel key={`${sized!.id}:${sizedBox.x}:${sizedBox.y}:${sizedBox.width}:${sizedBox.height}`} box={sizedBox} camera={camera}
          label={sizeLabel} live={sizeLabelLive} />
      )}
      {/* Remote cursors */}
      {props.showCursors !== false && <PeerCursors peers={peers} camera={camera} cursorStyle={props.cursorStyle ?? "soothing"} />}
      <LandSpots ref={spotsRef} />
      {snipMark && (() => {
        // What the screenshot takes, before it is taken: the rest of the board dims and the part is outlined. Drawn over the
        // canvas, not on it, so none of it ends up in the picture.
        const { rect, of } = snipMark.target;
        const px = (b: R) => ({ left: b.x * s + camera.x, top: b.y * s + camera.y, width: b.width * s, height: b.height * s });
        // The whole view's outline sits just inside the edges, where it can be seen.
        const m = of === "view" ? 3 : 0, o = px(rect);
        return (
          <div data-testid="snip-mark" data-snip-of={of} className="pointer-events-none absolute inset-0 z-[4] overflow-hidden">
            {snipShade(rect, snipView(camera, size)).map((b, i) => (
              <div key={i} className="absolute" style={{ ...px(b), backgroundColor: dark ? "rgba(0,0,0,0.45)" : "rgba(15,23,42,0.32)" }} />
            ))}
            <div className="absolute box-border" style={{ left: o.left + m, top: o.top + m, width: Math.max(0, o.width - 2 * m), height: Math.max(0, o.height - 2 * m),
              border: `2px ${snipMark.taken ? "solid" : "dashed"} #14a38b` }} />
          </div>
        );
      })()}
      {snipMark?.label && (() => {
        // Says what a click takes, at the top left of the outline: above it when there is room, else just inside.
        const r = snipMark.target.rect, top = r.y * s + camera.y, left = r.x * s + camera.x;
        return (
          <div data-testid="snip-hint" className="pointer-events-none absolute z-[5] max-w-[calc(100%-16px)] truncate rounded-md bg-slate-900/90 px-2 py-1 text-xs font-medium text-white shadow"
            style={{ left: Math.max(8, Math.min(size.width - 120, left)), top: top >= 36 ? top - 30 : Math.max(8, top + 8) }}>
            {snipMark.label}
          </div>
        );
      })()}
      {overlay}
    </div>
  );
});

/**
 * The outline that closes onto an item as it is selected, with a faint wash of the selection color over the item (see
 * selectPose). The shape sits at the item's corner with its rotation; sizes on screen stay the same at any zoom.
 */
function selectPulseScene(ctx: Konva.Context, shape: Konva.Shape) {
  const a = shape.attrs as { w: number; h: number; p: number; dark: boolean };
  const s = shape.getStage()?.scaleX() || 1;
  if (!(a.p > 0) || a.p >= 1) return;
  const pose = selectPose(a.p), pad = pose.pad / s;
  const c = (ctx as unknown as { _context: CanvasRenderingContext2D })._context;
  const box = (grow: number, radius: number) => {
    c.beginPath();
    if (typeof c.roundRect === "function") c.roundRect(-grow, -grow, a.w + grow * 2, a.h + grow * 2, radius);
    else c.rect(-grow, -grow, a.w + grow * 2, a.h + grow * 2);
  };
  const color = a.dark ? "45,212,191" : "15,133,115";
  c.save();
  if (pose.wash > 0) { box(0, 2 / s); c.fillStyle = `rgba(${color},${pose.wash.toFixed(3)})`; c.fill(); }
  box(pad, 2 / s + pad * 0.6);
  c.lineWidth = pose.width / s;
  c.strokeStyle = `rgba(${color},${pose.ring.toFixed(3)})`;
  c.stroke();
  c.restore();
}

/**
 * The shadow under an item that is coming down onto the board: the item's outline (a rounded box or an oval), blurred,
 * further off and softer the higher the item still is. Only the shadow is drawn: the outline that casts it is kept far
 * off the canvas, so nothing shows through a see-through picture or a sticker.
 */
function landShadowScene(ctx: Konva.Context, shape: Konva.Shape) {
  const a = shape.attrs as { bx: number; by: number; bw: number; bh: number; oval: boolean; dark: boolean; lift: number; strength: number; k: number };
  const st = shape.getStage(), layer = shape.getLayer();
  if (!st || !layer || !(a.strength > 0)) return;
  const c = (ctx as unknown as { _context: CanvasRenderingContext2D })._context, pr = layer.getCanvas().getPixelRatio(), s = st.scaleX();
  const w = a.bw * s * a.k, h = a.bh * s * a.k;
  const x = (a.bx + a.bw / 2) * s + st.x() - w / 2, y = (a.by + a.bh / 2) * s + st.y() - h / 2;
  const FAR = 20000;
  c.save();
  c.setTransform(pr, 0, 0, pr, 0, 0);
  c.shadowColor = `rgba(${a.dark ? "0,0,0" : "19,33,43"},${((a.dark ? 0.55 : 0.28) * a.strength).toFixed(3)})`;
  c.shadowBlur = (8 + a.lift * 16) * pr;
  c.shadowOffsetX = FAR * pr;
  c.shadowOffsetY = (3 + a.lift * 12) * pr;
  c.fillStyle = "#000";
  c.beginPath();
  if (a.oval) c.ellipse(x + w / 2 - FAR, y + h / 2, (w / 2) * 0.86, (h / 2) * 0.86, 0, 0, Math.PI * 2);
  else if (typeof c.roundRect === "function") c.roundRect(x - FAR, y, w, h, Math.min(8, w / 4, h / 4));
  else c.rect(x - FAR, y, w, h);
  c.fill();
  c.restore();
}

/**
 * The ripple and sparkles where an item lands: plain HTML over the board, moved only by transform and opacity, so the
 * browser plays them without redrawing the board. `scale` is the zoom when it landed (the ripple grows by the same
 * amount on screen whatever the item's size).
 */
type LandSpotsHandle = { add: (spots: { box: R; oval: boolean; delay: number }[], scale: number) => void };
/** The ripples playing now. They keep their own list and drop each one when it is over, so the board never re-renders for them. */
const LandSpots = memo(forwardRef<LandSpotsHandle>(function LandSpots(_, ref) {
  const [spots, setSpots] = useState<{ key: number; box: R; oval: boolean; delay: number; scale: number }[]>([]);
  const timers = useRef(new Set<number>());
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  useImperativeHandle(ref, () => ({
    add: (list, scale) => {
      const added = list.map((x) => ({ ...x, scale, key: ++landSeq }));
      setSpots((cur) => [...cur, ...added]);
      const t = window.setTimeout(() => {
        timers.current.delete(t);
        setSpots((cur) => cur.filter((x) => !added.some((a) => a.key === x.key)));
      }, LAND_TOTAL_MS + 60);
      timers.current.add(t);
    },
  }), []);
  return <>{spots.map((x) => <LandSpot key={x.key} box={x.box} oval={x.oval} scale={x.scale} delay={x.delay} />)}</>;
}));

const LandSpot = memo(function LandSpot({ box, oval, scale, delay }: { box: R; oval: boolean; scale: number; delay: number }) {
  const w = Math.max(1, box.width * scale), h = Math.max(1, box.height * scale);
  return (
    <div className="land-spot pointer-events-none absolute z-[4]" aria-hidden
      style={{
        ...worldToScreenStyle(box.x, box.y), width: `calc(${cssNum(box.width)}px * var(--cam-s))`, height: `calc(${cssNum(box.height)}px * var(--cam-s))`,
        ["--land-delay" as string]: `${Math.round(delay)}ms`, ["--land-kx" as string]: cssNum(1 + 36 / w, 4), ["--land-ky" as string]: cssNum(1 + 36 / h, 4),
      }}>
      <span className={`land-ripple ${oval ? "land-ripple-oval" : ""}`} />
      {sparkles(w, h).map((p, i) => (
        <svg key={i} className={`land-sparkle ${p.mint ? "land-sparkle-mint" : ""}`} width={p.size} height={p.size} viewBox="0 0 10 10"
          style={{ left: `${p.fx * 100}%`, top: `${p.fy * 100}%`, ["--dx" as string]: `${cssNum(p.dx)}px`, ["--dy" as string]: `${cssNum(p.dy)}px` }}>
          <path d="M5 0 6.2 3.8 10 5 6.2 6.2 5 10 3.8 6.2 0 5 3.8 3.8Z" fill="currentColor" />
        </svg>
      ))}
    </div>
  );
});

/**
 * Rows of a table fitted to their wrapped text, as `rowHeights` and `height` to save; null when nothing changes. A row
 * grows when its text needs more room. Given the table as it was before (`before`, with other column widths), a row that
 * was just as tall as its text then follows it both ways, so widening a column back makes it short again; other rows
 * (left taller by hand) only grow.
 */
let measureText: Konva.Text | null = null;
/** The text style a key press toggles: Ctrl/Cmd+B, I, U, and Ctrl/Cmd+Shift+X for strikethrough. */
function textStyleKey(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }): keyof TextStyle | null {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return null;
  const k = e.key.toLowerCase();
  if (e.shiftKey) return k === "x" ? "strike" : null;
  return k === "b" ? "bold" : k === "i" ? "italic" : k === "u" ? "underline" : null;
}
function rowNeeds(t: TableElement): number[] {
  const { xs } = tableGrid(t);
  const fs = t.fontSize ?? 14;
  measureText ??= new Konva.Text({ lineHeight: 1.25, wrap: "word" });
  return shownCells(t.cells).map((row, r) => Math.max(0, ...row.map((text, c) => {
    if (!text) return 0;
    measureText!.setAttrs({ text, fontSize: fs, width: Math.max(1, xs[c + 1] - xs[c] - 16), fontFamily: fontFamily(t.font),
      fontStyle: fontStyleOf(cellStyle(t, r, c)) });
    return Math.ceil(measureText!.height() + 8);
  })));
}
function fitRows(t: TableElement, before?: TableElement): { rowHeights: number[]; height: number } | null {
  const { ys } = tableGrid(t);
  const need = rowNeeds(t), was = before ? rowNeeds(before) : null;
  // A row never shrinks below the size a new table's rows have.
  const floor = Math.round(40 * (t.fontSize ?? 14) / 14);
  let changed = false;
  const px = need.map((n, r) => {
    const h = ys[r + 1] - ys[r];
    const fitted = was && was[r] > floor && Math.abs(h - was[r]) < 1.5;
    const next = fitted ? Math.max(n, floor) : Math.max(n, h);
    if (Math.abs(next - h) > 0.5) changed = true;
    return Math.abs(next - h) > 0.5 ? next : h;
  });
  if (!changed) return null;
  const height = px.reduce((a, b) => a + b, 0);
  return { rowHeights: px.map((v) => v / height), height };
}

type Box = { x: number; y: number; width: number; height: number };
/**
 * Snaps a box to the left/center/right and top/middle/bottom lines of the other items when one is within
 * `thr`. Returns the nudge and the guide lines to draw (each [x1, y1, x2, y2]).
 */
const noop = () => {};

function snapToOthers(b: Box, all: BoardElement[], skip: string, thr: number): { dx: number; dy: number; guides: number[][] } {
  const others = all.filter((o) => o.id !== skip && o.type !== "connector" && !o.rotation && o.type !== "pen");
  const xs = [b.x, b.x + b.width / 2, b.x + b.width], ys = [b.y, b.y + b.height / 2, b.y + b.height];
  let bestX: { d: number; at: number } | null = null, bestY: { d: number; at: number } | null = null;
  for (const o of others) {
    for (const t of [o.x, o.x + o.width / 2, o.x + o.width]) for (const v of xs) {
      const d = t - v;
      if (Math.abs(d) <= thr && (!bestX || Math.abs(d) < Math.abs(bestX.d))) bestX = { d, at: t };
    }
    for (const t of [o.y, o.y + o.height / 2, o.y + o.height]) for (const v of ys) {
      const d = t - v;
      if (Math.abs(d) <= thr && (!bestY || Math.abs(d) < Math.abs(bestY.d))) bestY = { d, at: t };
    }
  }
  const dx = bestX?.d ?? 0, dy = bestY?.d ?? 0;
  const nb = { x: b.x + dx, y: b.y + dy, width: b.width, height: b.height };
  const guides: number[][] = [];
  const near = (v: number, list: number[]) => list.some((t) => Math.abs(t - v) < 0.5);
  if (bestX) {
    // Span the guide over the moved box and every item sharing that line.
    const hits = others.filter((o) => near(bestX!.at, [o.x, o.x + o.width / 2, o.x + o.width]));
    const y1 = Math.min(nb.y, ...hits.map((o) => o.y)), y2 = Math.max(nb.y + nb.height, ...hits.map((o) => o.y + o.height));
    guides.push([bestX.at, y1 - 12, bestX.at, y2 + 12]);
  }
  if (bestY) {
    const hits = others.filter((o) => near(bestY!.at, [o.y, o.y + o.height / 2, o.y + o.height]));
    const x1 = Math.min(nb.x, ...hits.map((o) => o.x)), x2 = Math.max(nb.x + nb.width, ...hits.map((o) => o.x + o.width));
    guides.push([x1 - 12, bestY.at, x2 + 12, bestY.at]);
  }
  return { dx, dy, guides };
}

/** Spacing of the grid on screen: it shrinks with the zoom and doubles when the dots would get too dense. */
/** The stroke being drawn: re-renders on its own when the canvas calls `register`'s function, not with the whole board. */
function LivePen({ register, render }: { register: (f: (() => void) | null) => void; render: () => React.ReactNode }) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { register(tick); return () => register(null); }, [register]);
  return <>{render()}</>;
}

type SizeBox = { x: number; y: number; width: number; height: number };

/** Width × height under the selected item. While the item is being resized, Canvas hands it the size so far through `live`
 * (only this label redraws, not the board). */
function SizeLabel({ box, camera, label, live }: {
  box: SizeBox; camera: Camera; label: (b: SizeBox) => string; live: { current: ((b: SizeBox | null) => void) | null };
}) {
  const [now, setNow] = useState<SizeBox | null>(null);
  useEffect(() => { live.current = setNow; return () => { if (live.current === setNow) live.current = null; }; }, [live]);
  const b = now ?? box, s = camera.scale;
  return (
    <div className="pointer-events-none absolute left-0 top-0 z-[5] whitespace-nowrap rounded bg-slate-800/85 px-1.5 py-0.5 text-[11px] tabular-nums text-white"
      style={{ transform: `translate(${(b.x + b.width / 2) * s + camera.x}px, ${(b.y + b.height) * s + camera.y + 10}px) translateX(-50%)` }}>
      {label(b)}
    </div>
  );
}

const SNAPS_45 = [0, 45, 90, 135, 180, 225, 270, 315];
const SNAPS_90 = [0, 90, 180, 270];
type TrBox = { x: number; y: number; width: number; height: number; rotation: number };
const keepMinSize = <B extends { width: number; height: number }>(o: B, n: B) => (n.width < 10 || n.height < 10 ? o : n);

const sameCam = (a: Camera, b: Camera) => a === b || (a.x === b.x && a.y === b.y && a.scale === b.scale);

function gridStep(scale: number) {
  let g = 24 * scale;
  while (g < 14) g *= 2;
  return g;
}

/** Elements by id, with dragged items moved to where they are being dragged. */
function withLive(byId: Map<string, BoardElement>, live: Map<string, { x: number; y: number }>) {
  const out = new Map(byId);
  for (const [id, p] of live) {
    const e = byId.get(id);
    if (e) out.set(id, { ...e, x: p.x, y: p.y });
  }
  return out;
}

/** Board-space box an element can draw into, generous for rotated items; connectors span the items they join. */
function worldBox(el: BoardElement, byId: Map<string, BoardElement>): R {
  if (el.type === "connector") {
    const c = el as ConnectorElement;
    const end = (e: ConnectorElement["from"]) => {
      const t = e.id ? byId.get(e.id) : undefined;
      return t && t.type !== "connector" ? worldBox(t, byId) : { x: e.x, y: e.y, width: 0, height: 0 };
    };
    return unionRect([end(c.from), end(c.to)])!;
  }
  let x0 = 0, y0 = 0, x1 = el.width, y1 = el.height;
  if (hasPoints(el) && el.points.length >= 2) {
    for (let i = 0; i + 1 < el.points.length; i += 2) {
      x0 = Math.min(x0, el.points[i]); x1 = Math.max(x1, el.points[i]);
      y0 = Math.min(y0, el.points[i + 1]); y1 = Math.max(y1, el.points[i + 1]);
    }
  }
  if (el.rotation) {
    // Rotation turns the item around its top-left corner: anything within its farthest corner's reach.
    const r = Math.max(Math.hypot(x0, y0), Math.hypot(x1, y0), Math.hypot(x0, y1), Math.hypot(x1, y1));
    return { x: el.x - r, y: el.y - r, width: r * 2, height: r * 2 };
  }
  // Frame titles and author labels sit just outside the box.
  return { x: el.x + x0, y: el.y + y0 - 30, width: x1 - x0, height: y1 - y0 + 30 };
}

/** How far (screen px) a finger may wander and still count as a tap. */
const TAP_SLOP = 8;
const coarsePointer = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

export type { R as WorldRect };
