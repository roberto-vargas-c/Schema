"use client";

import type { TablePick } from "@/lib/board/tableCells";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Undo2, Redo2, ExternalLink, ChevronLeft, ChevronRight, History, Maximize, MessageSquare, Minus, Plus, Share2, Presentation, Vote, Users, X, Sparkles, Move, Upload, ZoomIn, Mouse, MoreHorizontal, Star, MessagesSquare, Phone, PhoneOff, Video, StickyNote, LayoutList, Folder as FolderIcon } from "lucide-react";
import { makeElement, newId, type BoardElement, type ImageElement, type EmbedElement, type ConnectorElement, type VideoElement, type ModelElement, type StickerElement, type ConnectorStyle, type DocElement, type FolderElement, type FolderFile, type CalendarElement, docFragment, type TableSize, DEFAULT_TABLE_SIZE } from "@/lib/board/types";
import { SHAPE_STYLES, type ShapeStyle } from "@/lib/board/shapes";
import { embedUrlFor, looksLikeUrl } from "./embeds";
import { HtmlEmbedDialog, type EmbedDialogTab, type EmbedDraft } from "./HtmlEmbedDialog";
import { HtmlEmbeds } from "./HtmlEmbeds";
import { loadEmbedFile, useEmbedRuns } from "./embedRuns";
import { EMBED_HEADER, isClaudeArtifactLink, liveUrlFor, looksLikeHtmlPage } from "@/lib/board/htmlEmbed";
import { looksLikeReactArtifact } from "@/lib/board/claudeArtifact";
import { runsOnBoard } from "@/lib/board/types";
import { GoogleEmbeds } from "./GoogleEmbeds";
import { BOARD_LINK_SIZE, boardLinkPath, boardRefFromUrl, boardRefOf, isBoardId, type BoardRef } from "@/lib/board/boardLinks";
import { linkedBoardInfo } from "./boardLinkCards";
import { BoardLinkDialog, LinkedFromButton } from "./BoardLinks";
import { GoogleDialog, SheetRangeDialog } from "./GoogleDialog";
import { downloadDriveFile, driveFileName, driveSetup, isDrivePicture, readSheetRange, type DriveDownloadError, type PickedFile, type SheetCells } from "./googleDriveClient";
import { cleanGoogleTitle, GOOGLE_KINDS, googleFileFromUrl, googleOpenUrl } from "@/lib/board/googleFiles";
import type { TableElement } from "@/lib/board/types";
import { rowsForLines } from "@/lib/board/table";
/** The size of a cell on a new table (as for tables drawn with the table tool). */
const TABLE_CELL = { width: 160, height: 40 };
import { PT_IN_METERS, formatLength, metersPerPxOfPlan, type Unit } from "@/lib/board/arch";
import { unionRect, clearOfPanel, bounds as elBounds, worldToScreenStyle } from "./geometry";
import { ArchToolbar } from "./ArchToolbar";
import { pinnedShown, togglePin, type PluginId } from "./plugins/registry";
import { setPluginPinned } from "@/app/actions/pins";
import type { ShrinkPlan } from "./videoShrink";
import type { PdfShrinkPlan } from "./pdfShrink";
import { TracePanel } from "./plugins/TracePanel";
import { SitePanel } from "./plugins/SitePanel";
import { SiteMapDialog } from "./plugins/SiteMapDialog";
import { mapCaption, renderSiteMap, type SiteView } from "@/lib/board/siteMap";
import { BubblePanel } from "./plugins/BubblePanel";
import { RoomsPanel } from "./plugins/RoomsPanel";
import { KeystonePanel } from "./plugins/KeystonePanel";
import { MaterialsPanel } from "./plugins/MaterialsPanel";
import { SwatchesPanel } from "./plugins/SwatchesPanel";
import { useBoardColors } from "./boardColors";
import { CritPanel } from "./plugins/CritPanel";
import { PrecedentsPanel } from "./plugins/PrecedentsPanel";
import { loadImage, RenderPanel } from "./plugins/RenderPanel";
import { GenPanel, NodeFlowOverlay, SnipPreview, useGenFlow } from "./plugins/GenFlow";
import { isGen } from "@/lib/board/gen";
import { MoviesPanel } from "./plugins/MoviesPanel";
import { copyPoster, getMovieSite, getMovieStyle, loadMovie, movieCardFields } from "./plugins/movieCards";
import { movieRef } from "@/lib/movieLinks";
import type { PluginContext } from "./plugins/shared";
import { BoardCoverDialog } from "@/components/BoardCover";
import { coverPictures } from "@/lib/board/cover";
import { ScaleDialog } from "./ScaleDialog";
import { createBoard, deleteBoard, duplicateBoard, moveBoardToFolder, renameBoard, toggleStar } from "@/app/actions/workspace";
import { useBoardPrefs } from "./boardPrefs";
import { SidebarDrawer, SidebarToggleButton, useSidebarShortcut } from "@/components/AppSidebar";
import type { SidebarData } from "@/lib/sidebar";
import { LogoMark } from "@/components/Logo";
import { Avatar } from "@/components/Avatar";
import * as Y from "yjs";
import { useBoard, type Viewport, type PrivateMode } from "./useBoard";
import { TimerWidget, VotePanel, PrivateModeButton, ReactionPicker, tallyVotes, type FloatingReaction } from "./Facilitation";
import type { CanvasHandle, Tool, WheelMode } from "./Canvas";
import type { Camera } from "./geometry";
import { Toolbar } from "./Toolbar";
import { BoardTabStrip, BoardTabsButton, takeTabCamera, useOpenBoards, useRememberCamera, useTabShortcuts } from "./BoardTabs";
import { PenMenuButton, PenPalette } from "./PenPalette";
import { PEN_TIPS, type PenTip } from "@/lib/board/penTips";
import { assetIdOf, loadBlobPicture, loadCorsPicture, primeThumb, setThumbUploader, thumbFromBlob } from "./imageCache";
import { primeGif } from "./gif";
import { heavyPictureOptions, isPicture, splitHeavyPictures, type HeavyChoice } from "@/lib/board/heavyPictures";
import { getQuality, setQuality, reduceImage, pdfSideFor, autoQualityFor, lowerQuality, QUALITIES, type Quality } from "./imageQuality";
import { CropDialog, applyCrop } from "./CropDialog";
import { GifDialog, type GifSource } from "./GifDialog";
import { pictureOrder } from "@/lib/board/gifMake";
import { VideoPlayer } from "./VideoPlayer";
import { ViewerFrame } from "./ViewerFrame";
import { ModelViewer } from "./model3d/ModelViewer";
import { captureModelView } from "./modelCapture";
import { MODEL_ACCEPT, MODEL_FORMATS, modelCaption, modelFormatOf, readModelView, unreadableModel, type ModelView } from "@/lib/board/models";
const DocPanel = dynamic(() => import("./DocPanel").then((m) => m.DocPanel), { ssr: false });
import { copyItems, dataToDoc, docToData, itemsBox, itemsToCopy, type DocNode } from "./clip";
import { PasteTextDialog } from "./PasteTextDialog";
import { pastedTextItems, readPastedText, type PasteKind, type PastedText } from "@/lib/board/pasteText";
import { SlidesPanel } from "./SlidesPanel";
import { AiDeckDialog, deckSlides, type AiDeck } from "./AiDeckDialog";
import { addSlides, deckOf, editSlide, joinDeck, moveSlide, nextSlideSpot, playable, readingOrder, removeSlides, slidePicture, SLIDE_H, SLIDE_W } from "@/lib/board/slides";
import { deckElements, SAMPLE, slideElements, slideTheme, type SlideLayoutId, type SlideThemeId } from "@/lib/board/slideLayouts";
import { decodeMiroClipboard, htmlImageSources, miroBoardId, pastedNotes, type MiroClip } from "@/lib/board/miro";
import { MiroDialog, MiroPasteDialog, getMiroToken, setMiroToken } from "./MiroImport";
import { setDarkMode, useDarkMode } from "@/components/ThemeToggle";
import { DARK_BOARD } from "@/lib/board/darkMode";
import { StickerPicker, STICKER_DRAG_TYPE, type StickerPick } from "./StickerPicker";
import type { GifPage } from "@/lib/gifSearch";
import { PropertiesBar } from "./PropertiesBar";
import { downloadsFor, hasPictures, runDownloads, saveZip } from "./downloads";
import type { ImageExport } from "@/lib/board/imageExport";
import { PdfEditor, type PdfEditApi } from "./PdfEditor";
import { askAboutPdf, pdfReadNote, readPdfForAi, PdfAiStopped } from "./pdfAi";
import type { PdfSummary } from "@/lib/board/pdfText";
import { expandLayout, isPdfDoc, isPdfPageOf, isPdfSheet, legacyPdfPages, pagesFromLegacy, pdfDocOf, pdfFileKey, pdfPageShown, PDF_EAGER_PAGES, PDF_MAX_PAGES } from "@/lib/board/pdfPages";
import { NO_PDF_EDITS, hasPdfEdits, markKey, orderKey, readPdfEdits, turnKey, type PdfEdits } from "@/lib/board/pdfEdit";
import { FolderPanel } from "./FolderPanel";
import { CalendarPanel, calendarActions } from "./CalendarPanel";
import { useGoogleAutoSync, useGoogleEvents } from "./googleCalendarClient";
import { inPeriod, layoutDays, periodLabel, today } from "@/lib/board/calendar";
import { groupRemapper } from "./arrange";
import { ShareDialog, type Sharing } from "./ShareDialog";
import { CommentPanel, CommentPins, useComments } from "./Comments";
import { ChatPanel, useChat } from "./Chat";
import { CallDock, CallInvite, CallMenu, useCall } from "./Call";
import { callIdOf, cardCallId, cardCallPeople, cardOfCall } from "@/lib/board/callGroup";
import { CALL_CARD_SIZE, type CallRoom } from "@/lib/board/callCard";
import { BoardMenu, CsvDialog, DetailsDialog, ShortcutsDialog, TemplateDialog, VersionPanel, type ExportKind } from "./BoardMenu";
import { AiPanel, textItems, type AiResults } from "./AiPanel";
import { PERF_PROFILES, readDevice, resolveLevel, type DeviceInfo } from "@/lib/board/performance";
import { TemplateGallery } from "@/components/TemplateGallery";
import { templateElements, type TemplateInfo } from "@/lib/board/templates";
import { BoardTips } from "@/components/onboarding/BoardTips";
import { onboardingCopy } from "@/lib/onboarding/copy";
import { START_FRAME_PREFIX } from "@/lib/onboarding/welcomeBoard";
import { finishTips } from "@/app/actions/onboarding";
import { localizeElements } from "@/lib/i18n/content";
import { layoutClusters, summaryElement, pdfSummaryElement, answerElement, ideaStickies, flowchartElements, mindmapElements } from "./aiLayout";
import { tr, trn } from "@/lib/i18n";
import { HoldLoading, LoadingArea } from "@/components/LoadingScreen";

const Canvas = dynamic(() => import("./Canvas").then((m) => m.Canvas), { ssr: false });

export type BoardAppProps = {
  boardId: string;
  title: string;
  workspaceId: string | null;
  user: { id: string; name: string; color: string } | null;
  canEdit: boolean;
  canManage: boolean;
  shareToken: string | null;
  /** The largest file the server takes, and whether big ones go up in pieces (kept in the database) or whole (object storage). */
  uploads?: { maxBytes: number; pieces: boolean; /** The largest 3D model. */ modelMaxBytes?: number; /** The largest picture kept as it is in a folder, to download. */ keepMaxBytes?: number };
  sharing: Sharing | null;
  teams: { id: string; name: string }[];
  realtimeUrl: string;
  /** The server has an Anthropic API key, so AI assist works. */
  ai?: boolean;
  /** The chat in the AI panel can search the web. */
  aiWeb?: boolean;
  /** Names of the workspace's MCP servers that Ask in AI assist can use (Workspace → MCP connections). */
  mcpServers?: string[];
  /** GIF search in the sticker picker (the server has a KLIPY key). */
  gifSearch?: boolean;
  /** Workspace members, for assigning task cards. */
  members: { id: string; name: string; color: string }[];
  /** The app sidebar (Home, Starred, Projects…), for workspace members. */
  sidebar?: SidebarData | null;
  /** Whether the viewer starred this board; null when they can't star it. */
  starred?: boolean | null;
  /** Workspace folders, for "Move to". */
  folders?: { id: string; name: string }[];
  /** Shown in Board › Details (workspace members only). */
  details?: { folderId: string | null; createdBy: string | null; createdAt: string; updatedAt: string } | null;
  /** The plug-ins the board's workspace has added; all of them when left out. */
  plugins?: PluginId[];
  /** The plug-ins the signed-in person pinned to the toolbar; null when they can't pin (not signed in). */
  pinnedPlugins?: PluginId[] | null;
  /** First-time onboarding: show the board tips once (src/components/onboarding/BoardTips). */
  tips?: boolean;
  /** The separate address HTML embeds are served from (EMBED_ORIGIN); empty to use the app's own, still sandboxed. */
  embedOrigin?: string;
};

export function BoardApp(p: BoardAppProps) {
  const FILE_MAX_BYTES = p.uploads?.maxBytes ?? DEFAULT_FILE_MAX_BYTES;
  const MODEL_MAX = p.uploads?.modelMaxBytes ?? FILE_MAX_BYTES;
  /** The largest file of this kind the board takes. */
  /** Pictures over the limit can still be kept as they are in a folder, where the deployment stores files that large. */
  const KEEP_MAX = Math.max(p.uploads?.keepMaxBytes ?? 0, FILE_MAX_BYTES);
  const heavyLimits = { maxBytes: FILE_MAX_BYTES, keepMaxBytes: KEEP_MAX };
  const isHeavyPicture = (f: File) => f.size > FILE_MAX_BYTES && isPicture(f) && !modelFormatOf(f.name);
  const limitFor = (f: File) => (kindOf(f) === "model" ? MODEL_MAX : FILE_MAX_BYTES);
  const { elements: liveElements, peers, status, synced, me, api: rawApi, session, votes, doc: ydoc, signal } = useBoard(p.boardId, p.shareToken, p.realtimeUrl);
  // Version history preview: show a saved version read-only instead of the live board.
  const [preview, setPreview] = useState<{ id: string; label: string; elements: BoardElement[] } | null>(null);
  const elements = preview?.elements ?? liveElements;
  const elementsRef = useRef(elements);
  elementsRef.current = elements;
  const [historyOpen, setHistoryOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [dialog, setDialog] = useState<"csv" | "template" | "miro" | null>(null);
  const [exporting, setExporting] = useState(false);
  const canEditBoard = p.canEdit && (me?.canEdit ?? p.canEdit);
  const canEdit = canEditBoard && !preview;
  const [tool, setTool] = useState<Tool>("select");
  const [selection, setSelectionState] = useState<string[]>([]);
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, scale: 1 });
  const [title, setTitle] = useState(p.title);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  useSidebarShortcut(() => { if (p.sidebar) setSidebarOpen((o) => !o); });
  const [starred, setStarred] = useState(!!p.starred);
  useEffect(() => setStarred(!!p.starred), [p.starred]);
  const [shareOpen, setShareOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [callMenu, setCallMenu] = useState(false);
  const [commentDraft, setCommentDraft] = useState<{ x: number; y: number } | null>(null);
  const [activeComment, setActiveComment] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [penColor, setPenColor] = useState("#111827");
  const [penTip, setPenTip] = useState<PenTip>("pen");
  // Each tip remembers its own width.
  const [tipWidths, setTipWidths] = useState(() =>
    Object.fromEntries(PEN_TIPS.map((t) => [t.id, t.defaultWidth])) as Record<PenTip, number>);
  const activeTip: PenTip = tool === "highlighter" ? "highlighter" : penTip;
  // The pen menu opens with the pen, highlighter or eraser and closes once a stroke starts.
  const penFamily = tool === "pen" || tool === "highlighter" || tool === "eraser";
  const [penMenuOpen, setPenMenuOpen] = useState(true);
  const wasPenFamily = useRef(penFamily);
  useEffect(() => {
    if (penFamily && !wasPenFamily.current) setPenMenuOpen(true);
    wasPenFamily.current = penFamily;
  }, [penFamily]);
  /** Picking the pen tool again from a toolbar opens or closes its menu. */
  const pickTool = useCallback((t: Tool) => {
    if (t === tool && penFamily) setPenMenuOpen((o) => !o);
    else if (t === "pen" || t === "highlighter") setPenMenuOpen(true);
    setTool(t);
  }, [tool, penFamily]);
  const closePenMenu = useCallback(() => setPenMenuOpen(false), []);
  // Per-person view settings from the board menu, kept in this browser.
  const [prefs, setPref] = useBoardPrefs();
  const { showAuthors, wheelMode } = prefs;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  /** Pictures (including PDF pages) on the board, for automatic upload quality. */
  const picturesRef = useRef(0);
  picturesRef.current = useMemo(() => liveElements.reduce((n, e) => n + (e.type === "image" ? 1 : 0), 0), [liveElements]);
  // Performance level: the person's choice, or picked for this device and stepped down as the board gets bigger.
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  useEffect(() => { setDevice(readDevice()); }, []);
  const perfLevel = device ? resolveLevel(prefs.perfMode, device, { items: liveElements.length, pictures: picturesRef.current }) : "balanced";
  const perf = PERF_PROFILES[perfLevel];
  const cycleWheelMode = () => {
    const next: WheelMode = wheelMode === "auto" ? "zoom" : wheelMode === "zoom" ? "pan" : "auto";
    setPref("wheelMode", next);
    setToast(tr("Scroll wheel: {v0}", { v0: tr(WHEEL_LABEL[next]) }));
  };
  const [folderId, setFolderId] = useState(p.details?.folderId ?? null);
  const [infoDialog, setInfoDialog] = useState<"shortcuts" | "details" | "cover" | null>(null);
  // First-time board tips: once the board has loaded and its buttons are laid out. Finishing or skipping them is
  // saved, so they don't come back; Board menu › Show tips again replays them.
  const [tipsOpen, setTipsOpen] = useState(false);
  const tipsPending = useRef(!!p.tips);
  useEffect(() => {
    if (!synced || !tipsPending.current) return;
    const t = setTimeout(() => setTipsOpen(true), 900);
    return () => clearTimeout(t);
  }, [synced]);
  const closeTips = useCallback(() => {
    setTipsOpen(false);
    if (tipsPending.current) { tipsPending.current = false; finishTips().catch(() => {}); }
  }, []);
  const [connectorStyle, setConnectorStyle] = useState<ConnectorStyle>("curved");
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<CanvasHandle>(null);
  /** The table cell last clicked: where the table colors panel puts row, column and cell colors. */
  const [tableCell, setTableCell] = useState<TablePick | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const comments = useComments(p.boardId, p.shareToken, signal);
  const chat = useChat(p.boardId, p.shareToken, signal, p.user?.id ?? null, chatOpen);
  const setCallPresence = useCallback((c: import("./useBoard").CallPresence | null) => rawApi.setPresence("call", c), [rawApi]);
  const call = useCall(p.boardId, p.shareToken, signal, peers, me?.id ?? null, setCallPresence);

  // ── Call cards ──
  // What each call card on the board shows: who is in its call (myself too), and its buttons. Kept the same until one of
  // those changes, so cards aren't drawn again every time someone moves a cursor.
  const callRef = useRef(call);
  callRef.current = call;
  const joinedCard = cardOfCall(call.joined ? callIdOf(call.joined) : null);
  const callRoomsKey = useMemo(() => {
    const cards = liveElements.filter((e) => e.type === "embed" && (e as EmbedElement).call).map((e) => e.id);
    if (!cards.length) return "";
    const everyone = [...(call.joined && me ? [{ clientId: -1, userId: me.id, name: me.name, color: me.color, avatar: me.avatar, call: call.joined }] : []), ...peers];
    const people = cardCallPeople(everyone);
    return JSON.stringify(cards.map((id) => [id, joinedCard === id, (people.get(id) ?? []).map((x) => [x.userId ?? `c${x.clientId}`, x.name, x.color, x.avatar ?? ""])]));
  }, [liveElements, peers, call.joined, me, joinedCard]);
  const callRooms = useMemo(() => {
    const out = new Map<string, CallRoom>();
    if (!callRoomsKey) return out;
    for (const [id, mine, people] of JSON.parse(callRoomsKey) as [string, boolean, [string, string, string, string][]][]) {
      out.set(id, {
        mine,
        people: people.map(([key, name, color, avatar]) => ({ key, name, color, avatar: avatar || null })),
        join: (video) => {
          const c = callRef.current;
          // Joining a card from another call leaves that one first: a person is in one call at a time.
          if (c.joined) { if (callIdOf(c.joined) === cardCallId(id)) return; c.leave(); }
          void c.join(video, { id: cardCallId(id), to: [] });
        },
        leave: () => callRef.current.leave(),
      });
    }
    return out;
  }, [callRoomsKey]);

  // Private mode: tag notes created while it's on so others see them face-down until it ends.
  const privateOn = !!session.privateMode?.on;
  const plainApi = useMemo(() => (privateOn && me
    ? { ...rawApi, add: (els: BoardElement[]) => rawApi.add(els.map((e) => ({ ...e, privateOwner: me.id }))) }
    : rawApi), [rawApi, privateOn, me]);
  // What this page and the panels add (dropped and pasted files, items from panels and menus, templates) lands on the
  // board with a small animation. The canvas gets the plain one and plays the landing itself where it fits (not for a pen
  // stroke or a connector being drawn).
  const api = useMemo(() => ({
    ...plainApi,
    add: (els: BoardElement[], opts?: { land?: boolean }) => {
      plainApi.add(els);
      if (opts?.land !== false) canvasRef.current?.land(els.map((e) => e.id));
    },
  }), [plainApi]);
  const hiddenIds = useMemo(() => (privateOn
    ? new Set(elements.filter((e) => e.privateOwner && e.privateOwner !== me?.id).map((e) => e.id))
    : undefined), [privateOn, elements, me?.id]);
  const setPrivateMode = (m: PrivateMode) => {
    if (!m) {
      // Reveal: clear the private flag so turning the mode on again later doesn't re-hide old notes.
      api.updateMany(elements.filter((e) => e.privateOwner).map((e) => ({ id: e.id, patch: { privateOwner: "" } })));
    }
    api.setSession("privateMode", m);
  };

  const setSelection = useCallback((ids: string[]) => { setSelectionState(ids); rawApi.setSelection(ids); }, [rawApi]);

  // ── Camera animation ──
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const anim = useRef<number | null>(null);
  const flyTo = useCallback((target: Camera, ms = 450) => {
    // The canvas glides there itself, without re-rendering this page on every frame.
    if (canvasRef.current) { canvasRef.current.animateTo(target, prefsRef.current.reduceMotion ? 0 : ms); return; }
    if (anim.current) cancelAnimationFrame(anim.current);
    if (prefsRef.current.reduceMotion) { anim.current = null; setCamera(target); return; }
    const from = cameraRef.current;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      // Interpolate zoom in log space so it feels even.
      const scale = Math.exp(Math.log(from.scale) + (Math.log(target.scale) - Math.log(from.scale)) * e);
      setCamera({ scale, x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e });
      if (k < 1) anim.current = requestAnimationFrame(step);
      else anim.current = null;
    };
    anim.current = requestAnimationFrame(step);
  }, []);
  // The zoom readout follows a pinch or a glide as it happens; the board itself is only re-rendered once it stops.
  const zoomLabelRef = useRef<HTMLSpanElement>(null);
  const showZoom = useCallback((c: Camera) => {
    const el = zoomLabelRef.current, text = `${Math.round(c.scale * 100)}%`;
    if (el && el.textContent !== text) el.textContent = text;
  }, []);
  const screenSize = () => canvasRef.current?.size() ?? { width: window.innerWidth, height: window.innerHeight };
  const cameraForViewport = useCallback((vp: Viewport): Camera => {
    const sz = canvasRef.current?.size() ?? { width: window.innerWidth, height: window.innerHeight };
    return { scale: vp.scale, x: sz.width / 2 - vp.cx * vp.scale, y: sz.height / 2 - vp.cy * vp.scale };
  }, []);
  const myViewport = (): Viewport => {
    const sz = screenSize();
    return { cx: (sz.width / 2 - camera.x) / camera.scale, cy: (sz.height / 2 - camera.y) / camera.scale, scale: camera.scale };
  };

  // Broadcast my viewport (others use it to follow me).
  useEffect(() => {
    const t = setTimeout(() => {
      const sz = canvasRef.current?.size();
      if (sz) rawApi.setPresence("viewport", { cx: (sz.width / 2 - camera.x) / camera.scale, cy: (sz.height / 2 - camera.y) / camera.scale, scale: camera.scale });
    }, 60);
    return () => clearTimeout(t);
  }, [camera, rawApi]);

  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // ── Follow ──
  const [following, setFollowing] = useState<number | null>(null);
  const [optedOutOf, setOptedOutOf] = useState<number | null>(null);
  const followed = following === null ? undefined : peers.find((x) => x.clientId === following);
  useEffect(() => { if (following !== null && !followed) setFollowing(null); }, [following, followed]);
  const fvp = followed?.viewport;
  useEffect(() => { if (fvp) flyTo(cameraForViewport(fvp), 220); }, [fvp?.cx, fvp?.cy, fvp?.scale, flyTo, cameraForViewport]); // eslint-disable-line react-hooks/exhaustive-deps
  const followedPresenting = !!followed?.presenting;
  const stopFollowing = useCallback(() => {
    // Only remember the opt-out when leaving someone's presentation, so it doesn't restart.
    setFollowing((f) => { if (f !== null && followedPresenting) setOptedOutOf(f); return null; });
  }, [followedPresenting]);

  // ── Summon ("bring everyone to me") and reactions from others ──
  const seenSummon = useRef(new Map<number, number>());
  const seenReaction = useRef(new Map<number, number>());
  const [floating, setFloating] = useState<FloatingReaction[]>([]);
  const addFloating = useCallback((r: Omit<FloatingReaction, "key">) => {
    const key = Math.random().toString(36).slice(2);
    setFloating((f) => [...f.slice(-30), { ...r, key }]);
    setTimeout(() => setFloating((f) => f.filter((x) => x.key !== key)), 2600);
  }, []);
  useEffect(() => {
    for (const peer of peers) {
      const st = peer.summon?.t;
      if (st) {
        const seen = seenSummon.current.get(peer.clientId);
        seenSummon.current.set(peer.clientId, st);
        const fresh = seen === undefined ? Date.now() - st < 5000 : seen !== st;
        if (fresh && peer.summon) {
          setFollowing(null);
          flyTo(cameraForViewport(peer.summon.viewport));
          setToast(tr("{name} brought everyone to their view", { name: peer.name }));
        }
      }
      const r = peer.reaction;
      if (r) {
        const seen = seenReaction.current.get(peer.clientId);
        seenReaction.current.set(peer.clientId, r.t);
        const fresh = seen === undefined ? Date.now() - r.t < 3000 : seen !== r.t;
        if (fresh) addFloating({ emoji: r.emoji, x: r.x, y: r.y, color: peer.color });
      }
    }
  }, [peers, flyTo, cameraForViewport, addFloating]);

  const lastPointer = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const mv = (e: PointerEvent) => { lastPointer.current = { x: e.clientX, y: e.clientY }; };
    window.addEventListener("pointermove", mv);
    return () => window.removeEventListener("pointermove", mv);
  }, []);
  const react = (emoji: string) => {
    const sz = screenSize();
    const sp = lastPointer.current && lastPointer.current.y > 70 ? lastPointer.current : { x: sz.width / 2 + (Math.random() - 0.5) * 200, y: sz.height * 0.7 };
    const w = { x: (sp.x - camera.x) / camera.scale, y: (sp.y - camera.y) / camera.scale };
    rawApi.setPresence("reaction", { emoji, ...w, t: Date.now() });
    addFloating({ emoji, ...w, color: me?.color ?? "#0f8573" });
  };
  const summonEveryone = () => {
    rawApi.setPresence("summon", { t: Date.now(), viewport: myViewport() });
    setToast(tr("Everyone has been brought to your view"));
  };

  // ── Voting ──
  const vote = session.vote;
  const [voteOpen, setVoteOpen] = useState(false);
  const lastVoteId = useRef<string | null>(null);
  useEffect(() => {
    // Open the panel for everyone when a new vote starts.
    if (vote?.id && vote.id !== lastVoteId.current) {
      if (lastVoteId.current !== null || vote.open) setVoteOpen(true);
      lastVoteId.current = vote.id;
    }
  }, [vote?.id, vote?.open]);
  const voteKey = vote && me ? `${vote.id}|${me.id}` : null;
  const myVotes = useMemo(() => (voteKey ? votes.get(voteKey) ?? [] : []), [votes, voteKey]);
  const castVote = vote?.open && canEdit && voteKey
    ? (id: string) => {
        if (myVotes.includes(id)) rawApi.setVotes(voteKey, myVotes.filter((x) => x !== id));
        else if (myVotes.length < vote.votesPerUser) rawApi.setVotes(voteKey, [...myVotes, id]);
        else setToast(tr("You've used all your votes. Click one of your votes to take it back."));
      }
    : undefined;
  const badges = useMemo(() => {
    if (!vote) return undefined;
    const { counts } = tallyVotes(votes, vote.id);
    const showAll = !vote.open || !vote.anonymous;
    const m = new Map<string, { count: number; mine: number }>();
    const ids = new Set([...myVotes, ...(showAll ? counts.keys() : [])]);
    ids.forEach((id) => m.set(id, { count: showAll ? counts.get(id) ?? 0 : 0, mine: myVotes.includes(id) ? 1 : 0 }));
    return m;
  }, [vote, votes, myVotes]);

  // ── Presentation (frames as slides) ──
  const frames = useMemo(() => readingOrder(elements.filter((e) => e.type === "frame")), [elements]);
  // The slides: every frame in reading order, or the frames picked in the Slides panel, in its order (see slides.ts).
  const deck = useMemo(() => deckOf(elements), [elements]);
  const slides = useMemo(() => playable(deck), [deck]);
  const [slide, setSlide] = useState<number | null>(null);
  const [notesOn, setNotesOn] = useState(false);
  const presenting = slide !== null;
  const startPresenting = (toEveryone: boolean, fromId?: string) => {
    if (!slides.length) {
      setToast(deck.slides.length ? tr("Every slide is hidden. Show at least one in the Slides panel.") : tr("Add frames to the board first. Each frame becomes a slide."));
      return;
    }
    setSelection([]);
    setCommentsOpen(false); setChatOpen(false);
    setVoteOpen(false);
    setFollowing(null);
    setSlide(Math.max(0, slides.findIndex((f) => f.id === fromId)));
    if (toEveryone) rawApi.setPresence("presenting", true);
  };
  const stopPresenting = useCallback(() => { setSlide(null); rawApi.setPresence("presenting", false); }, [rawApi]);
  const current = slide !== null ? slides[Math.min(slide, slides.length - 1)] : undefined;
  useEffect(() => {
    if (!current || !canvasRef.current) return;
    flyTo(canvasRef.current.cameraFor({ x: current.x, y: current.y - 34, width: current.width, height: current.height + 34 }, 48));
  }, [current?.id, current?.x, current?.y, current?.width, current?.height, flyTo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!presenting) return;
    const key = (e: KeyboardEvent) => {
      if (["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key)) { e.preventDefault(); e.stopPropagation(); setSlide((s) => Math.min((s ?? 0) + 1, slides.length - 1)); }
      if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) { e.preventDefault(); e.stopPropagation(); setSlide((s) => Math.max((s ?? 0) - 1, 0)); }
      if (e.key === "Escape") stopPresenting();
      if (e.key.toLowerCase() === "n" && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); setNotesOn((o) => !o); }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [presenting, slides.length, stopPresenting]);
  // Auto-follow someone who presents to everyone.
  const presenter = peers.find((x) => x.presenting);
  useEffect(() => {
    if (presenter && !presenting && optedOutOf !== presenter.clientId && following !== presenter.clientId) {
      setFollowing(presenter.clientId);
      setToast(tr("{name} is presenting. You're following along.", { name: presenter.name }));
    }
    if (!presenter && optedOutOf !== null) setOptedOutOf(null);
  }, [presenter?.clientId, presenting]); // eslint-disable-line react-hooks/exhaustive-deps
  const [presentMenu, setPresentMenu] = useState(false);

  // ── Board menu › Board ──
  const member = !!p.user && !!p.workspaceId;
  const manage = member && p.canManage;
  const fail = (what: string) => (e: unknown) => {
    // A server action that redirects rejects with Next's redirect signal: let it through.
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")) throw e;
    setError(tr("Couldn't {what}. Try again.", { what }));
  };
  const boardActions = {
    onNew: member ? () => {
      const fd = new FormData();
      fd.set("template", "blank");
      if (folderId) fd.set("folderId", folderId);
      setImporting(tr("Creating a board…"));
      createBoard(p.workspaceId!, fd).catch(fail(tr("create a board"))).finally(() => setImporting(null));
    } : undefined,
    onDuplicate: member ? () => {
      setImporting(tr("Duplicating the board…"));
      // The live board is saved a moment after each change, so give the last edits time to land.
      setTimeout(() => duplicateBoard(p.boardId).catch(fail(tr("duplicate the board"))).finally(() => setImporting(null)), 1800);
    } : undefined,
    folders: p.folders,
    folderId,
    onMove: manage && p.folders?.length ? (id: string | null) => {
      const fd = new FormData();
      fd.set("folderId", id ?? "");
      moveBoardToFolder(p.boardId, fd)
        .then(() => { setFolderId(id); setToast(id ? tr("Moved to {folder}.", { folder: p.folders?.find((f) => f.id === id)?.name }) : tr("Moved out of its folder.")); })
        .catch(fail(tr("move the board")));
    } : undefined,
    starred,
    onToggleStar: member && p.starred != null ? () => {
      setStarred((v) => !v);
      toggleStar(p.boardId).catch((e) => { setStarred((v) => !v); fail(tr("star the board"))(e); });
    } : undefined,
    onDelete: manage ? () => {
      if (!window.confirm(tr("Delete “{title}” for everyone? This can't be undone.", { title }))) return;
      deleteBoard(p.boardId).then(() => { window.location.href = `/w/${p.workspaceId}`; }).catch(fail(tr("delete the board")));
    } : undefined,
    background: session.background,
    onBackground: canEdit ? (c: string | null) => api.setSession("background", c) : undefined,
    hasStartView: !!session.startView,
    onStartView: canEdit ? (set: boolean) => {
      api.setSession("startView", set ? myViewport() : null);
      setToast(set ? tr("The board now opens on this view for everyone.") : tr("The board now opens on the whole board."));
    } : undefined,
    onHistory: canEditBoard ? () => { setHistoryOpen(true); setAiOpen(false); setCommentsOpen(false); setChatOpen(false); setVoteOpen(false); } : undefined,
    onDetails: p.details ? () => setInfoDialog("details") : undefined,
    onCover: member && canEdit ? () => setInfoDialog("cover") : undefined,
  };

  // Fit the board to the screen once the first sync arrives.
  const fitted = useRef(false);
  useEffect(() => {
    if (!synced || fitted.current) return;
    // The canvas is loaded lazily, so wait until it has mounted.
    const tryFit = () => {
      if (!canvasRef.current) return void setTimeout(tryFit, 50);
      fitted.current = true;
      // Opened from a board link to one of its frames (`?at=<id>`): that frame, with its title.
      const at = landingItem();
      const target = at ? elementsRef.current.find((e) => e.id === at) : undefined;
      if (target) {
        takeTabCamera(p.boardId);
        setCamera(canvasRef.current.cameraFor({ x: target.x, y: target.y - 34, width: target.width, height: target.height + 34 }, 48));
        return;
      }
      // Back on this board through its tab: the view it was left on.
      const back = takeTabCamera(p.boardId);
      // A first-timer's sample board opens on its "Start here" frame, the width of the screen, from the top.
      const start = !back && p.tips ? elementsRef.current.find((e) => e.type === "frame" && e.id.startsWith(START_FRAME_PREFIX)) : undefined;
      if (back) setCamera(back);
      else if (start) {
        const s = canvasRef.current.size();
        const phone = s.width < 640;
        const scale = Math.min((s.width - (phone ? 24 : 180)) / start.width, 0.8);
        // Below the top bar, leaving room for the frame's title above it.
        setCamera({ scale, x: s.width / 2 - (start.x + start.width / 2) * scale, y: (phone ? 96 : 110) - start.y * scale });
      } else if (session.startView) setCamera(cameraForViewport(session.startView));
      else canvasRef.current.fitContent();
    };
    tryFit();
  }, [synced]);
  useRememberCamera(p.boardId, camera, synced && fitted.current);
  // Board tabs, for workspace members: the boards open in this browser, to go between without the boards list.
  const tabsOn = !!p.user && !!p.workspaceId;
  const openBoards = useOpenBoards(tabsOn ? p.user!.id : null, { id: p.boardId, title });
  useTabShortcuts(openBoards);
  const boardsHome = p.workspaceId ? `/w/${p.workspaceId}` : "/w";

  // Drop selection of elements that were deleted (possibly by someone else).
  useEffect(() => {
    const ids = new Set(elements.map((e) => e.id));
    if (selection.some((s) => !ids.has(s))) setSelection(selection.filter((s) => ids.has(s)));
  }, [elements, selection, setSelection]);

  const selected = useMemo(() => elements.filter((e) => selection.includes(e.id)), [elements, selection]);
  // HTML embeds and live pages: which of them run in this tab (see embedRuns.ts).
  const runEmbeds = useMemo(() => elements.filter(runsOnBoard) as EmbedElement[], [elements]);
  const embedRuns = useEmbedRuns(runEmbeds);
  const embedOrigin = p.embedOrigin ?? "";
  /** Saves the files behind the given elements (images, videos, PDFs, uploaded files), pictures in the format `as` names. Editors only; the server checks too. */
  const downloadSelection = async (els: BoardElement[], as?: ImageExport) => {
    if (!canEdit) return;
    let items = downloadsFor(els, elements);
    if (!items.length) { setToast(tr("Nothing to download in the selection.")); return; }
    // A PDF changed in its editor is saved with those changes.
    const edited = items.filter((d): d is { url: string; name: string } => "url" in d && !d.picture && /\.pdf$/i.test(d.name) && hasPdfEdits(pdfEditsOf(d.url)));
    for (const d of edited) await downloadPdf(d.url, d.name.replace(/\.pdf$/i, ""));
    items = items.filter((d) => !edited.includes(d as { url: string; name: string }));
    if (!items.length) return;
    try {
      setToast(items.length > 1 ? tr("Downloading {length} files…", { length: items.length }) : tr("Downloading…"));
      await runDownloads(items, p.boardId, p.shareToken, setToast, as);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Download failed"));
    }
  };
  const selectedDownloads = useMemo(() => downloadsFor(selected, elements), [selected, elements]);

  // ── Architecture: scale, units, plan import ──
  const unit: Unit = session.unit ?? "m";
  const [placingSymbol, setPlacingSymbol] = useState<string | null>(null);
  const [importing, setImporting] = useState<string | null>(null);
  /** Heavy videos being made smaller in the background while the person keeps working. */
  const [shrinkJobs, setShrinkJobs] = useState<{ id: string; name: string; progress: number; retry: number; abort: AbortController;
    /** Where the video will land, drawn as a ghost on the board until it's there; `preview` shows the original's first frame. */
    x: number; y: number; w: number; h: number; preview: string; dx?: number; dy?: number }[]>([]);
  /** The last background video that landed on the board, with a button to go to it. */
  const [videoReady, setVideoReady] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (!videoReady) return;
    const t = setTimeout(() => setVideoReady(null), 12000);
    return () => clearTimeout(t);
  }, [videoReady]);
  // Leaving the board would throw the work away.
  useEffect(() => {
    if (!shrinkJobs.length) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [shrinkJobs.length]);
  /** Videos over the limit, waiting for the person to say whether to lower their quality. */
  const [shrinkAsk, setShrinkAsk] = useState<{ items: { file: File; plan: ShrinkPlan | PdfShrinkPlan }[]; resolve: (yes: boolean) => void } | null>(null);
  /** Pictures over the limit, waiting for the person to pick a smaller quality or a folder that keeps the originals. */
  const [pictureAsk, setPictureAsk] = useState<{ files: File[]; resolve: (choice: HeavyChoice | null) => void } | null>(null);
  const [scaleDialog, setScaleDialog] = useState<{ lengthPx: number | null; plan: ImageElement | null } | null>(null);
  const planInputRef = useRef<HTMLInputElement>(null);
  const planAt = (pt: { x: number; y: number }) => {
    for (let i = elements.length - 1; i >= 0; i--) {
      const e = elements[i];
      if (e.type === "image" && pt.x >= e.x && pt.x <= e.x + e.width && pt.y >= e.y && pt.y <= e.y + e.height) return e as ImageElement;
    }
    return null;
  };
  const selectedPlan = selected.length === 1 && selected[0].type === "image" ? (selected[0] as ImageElement) : null;
  const scaleText = (() => {
    const describe = (mpp: number) => `100 px = ${formatLength(mpp * 100, unit)}`;
    if (selectedPlan) {
      const mpp = metersPerPxOfPlan(selectedPlan);
      if (!mpp) return tr("This plan has no scale yet");
      const pw = selectedPlan.plan?.paperWidthPt;
      return pw ? tr("Plan at 1:{v0}", { v0: Math.round((mpp * selectedPlan.width) / (PT_IN_METERS * pw)) }) : tr("Plan: {v0}", { v0: describe(mpp) });
    }
    const scaled = elements.filter((e) => e.type === "image" && (e as ImageElement).scale).length;
    if (session.boardScale) return tr("Board: {v0}", { v0: describe(session.boardScale.metersPerPx) });
    return scaled ? trn(scaled, "{n} scaled plan", "{n} scaled plans") : tr("No scale set");
  })();

  const storeThumb = useCallback((aid: string, blob: Blob) => {
    const share = p.shareToken ? `?share=${encodeURIComponent(p.shareToken)}` : "";
    return fetch(`/api/assets/${aid}/thumb${share}`, { method: "PUT", headers: { "content-type": blob.type }, body: blob });
  }, [p.shareToken]);
  // Editors store the previews their board had to make for older pictures, so the next visit loads those instead.
  useEffect(() => {
    setThumbUploader(canEdit ? storeThumb : null);
    return () => setThumbUploader(null);
  }, [canEdit, storeThumb]);
  const uploadBlob = async (blob: Blob, name: string, opts?: { /** A picture over the limit, kept as it is in a folder. */ keep?: boolean }) => {
    const type = blob.type || mediaTypeFromName(name);
    // Big files go up in pieces when the server asks for that (files kept in the database); the first piece starts the upload.
    const fail = async (res: Response) => new Error(((await res.json().catch(() => ({}))).error && tr((await res.json().catch(() => ({}))).error)) ?? tr("Upload failed ({status})", { status: res.status }));
    const first = p.uploads?.pieces !== false && blob.size > UPLOAD_PIECE ? blob.slice(0, UPLOAD_PIECE) : blob;
    const res = await fetch(`/api/boards/${p.boardId}/assets${q}${opts?.keep ? `${q ? "&" : "?"}keep=1` : ""}`, { method: "POST", headers: { "content-type": type, "x-file-size": String(blob.size) }, body: first });
    if (!res.ok) throw await fail(res);
    const { url, pieceBytes } = (await res.json()) as { url: string; pieceBytes?: number };
    if (first.size < blob.size) {
      if (!pieceBytes) throw new Error(tr("Upload failed (the server didn't take the whole file)"));
      const aid = assetIdOf(url);
      for (let at = first.size; at < blob.size; at += pieceBytes) {
        const sep = q ? "&" : "?";
        const put = await fetch(`/api/boards/${p.boardId}/assets/${aid}${q}${sep}offset=${at}`, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: blob.slice(at, at + pieceBytes) });
        if (!put.ok) throw await fail(put);
      }
    }
    // Pictures get a small preview for when the board is zoomed out.
    const aid = assetIdOf(url);
    // A GIF plays from the bytes at hand instead of being downloaded again, and shows its still meanwhile.
    if (aid && type === "image/gif") primeGif(url, blob.arrayBuffer());
    if (aid) {
      await thumbFromBlob(blob).then((t) => {
        if (!t) return null;
        if (type === "image/gif") primeThumb(url, loadBlobPicture(t));
        return storeThumb(aid, t);
      }).catch(() => { /* the board makes one later */ });
    }
    return url;
  };
  const importPlan = async (file: File) => {
    const center = canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
    const baseZ = elements.reduce((m, e) => Math.min(m, e.z), 0) - 1000;
    const name = file.name.replace(/\.[^.]+$/, "");
    try {
      const created: ImageElement[] = [];
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        setImporting(tr("Reading PDF…"));
        const { renderPdf } = await import("./pdfImport");
        const pages = await renderPdf(file, (d, t) => setImporting(tr("Rendering {d}/{t}…", { d, t })));
        const source = await uploadBlob(file, file.name).catch(() => undefined);
        let x = center.x - (pages[0]?.widthPt ?? 0) / 2;
        for (const pg of pages) {
          setImporting(tr("Uploading {page}/{length}…", { page: pg.page, length: pages.length }));
          const url = await uploadBlob(pg.blob, `${name}-p${pg.page}.png`);
          const el = makeElement("image", x, center.y - pg.heightPt / 2, {
            width: pg.widthPt, height: pg.heightPt, fill: "transparent", stroke: "transparent", locked: true, z: baseZ + pg.page,
          }) as ImageElement;
          el.src = url;
          el.plan = { name, page: pg.page, paperWidthPt: pg.widthPt, ...(source && { source }) };
          created.push(el);
          x += pg.widthPt + 120;
        }
      } else if (file.type.startsWith("image/")) {
        setImporting(tr("Uploading…"));
        const url = await uploadBlob(file, file.name);
        const img = new window.Image();
        await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = url; });
        const k = Math.min(1, 4000 / Math.max(img.width, img.height));
        const el = makeElement("image", center.x - (img.width * k) / 2, center.y - (img.height * k) / 2, {
          width: img.width * k, height: img.height * k, fill: "transparent", stroke: "transparent", locked: true, z: baseZ,
        }) as ImageElement;
        el.src = url;
        el.plan = { name };
        created.push(el);
      } else {
        throw new Error(tr("Choose a PDF or an image (PNG, JPEG, WebP)"));
      }
      api.add(created);
      const b = unionRect(created.map(elBounds));
      if (b && canvasRef.current) flyTo(canvasRef.current.cameraFor(b, 80));
      setToast(created.length > 1 ? tr("Imported {length} sheets. Set the scale to start measuring.", { length: created.length }) : tr("Plan imported. Set the scale to start measuring."));
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Import failed"));
    } finally {
      setImporting(null);
    }
  };

  // ── Shapes & embeds ──
  const [placingShape, setPlacingShape] = useState("triangle");
  // The colors the shape picker puts new shapes down in, remembered on this device.
  const [shapeStyle, setShapeStyleState] = useState<ShapeStyle>(SHAPE_STYLES[0]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("schema.shapeStyle") ?? "null");
      if (saved && typeof saved.fill === "string" && typeof saved.stroke === "string") setShapeStyleState({ fill: saved.fill, stroke: saved.stroke });
    } catch { /* keep the default */ }
  }, []);
  const setShapeStyle = (st: ShapeStyle) => {
    setShapeStyleState(st);
    try { localStorage.setItem("schema.shapeStyle", JSON.stringify(st)); } catch { /* private mode */ }
  };
  const [tableSize, setTableSize] = useState<TableSize>(DEFAULT_TABLE_SIZE);
  /** The embed dialog: adding one (a link, HTML, or a widget from AI), or the code of one on the board. */
  const [embedDialog, setEmbedDialog] = useState<{ tab: EmbedDialogTab; el?: EmbedElement; draft?: EmbedDraft; by?: string | null } | null>(null);
  const [viewing, setViewing] = useState<EmbedElement | null>(null);
  const [playingVideo, setPlayingVideo] = useState<VideoElement | null>(null);
  // The 3D model being turned: in place over its item, or expanded to the whole screen. One at a time, so a board with
  // many models only ever draws one of them live; the others stay pictures.
  const [liveModel, setLiveModel] = useState<{ id: string; expanded: boolean } | null>(null);
  const modelInputRef = useRef<HTMLInputElement>(null);
  const [cropping, setCropping] = useState<string | null>(null);
  const [insideMap, setInsideMap] = useState<string | null>(null);
  /** The GIF maker: the pictures or the video it was opened on, and where its GIF goes on the board. */
  const [gifFrom, setGifFrom] = useState<{ source: GifSource; from: { x: number; y: number; width: number; height: number }; next: { x: number; y: number; width: number; height: number } } | null>(null);
  const openGifMaker = (els: (ImageElement | VideoElement)[]) => {
    const box = unionRect(els.map(elBounds));
    if (!box || !els.length) return;
    const first = els[0];
    const source: GifSource = first.type === "video" ? { kind: "video", video: first }
      : { kind: "pictures", pictures: pictureOrder(els as ImageElement[]) };
    const lead = source.kind === "pictures" ? source.pictures[0] : first;
    const shown = els.find((e) => e.id === lead.id) ?? first;
    // The GIF lands to the right of what it was made from, as large as the first of them.
    setGifFrom({ source, from: box, next: { x: box.x + box.width + 40, y: box.y, width: shown.width, height: shown.height } });
  };
  const addGif = async (gif: Blob, size: { width: number; height: number }) => {
    if (!gifFrom) return;
    const url = await uploadBlob(gif, "animation.gif");
    const { next } = gifFrom;
    // As wide as the item it was made from, in the GIF's own proportions.
    const height = next.width * (size.height / size.width);
    const el = Object.assign(makeElement("image", next.x, next.y, { width: next.width, height, fill: "transparent", stroke: "transparent" }) as ImageElement, { src: url, animated: true });
    api.add([el]);
    setSelection([el.id]);
    // Brings the GIF into view next to what it was made from: it can land off the screen.
    const both = unionRect([gifFrom.from, elBounds(el)]);
    if (both && canvasRef.current) flyTo(canvasRef.current.cameraFor(both, 80));
    setGifFrom(null);
    setToast(tr("GIF added to the board"));
  };
  /** Re-encodes the selected pictures at a lower quality (and makes it the default for new uploads). */
  const reduceSelectedImages = async (q: Quality) => {
    setQuality(q);
    const imgs = selected.filter((e): e is ImageElement => e.type === "image" && !(e as ImageElement).animated);
    if (q === "original" || !imgs.length) { setToast(q === "original" ? tr("New uploads: original quality") : tr("New uploads: {q} quality", { q: tr(q) })); return; }
    let saved = 0;
    try {
      for (const [i, im] of imgs.entries()) {
        setImporting(tr("Reducing {v0}/{length}…", { v0: i + 1, length: imgs.length }));
        const blob = await (await fetch(im.src)).blob();
        const small = await reduceImage(blob, q);
        if (small === blob) continue;
        const url = await uploadBlob(small, "image");
        api.update(im.id, { src: url } as Partial<BoardElement>);
        saved += blob.size - small.size;
      }
      setToast(saved ? tr("Saved {v0} MB. New uploads use this quality too.", { v0: (saved / 1024 / 1024).toFixed(1) }) : tr("Already at this size or smaller. New uploads use this quality too."));
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Couldn't reduce the images"));
    } finally { setImporting(null); }
  };
  const [openDoc, setOpenDoc] = useState<string | null>(null);
  const openDocEl = openDoc ? (elements.find((e) => e.id === openDoc && e.type === "doc") as DocElement | undefined) : undefined;
  const addDoc = () => { setPlacing(makeElement("doc", -130, -160)); setTool("select"); };
  // ── Folders: files kept together on the board, to open and download ──
  const [openFolder, setOpenFolderState] = useState<string | null>(null);
  const setOpenFolder = (id: string | null) => { setOpenFolderState(id); if (id) { setOpenDoc(null); setOpenCalendar(null); } };
  const openFolderEl = openFolder ? (elements.find((e) => e.id === openFolder && e.type === "folder") as FolderElement | undefined) : undefined;
  const [folderBusy, setFolderBusy] = useState<{ id: string; msg: string } | null>(null);
  const addFolder = () => { setPlacing(makeElement("folder", -130, -100)); setTool("select"); };
  // ── Calendars: a month or week; notes and task cards dropped on a day belong to it ──
  const [openCalendar, setOpenCalendar] = useState<string | null>(null);
  const openCalendarEl = openCalendar ? (elements.find((e) => e.id === openCalendar && e.type === "calendar") as CalendarElement | undefined) : undefined;
  const addCalendar = () => { setPlacing(makeElement("calendar", 0, 0)); setTool("select"); };
  /** Changes a calendar and moves the items on its days to where their days now are (those not shown stay put away). */
  const changeCalendar = (cal: CalendarElement, patch: Partial<CalendarElement>) => {
    if (!canEdit) return;
    const next = { ...cal, ...patch } as CalendarElement;
    api.updateMany([{ id: cal.id, patch: patch as Partial<BoardElement> }, ...layoutDays(next, elements)]);
  };
  // Google Calendar: events of the Google calendars shown on board calendars, and their items added to them.
  const gcal = useGoogleEvents(p.boardId, p.shareToken, elements);
  useGoogleAutoSync(p.boardId, p.shareToken, elements, gcal.links, api, canEdit && !preview, (msg) => setError(tr("Google Calendar: {msg}", { msg })));
  const selectedCalendar = selected.length === 1 && selected[0].type === "calendar" ? (selected[0] as CalendarElement) : null;
  /** Uploads files into a folder as they are (pictures aren't made lighter: a folder keeps originals), each added once it's up. */
  const addToFolder = async (id: string, list: File[]) => {
    if (!canEdit) return;
    // A picture over the limit is kept too, where the deployment stores files that large: nothing draws it on the board.
    const kept = (f: File) => isHeavyPicture(f) && heavyPictureOptions(f, heavyLimits).keep;
    const files = list.filter((f) => f.size <= FILE_MAX_BYTES || kept(f));
    const skipped = list.length - files.length;
    const failed: string[] = [];
    for (const [i, f] of files.entries()) {
      const name = f.name || tr("file");
      setFolderBusy({ id, msg: files.length > 1 ? tr("Uploading {name} ({i} of {count})…", { name, i: i + 1, count: files.length }) : tr("Uploading {name}…", { name }) });
      try {
        const url = await uploadBlob(f, name, { keep: kept(f) });
        const cur = api.get(id) as FolderElement | undefined;
        if (!cur) break; // the folder was deleted meanwhile
        const file: FolderFile = {
          id: newId(), url, name, type: f.type || mediaTypeFromName(name), size: f.size, added: new Date().toISOString(),
          ...(p.user && { by: p.user.name }),
        };
        api.update(id, { files: [...(cur.files ?? []), file] } as Partial<BoardElement>);
      } catch (e) {
        failed.push(`${name}: ${e instanceof Error ? e.message : "upload failed"}`);
      }
    }
    setFolderBusy(null);
    if (failed.length) setError(tr("Couldn't add {files}", { files: failed.join("; ") }));
    else if (skipped) setToast(trn(skipped, "{n} file was skipped (files must be under {mb} MB)", "{n} files were skipped (files must be under {mb} MB)", { mb: FILE_MAX_BYTES / 1024 / 1024 }));
    else if (files.length && openFolder !== id) {
      const el = api.get(id) as FolderElement | undefined;
      setToast(trn(files.length, "Added {n} file to “{folder}”.", "Added {n} files to “{folder}”.", { folder: el?.title || tr("Folder") }));
    }
  };
  // Dragging files (or a sticker from the panel) over the board: what is being dragged, and the folder under it, if any.
  const [dropHover, setDropHover] = useState<{ kind: "files" | "item"; folderId: string | null } | null>(null);
  const dropPadRef = useRef<HTMLDivElement | null>(null);
  const dropPt = useRef({ x: 0, y: 0 });
  const dropFolder = dropHover?.folderId ? elements.find((e): e is FolderElement => e.id === dropHover.folderId && e.type === "folder") ?? null : null;
  /** The folder under a board point, if any (the topmost). */
  const folderAt = (pt: { x: number; y: number }) => {
    for (let i = elements.length - 1; i >= 0; i--) {
      const e = elements[i];
      if (e.type === "folder" && !e.rotation && pt.x >= e.x && pt.x <= e.x + e.width && pt.y >= e.y && pt.y <= e.y + e.height) return e;
    }
    return null;
  };
  const downloadFolderFiles = async (files: FolderFile[], name: string) => {
    if (!canEdit) return;
    try {
      setToast(files.length > 1 ? tr("Packing {name}…", { name }) : tr("Downloading…"));
      await saveZip(files, name, p.boardId, p.shareToken, setToast);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Download failed"));
    }
  };
  // ── Multi-page PDFs: one item on the board (its first page) that expands into all its pages, and reads full screen ──
  // Pages are rendered when they're needed: the first few in the background once a PDF is added, the rest when someone expands
  // or reads it. Each rendered page is kept in the "pdfPages" map (by the PDF file and page), outside the elements, so filling it
  // in never mixes with what undo takes back, and copies of the item share it.
  const pdfRenders = useMemo(() => ydoc.getMap<string>("pdfPages"), [ydoc]);
  const [pdfRenderTick, setPdfRenderTick] = useState(0);
  useEffect(() => {
    const bump = () => setPdfRenderTick((t) => t + 1);
    pdfRenders.observe(bump);
    return () => pdfRenders.unobserve(bump);
  }, [pdfRenders]);
  const pdfKey = (source: string, page: number) => `${assetIdOf(source) ?? source}|${page}`;
  /** A page's picture, if it has been rendered. */
  const pdfPageSrc = useCallback((doc: ImageElement, page: number): string | undefined => {
    const plan = doc.plan!;
    if (page === 1) return doc.src;
    return plan.pages?.[page - 1]?.src ?? (plan.source ? pdfRenders.get(pdfKey(plan.source, page)) : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfRenders, pdfRenderTick]);
  const openPdfs = useRef(new Map<string, Promise<import("./pdfImport").OpenPdf>>());
  const pdfInFlight = useRef(new Map<string, Promise<string>>());
  /** Opens a PDF kept on the board (editors only: the original is a download), once per file. */
  const openStoredPdf = (source: string, name: string, file?: File) => {
    let open = openPdfs.current.get(source);
    if (!open) {
      open = (async () => {
        const { openPdf } = await import("./pdfImport");
        const { downloadUrl } = await import("./downloads");
        const data = file ? await file.arrayBuffer() : await fetch(downloadUrl(source, `${name}.pdf`, p.boardId, p.shareToken)).then((r) => {
          if (r.status === 403) throw new Error(tr("Only editors can open the original PDF."));
          if (!r.ok) throw new Error(tr("Couldn't read the PDF."));
          return r.arrayBuffer();
        });
        return openPdf(data, PDF_MAX_PAGES);
      })();
      open.catch(() => openPdfs.current.delete(source));
      openPdfs.current.set(source, open);
    }
    return open;
  };
  /** Renders and uploads one page of a PDF item, unless it already has been; returns its picture. */
  const renderPdfPage = (doc: ImageElement, page: number, file?: File): Promise<string> => {
    const have = pdfPageSrc(doc, page);
    if (have) return Promise.resolve(have);
    const plan = doc.plan!;
    if (!plan.source) return Promise.reject(new Error(tr("The original PDF isn't on the board.")));
    const key = pdfKey(plan.source, page);
    const known = pdfRenders.get(key) ?? pdfInFlight.current.get(key);
    if (known) return Promise.resolve(known);
    const job = (async () => {
      const pdf = await openStoredPdf(plan.source!, plan.name, file);
      const blob = await pdf.render(page, pdfSideFor(getQuality()));
      const url = await uploadBlob(blob, `${plan.name}-p${page}.${blob.type.split("/")[1] ?? "png"}`);
      pdfRenders.set(key, url);
      return url;
    })();
    pdfInFlight.current.set(key, job);
    job.finally(() => pdfInFlight.current.delete(key)).catch(() => undefined);
    return job;
  };
  const [pdfWork, setPdfWork] = useState<{ id: string; msg: string; cancel: () => void } | null>(null);
  /** Renders the pages of a PDF item that are missing, in order, showing progress. False when it was stopped or failed. */
  const renderPdfPages = async (doc: ImageElement, pages: number[], verb: string, file?: File) => {
    const todo = pages.filter((n) => !pdfPageSrc(doc, n));
    if (!todo.length) return true;
    let stop = false;
    for (const [i, n] of todo.entries()) {
      if (stop) break;
      setPdfWork({ id: doc.id, msg: tr("{verb} page {v1} of {length}…", { verb, v1: i + 1, length: todo.length }), cancel: () => { stop = true; } });
      try { await renderPdfPage(doc, n, file); } catch (e) {
        setPdfWork(null);
        setError(e instanceof Error ? e.message : tr("Couldn't render the PDF"));
        return false;
      }
    }
    setPdfWork(null);
    return !stop;
  };
  const pdfApi = useRef({ renderPdfPages });
  pdfApi.current = { renderPdfPages };

  /** Lays every page of a PDF item out on the board, next to its first page, rendering the pages that aren't ready yet. */
  const expandPdf = async (id: string) => {
    let doc = api.get(id) as ImageElement | undefined;
    const laidOut = () => elements.some((e) => isPdfPageOf(e, id));
    if (!canEdit || !isPdfDoc(doc) || (doc.plan!.expanded && laidOut())) return;
    const n = doc.plan!.pages!.length;
    if (!(await renderPdfPages(doc, Array.from({ length: n - 1 }, (_, i) => i + 2), tr("Preparing")))) return;
    doc = api.get(id) as ImageElement | undefined;
    if (!isPdfDoc(doc)) return;
    const z = doc.z;
    const pages = expandLayout(doc).map((cell) => {
      const el = makeElement("image", cell.x, cell.y, { width: cell.width, height: cell.height, fill: "transparent", stroke: "transparent", z: z + cell.page / 1000 }) as ImageElement;
      el.src = pdfPageSrc(doc!, cell.page)!;
      el.plan = { name: doc!.plan!.name, page: cell.page, paperWidthPt: doc!.plan!.pages![cell.page - 1].w, of: id, ...(doc!.plan!.source && { source: doc!.plan!.source }) };
      return el;
    });
    rawApi.add(pages);
    api.update(id, { plan: { ...doc.plan!, expanded: true } } as Partial<BoardElement>);
    const all = unionRect([doc, ...pages].map(elBounds));
    if (all && canvasRef.current) {
      const cam = canvasRef.current.cameraFor(all, 80);
      if (cam.scale < camera.scale) flyTo(cam);
    }
    setToast(tr("Laid out {n} pages. Collapse gathers them back into one.", { n }));
  };
  /** Gathers a PDF's laid-out pages back into its first page. Markup drawn on the pages stays where it is. */
  const collapsePdf = (id: string) => {
    const doc = api.get(id) as ImageElement | undefined;
    if (!canEdit || !isPdfDoc(doc)) return;
    const pages = elements.filter((e) => isPdfPageOf(e, id)).map((e) => e.id);
    ydoc.transact(() => {
      if (pages.length) rawApi.remove(pages);
      api.update(id, { plan: { ...doc.plan!, expanded: false } } as Partial<BoardElement>);
    });
    setSelection([id]);
  };
  /** PDFs added before they could be expanded (one picture per page): turns them into one item, their first page. */
  const collapseLegacyPdf = (el: ImageElement) => {
    const group = legacyPdfPages(el, elements);
    if (!canEdit || !group) return;
    const [first, ...rest] = group;
    ydoc.transact(() => {
      rawApi.remove(rest.map((e) => e.id));
      api.update(first.id, { plan: { ...first.plan!, pages: pagesFromLegacy(group), expanded: false } } as Partial<BoardElement>);
    });
    setSelection([first.id]);
  };
  /** The Expand or Collapse button for the selection: a PDF item, some of its laid-out pages, or a PDF added page by page. */
  const selectedRunEmbed = selected.length === 1 && runsOnBoard(selected[0]) ? (selected[0] as EmbedElement) : null;
  /** What the edit bar offers for a selected Google file, or for a table read from Google Sheets. */
  const selectedGoogle = (() => {
    if (selected.length !== 1) return undefined;
    const el = selected[0];
    if (el.type === "embed" && (el as EmbedElement).google) {
      const g = (el as EmbedElement).google!;
      return {
        onOpen: () => { window.open(googleOpenUrl(g, (el as EmbedElement).url), "_blank", "noopener,noreferrer"); },
        onTable: g.kind === "spreadsheet" && !g.published && p.user ? () => setSheetFor(el as EmbedElement) : undefined,
        onImage: canEdit && p.user && !el.locked && isDrivePicture({ ref: g, title: (el as EmbedElement).title ?? "" }) ? () => { void drivePictureToImage(el as EmbedElement); } : undefined,
      };
    }
    if (el.type === "table" && el.meta?.sheet) {
      const src = el.meta.sheet;
      return {
        onOpen: () => { window.open(googleOpenUrl({ kind: "spreadsheet", id: src.file, gid: src.gid }), "_blank", "noopener,noreferrer"); },
        onRefresh: p.user ? () => { void refreshSheetTable(el as TableElement); } : undefined,
        from: src.name ? `${src.name} · ${src.range}` : src.range,
      };
    }
    return undefined;
  })();
  const selectedPdf = (() => {
    if (!selected.length || !canEdit) return undefined;
    const byId = (id: string) => elements.find((e) => e.id === id);
    const doc = pdfDocOf(selected[0], byId);
    if (doc && selected.every((e) => e.id === doc.id || isPdfPageOf(e, doc.id))) {
      // A copy of an expanded item says it's expanded but has no pages of its own.
      const expanded = !!doc.plan!.expanded && elements.some((e) => isPdfPageOf(e, doc.id));
      return { pages: doc.plan!.pages!.length, expanded, onToggle: () => (expanded ? collapsePdf(doc.id) : void expandPdf(doc.id)),
        onRead: () => setReadingPdf({ id: doc.id, page: selected.length === 1 ? ((selected[0] as ImageElement).plan?.page ?? 1) : 1 }) };
    }
    const group = selected.length === 1 ? legacyPdfPages(selected[0], elements) : null;
    const sheet = selected.length === 1 && isPdfSheet(selected[0]) ? selected[0] : null;
    const onRead = sheet ? () => setReadingPdf({ id: sheet.id, page: sheet.plan!.page! }) : undefined;
    if (group) return { pages: group.length, expanded: true, onToggle: () => collapseLegacyPdf(selected[0] as ImageElement), onRead };
    return sheet ? { pages: 1, expanded: false, onRead } : undefined;
  })();
  // ── The PDF editor: markup and page changes are kept beside the file (the "pdfEdits" map), shared live, and written into the
  // PDF when it is downloaded. The stored file itself never changes. ──
  const pdfEditsMap = useMemo(() => ydoc.getMap<unknown>("pdfEdits"), [ydoc]);
  const [pdfEdits, setPdfEdits] = useState<Map<string, PdfEdits>>(() => new Map());
  useEffect(() => {
    const read = () => setPdfEdits((before) => readPdfEdits(pdfEditsMap.entries(), before));
    read();
    pdfEditsMap.observe(read);
    return () => pdfEditsMap.unobserve(read);
  }, [pdfEditsMap]);
  // Undo in the editor takes back only what this person did there, since it was opened.
  const pdfUndo = useRef<Y.UndoManager | null>(null);
  const [pdfUndoState, setPdfUndoState] = useState({ undo: false, redo: false });
  useEffect(() => {
    const um = new Y.UndoManager(pdfEditsMap, { trackedOrigins: new Set(["pdf-editor"]), captureTimeout: 0 });
    pdfUndo.current = um;
    const read = () => setPdfUndoState({ undo: um.undoStack.length > 0, redo: um.redoStack.length > 0 });
    for (const ev of ["stack-item-added", "stack-item-popped", "stack-cleared"] as const) um.on(ev, read);
    return () => { um.destroy(); pdfUndo.current = null; };
  }, [pdfEditsMap]);
  const pdfEditApi = (source: string): PdfEditApi => {
    const file = pdfFileKey(source);
    const change = (fn: () => void) => ydoc.transact(fn, "pdf-editor");
    return {
      setMark: (page, mark) => change(() => pdfEditsMap.set(markKey(file, page, mark.id), mark)),
      removeMarks: (page, ids) => change(() => ids.forEach((id) => pdfEditsMap.delete(markKey(file, page, id)))),
      setOrder: (order) => change(() => { if (order) pdfEditsMap.set(orderKey(file), order); else pdfEditsMap.delete(orderKey(file)); }),
      setTurn: (page, turn) => change(() => { if (turn) pdfEditsMap.set(turnKey(file, page), turn); else pdfEditsMap.delete(turnKey(file, page)); }),
      undo: () => { pdfUndo.current?.undo(); },
      redo: () => { pdfUndo.current?.redo(); },
      canUndo: pdfUndoState.undo,
      canRedo: pdfUndoState.redo,
    };
  };
  const pdfEditsOf = (source: string | undefined) => (source && pdfEdits.get(pdfFileKey(source))) || NO_PDF_EDITS;
  /** The markup drawn on the PDF page an image shows, so the board shows it too. */
  const pdfMarksCache = useRef(new WeakMap<object, Map<number, { marks: import("@/lib/board/pdfEdit").PdfMark[]; widthPt: number }>>());
  const pdfMarksOf = useCallback((el: ImageElement) => {
    const shown = pdfPageShown(el);
    const marks = shown && pdfEdits.get(shown.file)?.marks[shown.page];
    if (!marks?.length) return undefined;
    // The same answer for the same markup, so an item is only drawn again when its markup changes.
    let byWidth = pdfMarksCache.current.get(marks);
    if (!byWidth) pdfMarksCache.current.set(marks, (byWidth = new Map()));
    let out = byWidth.get(shown!.widthPt);
    if (!out) byWidth.set(shown!.widthPt, (out = { marks, widthPt: shown!.widthPt }));
    return out;
  }, [pdfEdits]);
  /** Saves a PDF with what was changed in the editor written into it, or the file as it is when nothing was. */
  const downloadPdf = async (source: string, name: string) => {
    const edits = pdfEditsOf(source);
    const fileName = `${name || "document"}.pdf`;
    try {
      const { downloadUrl, saveBlob, runDownloads } = await import("./downloads");
      if (!hasPdfEdits(edits)) { await runDownloads([{ url: source, name: fileName }], p.boardId, p.shareToken, setToast); return; }
      setToast(tr("Preparing the PDF…"));
      const res = await fetch(downloadUrl(source, fileName, p.boardId, p.shareToken));
      if (res.status === 403) throw new Error(tr("Only editors can download files from this board."));
      if (!res.ok) throw new Error(tr("Couldn't read the PDF."));
      const { writePdfEdits, PdfNotEditable } = await import("@/lib/board/pdfExport");
      const { textPicture } = await import("./pdfText");
      try {
        const bytes = await writePdfEdits(await res.arrayBuffer(), edits, textPicture);
        saveBlob(new Blob([bytes as BlobPart], { type: "application/pdf" }), fileName);
        setToast(tr("Downloaded with your changes."));
      } catch (e) {
        if (!(e instanceof PdfNotEditable)) throw e;
        throw new Error(tr("This PDF is protected, so it can't be saved with changes. The markup stays on the board."));
      }
    } catch (e) {
      setToast(null);
      setError(e instanceof Error ? e.message : tr("Download failed"));
    }
  };

  const [readingPdf, setReadingPdfState] = useState<{ id: string; page: number } | null>(null);
  const setReadingPdf = (r: { id: string; page: number } | null) => { if (r) pdfUndo.current?.clear(); setReadingPdfState(r); };
  const readingEl = readingPdf ? elements.find((e) => e.id === readingPdf.id) : undefined;
  const readingDoc = readingEl ? pdfDocOf(readingEl, (id) => elements.find((e) => e.id === id)) : undefined;
  /** A one-page PDF (or one sheet of a PDF added page by page) open in the editor. */
  const readingSheet = !readingDoc && isPdfSheet(readingEl) ? readingEl : undefined;
  /** Opens a PDF (an item, one of its laid-out pages, or a single sheet) in the editor; false when the element isn't one. */
  const openPdfReader = (el: BoardElement) => {
    const doc = pdfDocOf(el, (id) => elements.find((e) => e.id === id));
    if (doc) { setReadingPdf({ id: doc.id, page: el.id === doc.id ? 1 : ((el as ImageElement).plan?.page ?? 1) }); return true; }
    // A single sheet has nothing more to read: it opens for editors, to mark it up.
    if (!canEdit || !isPdfSheet(el)) return false;
    setReadingPdf({ id: el.id, page: el.plan!.page! });
    return true;
  };
  /** A PDF kept in a folder, read full screen (editors: the file is a download). */
  const [readingFile, setReadingFile] = useState<{ file: FolderFile; pdf: import("./pdfImport").OpenPdf } | null>(null);
  const filePreviews = useRef<Record<number, string>>({});
  const openFolderPdf = async (file: FolderFile) => {
    try {
      setFolderBusy(openFolder ? { id: openFolder, msg: tr("Opening {name}…", { name: file.name }) } : null);
      const pdf = await openStoredPdf(file.url, file.name.replace(/\.pdf$/i, ""));
      Object.values(filePreviews.current).forEach((u) => URL.revokeObjectURL(u));
      filePreviews.current = {};
      pdfUndo.current?.clear();
      setReadingFile({ file, pdf });
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Couldn't open the PDF"));
    } finally {
      setFolderBusy(null);
    }
  };
  /** Puts a PDF from a folder on the board, as one item that can be expanded. */
  const placeFolderPdf = async (file: FolderFile) => {
    try {
      setImporting(tr("Reading {name}…", { name: file.name }));
      const { downloadUrl } = await import("./downloads");
      const res = await fetch(downloadUrl(file.url, file.name, p.boardId, p.shareToken));
      if (!res.ok) throw new Error(tr("Couldn't read the PDF."));
      const f = new File([await res.blob()], file.name, { type: "application/pdf" });
      setReadingFile(null);
      setOpenFolder(null);
      await addFiles([f]);
    } catch (e) {
      setImporting(null);
      setError(e instanceof Error ? e.message : tr("Couldn't add the PDF"));
    }
  };

  const croppingEl = cropping ? (elements.find((e) => e.id === cropping && (e.type === "image" || e.type === "video")) as ImageElement | VideoElement | undefined) : undefined;
  const insideMapEl = insideMap ? (elements.find((e) => e.id === insideMap && e.type === "image") as ImageElement | undefined) : undefined;
  /** Redraws a site map for its new view (same place and size on the board), with its scale and caption. */
  const applySiteView = async (el: ImageElement, view: SiteView) => {
    const map = await renderSiteMap(view, el.width / el.height);
    const src = await uploadBlob(map.blob, "site-map.png");
    const captionId = el.siteMap?.captionId;
    const patches: { id: string; patch: Partial<BoardElement> }[] = [{ id: el.id, patch: {
      src, crop: undefined, scale: { metersPerPx: view.widthM / el.width, refWidth: el.width }, siteMap: { ...view, captionId },
    } as Partial<BoardElement> }];
    if (captionId && elements.some((e) => e.id === captionId)) patches.push({ id: captionId, patch: { text: mapCaption(view) } });
    api.updateMany(patches);
  };
  const liveModelEl = liveModel ? (elements.find((e) => e.id === liveModel.id && e.type === "model") as ModelElement | undefined) : undefined;
  /** Opens a model to turn it: in place when its item is large enough on screen to work in, otherwise on the whole screen. */
  const openModel = (el: ModelElement, expanded = false) => {
    const roomy = el.width * camera.scale >= 340 && el.height * camera.scale >= 260 && !el.rotation;
    setPlayingVideo(null);
    setViewing(null);
    setLiveModel({ id: el.id, expanded: expanded || !roomy || presenting });
  };
  /** Keeps a view of a model (camera, layers) and its picture as what the board shows for it. */
  const saveModelView = async (id: string, view: ModelView, poster: Blob) => {
    try {
      const url = await uploadBlob(poster, "model.webp");
      api.update(id, { view, poster: url } as Partial<BoardElement>);
    } catch (e) {
      setError(tr("Couldn't save the view: {reason}", { reason: e instanceof Error ? e.message : tr("it failed") }));
      throw e;
    }
  };
  /** Puts a picture taken inside a model's viewer on the board: right of the model, as tall as it, and selected. */
  const addModelShot = async (model: ModelElement | EmbedElement, picture: Blob, size: { width: number; height: number }) => {
    try {
      const embed = model.type === "embed";
      const name = (embed ? (model as EmbedElement).title : (model as ModelElement).name) || (embed ? "embed" : "model");
      const src = await uploadBlob(picture, `${name.replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]+/g, " ").trim() || "view"}-view.jpg`);
      const cur = (api.get(model.id) as ModelElement | EmbedElement | undefined) ?? model;
      // An embed's picture is as tall as the page under its title strip.
      const height = embed ? Math.max(40, cur.height - EMBED_HEADER) : cur.height, width = height * (size.width / Math.max(1, size.height));
      // Right of the model, in the first free spot: past the pictures already taken of it and anything else in that row.
      const others = elementsRef.current.filter((e) => e.id !== cur.id && e.type !== "frame" && e.type !== "connector");
      let x = cur.x + cur.width + 32;
      for (let moved = true, tries = 0; moved && tries < 200; tries++) {
        moved = false;
        for (const e of others) {
          if (e.x < x + width && e.x + e.width > x && e.y < cur.y + height && e.y + e.height > cur.y) { x = e.x + e.width + 32; moved = true; }
        }
      }
      const el = makeElement("image", x, embed ? cur.y + EMBED_HEADER : cur.y, { width, height, fill: "transparent", stroke: "transparent", meta: { shot: true, shotOf: cur.id } }) as ImageElement;
      el.src = src;
      api.add([el]);
      setSelection([el.id]);
      setToast(model.type === "embed" ? tr("Picture added next to the embed") : tr("Picture added next to the model"));
    } catch (e) {
      setError(tr("Couldn't add the picture: {reason}", { reason: e instanceof Error ? e.message : tr("it failed") }));
      throw e;
    }
  };
  // ── Google files ──
  const [googleDialog, setGoogleDialog] = useState(false);
  /** The Google Sheets item whose range is being added as a table. */
  const [sheetFor, setSheetFor] = useState<EmbedElement | null>(null);
  /** Puts Google files on the board in a row, each as a live item with its title; names Google didn't give are looked up. */
  const addGoogleFiles = useCallback((files: PickedFile[], at?: { x: number; y: number }) => {
    if (!files.length) return;
    const c = at ?? canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
    const els = files.map((f) => {
      const k = GOOGLE_KINDS[f.ref.kind];
      const el = makeElement("embed", 0, 0, { width: k.width, height: k.height }) as EmbedElement;
      el.google = f.ref;
      el.url = f.ref.kind === "map" && f.url ? f.url : googleOpenUrl(f.ref, f.url);
      el.title = f.title || undefined;
      el.site = k.label;
      return el;
    });
    const total = els.reduce((n, e) => n + e.width, 0) + 40 * (els.length - 1);
    let x = c.x - total / 2;
    for (const el of els) { el.x = x; el.y = c.y - el.height / 2; x += el.width + 40; }
    api.add(els);
    setSelection(els.map((e) => e.id));
    setTool("select");
    for (const [i, f] of files.entries()) {
      if (f.title) continue;
      const el = els[i];
      void (async () => {
        // Google tells Schema the name of a file this person picked before; any other file's name comes from its public page, if it has one.
        let title = p.user ? await driveFileName(f.ref) : null;
        if (!title) {
          const r = await fetch(`/api/unfurl?url=${encodeURIComponent(el.url)}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
          title = cleanGoogleTitle(r?.title) || null;
        }
        if (title && api.get(el.id)) api.update(el.id, { title } as Partial<BoardElement>);
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, setSelection, p.user]);
  /** A table of a spreadsheet's range, under the spreadsheet. */
  const addSheetTable = (from: EmbedElement, c: SheetCells) => {
    if (!c.cells.length || !c.cells[0].length) { setToast(tr("That range is empty")); return; }
    const rows = c.cells.length, cols = c.cells[0].length;
    const el = makeElement("table", from.x, from.y + from.height + 60, {
      width: Math.min(1600, cols * TABLE_CELL.width), ...rowsForLines(c.cells, TABLE_CELL.height), cells: c.cells, header: true,
      meta: { sheet: { file: from.google!.id, range: c.range, ...(from.google!.gid ? { gid: from.google!.gid } : {}), name: (from.title || c.title || "").slice(0, 120), at: new Date().toISOString() } },
    } as Partial<BoardElement>);
    api.add([el]);
    setSelection([el.id]);
    canvasRef.current && flyTo(canvasRef.current.cameraFor(unionRect([elBounds(from), elBounds(el)])!, 120));
    setToast(c.cut ? tr("Added the first 60 rows and 20 columns") : tr("Added the range as a table"));
  };
  /** Reads a table's Google Sheets range again and replaces its cells. */
  const refreshSheetTable = async (t: TableElement) => {
    const src = t.meta?.sheet;
    if (!src) return;
    try {
      const c = await readSheetRange(src.file, src.range, src.gid);
      if (!c.cells.length || !c.cells[0].length) { setToast(tr("That range is empty")); return; }
      const sameShape = c.cells.length === t.cells.length && c.cells[0].length === (t.cells[0]?.length ?? 0);
      api.update(t.id, {
        cells: c.cells, meta: { ...t.meta, sheet: { ...src, at: new Date().toISOString() } },
        // Its rows or columns changed: even ones again, at the usual cell size.
        ...(sameShape ? {} : { colWidths: undefined, rowHeights: undefined, colors: undefined, width: Math.min(1600, c.cells[0].length * TABLE_CELL.width), ...rowsForLines(c.cells, TABLE_CELL.height) }),
      } as Partial<BoardElement>);
      setToast(tr("Table refreshed from Google Sheets"));
    } catch (e) {
      const err = e as { notPicked?: boolean; needsConnect?: boolean; message?: string };
      setToast(err.needsConnect || err.notPicked ? tr("Only someone who added this spreadsheet from their Google Drive can refresh it") : tr(err.message || "Couldn't reach Google Sheets"));
    }
  };

  /** Puts a call card in the middle of the view: a call that stays on the board for anyone to join. */
  const addCallCard = useCallback(() => {
    const c = canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
    const { width, height } = CALL_CARD_SIZE;
    const el = makeElement("embed", c.x - width / 2, c.y - height / 2, { width, height, url: "", title: tr("Call room"), call: true } as Partial<BoardElement>) as EmbedElement;
    api.add([el]);
    setSelection([el.id]);
    setTool("select");
  }, [api, setSelection]);

  // ── Board links ──
  /** Puts a card on the board that opens another board (or a frame of it), at `at` or the middle of the view. */
  const addBoardLink = useCallback((ref: BoardRef, at?: { x: number; y: number }) => {
    const c = at ?? canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
    const { width, height } = BOARD_LINK_SIZE;
    const el = makeElement("embed", c.x - width / 2, c.y - height / 2, {
      width, height, url: "", stroke: "#0f8573", board: ref.frame ? { id: ref.id, frame: ref.frame } : { id: ref.id },
    } as Partial<BoardElement>) as EmbedElement;
    api.add([el]);
    setSelection([el.id]);
    setTool("select");
  }, [api, setSelection]);
  /** Opens the board a link card points at: in a tab (members), on the frame it lands on. A link to this board flies to the frame. */
  const openBoardLink = useCallback((ref: BoardRef) => {
    if (ref.id === p.boardId) {
      const f = ref.frame ? elementsRef.current.find((e) => e.id === ref.frame) : undefined;
      if (f && canvasRef.current) flyTo(canvasRef.current.cameraFor({ x: f.x, y: f.y - 34, width: f.width, height: f.height + 34 }, 48));
      return;
    }
    void linkedBoardInfo(ref).then((info) => {
      if (info.locked) { setToast(tr("You don't have access to this board.")); return; }
      if (tabsOn) openBoards.openNew(ref.id, ref.frame);
      else window.location.assign(boardLinkPath(ref));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.boardId, flyTo, tabsOn, openBoards.openNew]);
  const [boardLinkDialog, setBoardLinkDialog] = useState<{ el?: EmbedElement } | null>(null);

  const addEmbed = useCallback(async (rawUrl: string, at?: { x: number; y: number }) => {
    let url = rawUrl.trim();
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    try { new URL(url); } catch { setError(tr("That doesn't look like a link")); return; }
    // A link to a board of this site becomes a board link card.
    const board = boardRefFromUrl(url, window.location.origin);
    if (board) { addBoardLink(board, at); return; }
    // A Google Doc, Sheet, Slides deck, Form, Drawing, Drive file or map shows live.
    const google = googleFileFromUrl(url);
    if (google) { addGoogleFiles([{ ref: google, title: "", url }], at); return; }
    const c = at ?? canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
    // A Claude artifact, or a site's embed code: the page itself goes on the board, live in a frame. It starts for the
    // person who added it; everyone else is asked first.
    const page = liveUrlFor(rawUrl);
    if (page) {
      const w = 480, h = 360 + EMBED_HEADER;
      const live = makeElement("embed", c.x - w / 2, c.y - h / 2, { width: w, height: h, url: page.url, live: true, site: page.site, title: page.site === "Claude" ? tr("Claude artifact") : page.site } as Partial<BoardElement>) as EmbedElement;
      api.add([live]);
      setSelection([live.id]);
      embedRuns.allow(live);
      return;
    }
    const el = makeElement("embed", c.x - 180, c.y - 60) as EmbedElement;
    el.url = url;
    // An artifact page on claude.ai stays a card (Claude lets no other site frame it): a little taller, for the note on it.
    const claudePage = isClaudeArtifactLink(url);
    if (claudePage) { el.height = 150; el.y = c.y - 75; }
    api.add([el]);
    setSelection([el.id]);
    if (claudePage) setToast(tr("Claude doesn't let other sites show this artifact, so it was added as a link that opens in a new tab."));
    // An IMDb, Letterboxd, MUBI or TMDB movie becomes a movie card (poster, ratings, details) when movie search is set up;
    // otherwise, or when the movie can't be found, it stays an ordinary link card.
    if (movieRef(url)) {
      const full = await loadMovie(p.boardId, p.shareToken, { url }).catch(() => null);
      if (full) {
        const image = full.poster ? await copyPoster(p.boardId, p.shareToken, full.poster) : null;
        const f = movieCardFields(full, { url, site: getMovieSite(), style: getMovieStyle(), image });
        api.update(el.id, { ...f, x: c.x - f.width / 2, y: c.y - f.height / 2, meta: { movie: full.movie } } as Partial<BoardElement>);
        return;
      }
    }
    try {
      const r = await fetch(`/api/unfurl?url=${encodeURIComponent(url)}`);
      if (r.ok) {
        const m = await r.json();
        api.update(el.id, { title: m.title ?? undefined, description: m.description ?? undefined, site: m.site ?? undefined } as Partial<BoardElement>);
        // The preview picture is copied to the board's own files, so it keeps showing if the site moves it, viewers of a shared
        // board see it too, and the board can still be exported (a picture straight from another site would block that).
        if (typeof m.image === "string") {
          const share = p.shareToken ? `&share=${encodeURIComponent(p.shareToken)}` : "";
          const pic = await fetch(`/api/boards/${p.boardId}/fetch?url=${encodeURIComponent(m.image)}${share}`);
          const blob = pic.ok ? await pic.blob() : null;
          if (blob && /^image\/(png|jpeg|webp|gif)$/.test(blob.type) && blob.size <= 5 * 1024 * 1024) {
            const small = (await thumbFromBlob(blob).catch(() => null)) ?? blob;
            const src = await uploadBlob(small, `preview.${small.type.split("/")[1]}`);
            api.update(el.id, { image: src } as Partial<BoardElement>);
          }
        }
      }
    } catch { /* keep the card as it is: the placeholder icon stays */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, setSelection, p.boardId, p.shareToken, embedRuns, addGoogleFiles, addBoardLink]);

  // Widgets the chat's assistant just wrote for this person: each starts once it arrives on the board with that code,
  // as one they made in the dialog would. Everyone else is asked before it runs.
  const [aiWidgets, setAiWidgets] = useState<{ id: string; key: string }[]>([]);
  useEffect(() => {
    if (!aiWidgets.length) return;
    const here = aiWidgets.filter((w) => (api.get(w.id) as EmbedElement | undefined)?.html?.key === w.key);
    if (!here.length) return;
    for (const w of here) embedRuns.allow(api.get(w.id) as EmbedElement);
    setAiWidgets((cur) => cur.filter((w) => !here.includes(w)));
  }, [aiWidgets, elements, api, embedRuns]);

  /** Saves an embed's code (a new file each time) and puts it on the board, or into the embed being edited. */
  const saveHtmlEmbed = useCallback(async (draft: EmbedDraft, editing?: EmbedElement) => {
    const share = p.shareToken ? `?share=${encodeURIComponent(p.shareToken)}` : "";
    const res = await fetch(`/api/boards/${p.boardId}/embeds${share}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ html: draft.html }),
    });
    const data = (await res.json().catch(() => ({}))) as { key?: string; bytes?: number; error?: string };
    if (!res.ok || !data.key) throw new Error(data.error ? tr(data.error) : tr("Couldn't save the embed. Try again"));
    const html = { key: data.key, bytes: data.bytes ?? 0, ...(draft.prompt ? { prompt: draft.prompt.slice(0, 500) } : {}) };
    const cur = editing ? api.get(editing.id) : undefined;
    if (cur) {
      api.update(cur.id, { html, title: draft.title } as Partial<BoardElement>);
      embedRuns.allow({ ...(cur as EmbedElement), html });
      return;
    }
    const c = canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
    const w = 420, h = 320 + EMBED_HEADER;
    const el = makeElement("embed", c.x - w / 2, c.y - h / 2, { width: w, height: h, url: "", title: draft.title, html } as Partial<BoardElement>) as EmbedElement;
    api.add([el]);
    setSelection([el.id]);
    embedRuns.allow(el);
  }, [api, setSelection, p.boardId, p.shareToken, embedRuns]);

  /** Opens an embed's code: to change it (editors), or just to read what would run. */
  const openEmbedCode = useCallback(async (el: EmbedElement) => {
    if (!el.html) return;
    const file = await loadEmbedFile(embedOrigin, el.html.key);
    if (!file) { setError(tr("Couldn't load the embed's code. Try again")); return; }
    setEmbedDialog({ tab: "html", el, draft: { title: el.title ?? "", html: file.html, prompt: el.html.prompt }, by: file.stamp?.by.name ?? null });
  }, [embedOrigin]);

  // ── Images ──
  // How far each upload ghost (the faded picture or video waiting where it will land) has been dragged, in board units:
  // the items land where the ghost is when they are ready.
  const ghostMoves = useRef(new Map<string, { dx: number; dy: number }>());
  const ghostMove = (id: string) => ghostMoves.current.get(id) ?? { dx: 0, dy: 0 };
  /** Drags an upload ghost with the pointer; `onMove` gets the total shift so far. */
  const dragGhost = (e: React.PointerEvent<HTMLElement>, id: string, onMove: (dx: number, dy: number) => void) => {
    if (e.button !== 0 || !canEdit) return;
    e.stopPropagation();
    e.preventDefault();
    const target = e.currentTarget;
    try { target.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    const start = { x: e.clientX, y: e.clientY, ...ghostMove(id) };
    target.classList.add("upload-ghost-dragging");
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const s = cameraRef.current.scale || 1;
      const dx = start.dx + (ev.clientX - start.x) / s, dy = start.dy + (ev.clientY - start.y) / s;
      ghostMoves.current.set(id, { dx, dy });
      onMove(dx, dy);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      target.classList.remove("upload-ghost-dragging");
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  };
  const q = p.shareToken ? `?share=${encodeURIComponent(p.shareToken)}` : "";
  /** Makes a heavy video fit the limit on this device, uploads it and puts it on the board at `at`, while the person keeps working. */
  const shrinkInBackground = async (original: File, at: { x: number; y: number }, dims: { w: number; h: number }) => {
    const id = Math.random().toString(36).slice(2);
    const abort = new AbortController();
    const name = original.name || tr("Video");
    const patch = (j: { progress: number; retry: number }) => setShrinkJobs((js) => js.map((x) => (x.id === id ? { ...x, ...j } : x)));
    const gk = Math.min(1, 560 / Math.max(dims.w, dims.h, 1));
    const gw = dims.w * gk, gh = dims.h * gk;
    const preview = URL.createObjectURL(original);
    setShrinkJobs((js) => [...js, { id, name, progress: 0, retry: 0, abort, x: at.x - gw / 2, y: at.y - gh / 2, w: gw, h: gh, preview }]);
    try {
      const { shrinkVideo } = await import("./videoShrink");
      const small = await shrinkVideo(original, FILE_MAX_BYTES, (progress, retry) => patch({ progress, retry }), abort.signal);
      const f = new File([small], name.replace(/\.[^.]+$/, "") + small.name.slice(small.name.lastIndexOf(".")), { type: small.type });
      patch({ progress: 1, retry: -1 }); // uploading
      const url = await uploadBlob(f, f.name);
      if (abort.signal.aborted) return;
      const size = await videoSize(url);
      const k = Math.min(1, 560 / Math.max(size.w, size.h));
      const w = size.w * k, h = size.h * k;
      // Where the ghost is now: the person may have dragged it while the video was on its way.
      const { dx, dy } = ghostMove(id);
      const el = makeElement("video", at.x + dx - w / 2, at.y + dy - h / 2, { width: w, height: h, fill: "transparent", stroke: "transparent" }) as VideoElement;
      el.src = url;
      el.name = name;
      el.mimeType = f.type;
      api.add([el]);
      setVideoReady({ id: el.id, name });
      if (document.hidden && typeof Notification !== "undefined" && Notification.permission === "granted") {
        try { new Notification(tr("Video added to the board"), { body: tr("“{name}” is ready ({v1}).", { name, v1: formatBytes(f.size) }), tag: el.id }); } catch { /* not on this browser */ }
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setError(tr("Couldn't add {name}: {reason}", { name, reason: e instanceof Error ? e.message : tr("it failed") }));
    } finally {
      setShrinkJobs((js) => js.filter((x) => x.id !== id));
      ghostMoves.current.delete(id);
      URL.revokeObjectURL(preview);
    }
  };
  // While files are on their way up, a card waits where they will land: one picture shows itself at the size it will
  // have, anything else a small card that counts the files. It fades as the items land in its place.
  const [dropPods, setDropPods] = useState<DropPod[]>([]);
  const startPod = (files: File[], at: { x: number; y: number }) => {
    const id = newId();
    const patch = (v: Partial<DropPod>) => setDropPods((ps) => ps.map((x) => (x.id === id ? { ...x, ...v } : x)));
    const one = files.length === 1 && /^image\/(png|jpeg|webp|gif|avif)$/.test(files[0].type) ? files[0] : null;
    const preview = one ? URL.createObjectURL(one) : undefined;
    setDropPods((ps) => [...ps, { id, x: at.x, y: at.y, preview, total: files.length, done: 0, dx: 0, dy: 0 }]);
    if (preview) {
      const img = new window.Image();
      // The same size the picture gets on the board (see below).
      img.onload = () => { const k = Math.min(1, 480 / Math.max(img.width, img.height, 1)); patch({ w: img.width * k, h: img.height * k }); };
      img.src = preview;
    }
    return {
      step: (done: number) => patch({ done }),
      /** Where the items should land: the drop point, or wherever the person has dragged the card since. */
      at: () => { const { dx, dy } = ghostMove(id); return { x: at.x + dx, y: at.y + dy }; },
      end: () => {
        patch({ leaving: true });
        ghostMoves.current.delete(id);
        setTimeout(() => { setDropPods((ps) => ps.filter((x) => x.id !== id)); if (preview) URL.revokeObjectURL(preview); }, 200);
      },
    };
  };
  /** Adds dropped, pasted or picked files: images (GIFs play), PDFs (one image per page) and videos. */
  const addFiles = useCallback(async (given: File[], at?: { x: number; y: number }) => {
    let list = given;
    // Videos and PDFs over the limit can be saved at a lower quality to fit, if the person agrees.
    const heavy = list.filter((f) => f.size > FILE_MAX_BYTES && kindOf(f) === "video");
    const heavyPdfs = list.filter((f) => f.size > FILE_MAX_BYTES && kindOf(f) === "pdf");
    const shrink = new Map<File, { w: number; h: number }>();
    // PDFs made smaller here, with the file they came from: this session still draws their pages from the original.
    const pdfOriginals = new Map<File, File>();
    const shrinkFailed: string[] = [];
    let declined = 0;
    // Pictures over the limit: made smaller to fit (high or medium quality) or kept as they are in a new folder, as the person picks.
    const heavyPictures = list.filter(isHeavyPicture);
    const forced = new Map<File, Quality>();
    let keepInFolder: File[] = [];
    if (heavyPictures.length) {
      const choice = await new Promise<HeavyChoice | null>((resolve) => setPictureAsk({ files: heavyPictures, resolve }));
      setPictureAsk(null);
      const split = splitHeavyPictures(heavyPictures, choice, heavyLimits);
      if (choice === "high" || choice === "medium") for (const f of split.reduce) forced.set(f, choice);
      keepInFolder = split.keep;
      if (!choice) declined += heavyPictures.length;
    }
    if (heavy.length || heavyPdfs.length) {
      const count = heavy.length + heavyPdfs.length;
      setImporting(!heavyPdfs.length ? trn(count, "Checking the video…", "Checking the videos…") : !heavy.length ? trn(count, "Checking the PDF…", "Checking the PDFs…") : tr("Checking the files…"));
      const items: { file: File; plan: ShrinkPlan | PdfShrinkPlan }[] = [];
      try {
        if (heavy.length) try {
          const { planShrink } = await import("./videoShrink");
          for (const file of heavy) items.push({ file, plan: await planShrink(file, FILE_MAX_BYTES).catch(() => ({ ok: false as const, reason: tr("it couldn't be read") })) });
        } catch {
          for (const file of heavy) items.push({ file, plan: { ok: false, reason: tr("the video tools didn't load") } });
        }
        if (heavyPdfs.length) try {
          const { planPdfShrink } = await import("./pdfShrink");
          for (const file of heavyPdfs) items.push({ file, plan: await planPdfShrink(file, FILE_MAX_BYTES).catch(() => ({ ok: false as const, reason: tr("it couldn't be read") })) });
        } catch {
          for (const file of heavyPdfs) items.push({ file, plan: { ok: false, reason: tr("the PDF tools didn't load") } });
        }
      } finally {
        setImporting(null);
      }
      const yes = await new Promise<boolean>((resolve) => setShrinkAsk({ items, resolve }));
      setShrinkAsk(null);
      const pdfs: File[] = [];
      for (const it of items) if (it.plan.ok) {
        if (!yes) declined++;
        else if ("pages" in it.plan) pdfs.push(it.file);
        else shrink.set(it.file, { w: it.plan.outWidth, h: it.plan.outHeight });
      }
      // PDFs are redrawn right away (seconds, not the minutes a video takes) and then go on the board like any other.
      if (pdfs.length) {
        try {
          const { shrinkPdf } = await import("./pdfShrink");
          for (const [i, file] of pdfs.entries()) {
            const tag = pdfs.length > 1 ? ` ${i + 1}/${pdfs.length}` : "";
            try {
              const small = await shrinkPdf(file, FILE_MAX_BYTES, (n, total) => setImporting(tr("Making the PDF smaller{tag}: page {n} of {total}…", { tag, n: Math.max(1, n), total })));
              pdfOriginals.set(small, file);
              list = list.map((f) => (f === file ? small : f));
            } catch (e) {
              shrinkFailed.push(`${file.name}: ${e instanceof Error ? e.message : tr("it failed")}`);
            }
          }
        } finally {
          setImporting(null);
        }
      }
    }
    // Those run in the background: the person keeps working and is told when each one is on the board.
    const shrinkAt = at ?? canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
    [...shrink].forEach(([f, dims], i) => void shrinkInBackground(f, { x: shrinkAt.x + i * 40, y: shrinkAt.y + i * 40 }, dims));
    const files = list.filter((f) => f.size <= limitFor(f) || forced.has(f));
    // A model over the limit gets its own message: what the limit is, and how to make the file smaller.
    const bigModels = list.filter((f) => kindOf(f) === "model" && f.size > MODEL_MAX);
    const tooBig = bigModels.length ? tr("“{name}” is {size}. 3D models can be up to {limit} MB here: export only the layers the board needs, or save the model as .glb, which is much smaller.",
      { name: bigModels[0].name, size: formatBytes(bigModels[0].size), limit: Math.round(MODEL_MAX / 1024 / 1024) }) : null;
    const skipped = list.length - files.length - keepInFolder.length - declined - shrink.size - bigModels.length - shrinkFailed.length;
    if (!files.length && !keepInFolder.length) { if (shrinkFailed.length) setError(tr("Couldn't add {files}", { files: shrinkFailed.join("; ") })); else if (tooBig) setError(tooBig); else if (skipped > 0) setError(tr("Files must be under {v0} MB", { v0: FILE_MAX_BYTES / 1024 / 1024 })); return; }
    // 3D and CAD files no browser can read still go on the board as a file to download, with a word on what to export instead.
    const unreadable = files.map((f) => unreadableModel(f.name)).find(Boolean) ?? null;
    const origin = at ?? canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
    const created: BoardElement[] = [];
    const failed: string[] = [...shrinkFailed];
    // Upload quality: the person's choice, lowered on a board with many pictures unless they turned that off. The pictures
    // being added count too (a PDF counts its pages once they're known).
    const pictures = picturesRef.current + files.filter((f) => /^image\//.test(f.type || "") || kindOf(f) === "pdf").length;
    let autoUsed: Quality | null = null;
    const qualityFor = (extra = 0): Quality => {
      const chosen = getQuality();
      if (!prefsRef.current.autoImageQuality) return chosen;
      const q = lowerQuality(chosen, autoQualityFor(pictures + extra));
      if (q !== chosen) autoUsed = autoUsed ? lowerQuality(autoUsed, q) : q;
      return q;
    };
    // Each file's element, sized but not yet placed; laid out in rows once all are known.
    const items: BoardElement[][] = [];
    // Multi-page PDFs added as one item each: their next pages are rendered in the background once they're on the board.
    const pdfDocsAdded: string[] = [];
    const pod = startPod([...files, ...keepInFolder], origin);
    let added = 0;
    try {
      for (let [i, f] of files.entries()) {
        const tag = files.length > 1 ? ` ${i + 1}/${files.length}` : "";
        try {
          let kind = kindOf(f);
          const lighter = forced.get(f);
          // Pictures the board can't show directly (SVG, BMP, AVIF…) become PNGs when the browser can read them.
          if (kind === "file" && /^image\//.test(f.type || "")) {
            const png = await toPng(f);
            if (png) { f = png; kind = "image"; }
          }
          if (lighter && kind !== "image") throw new Error(tr("this browser can't read it, so it can't be made smaller"));
          if (kind === "file") {
            setImporting(tr("Uploading {name}{tag}…", { name: f.name || tr("file"), tag }));
            const name = f.name || tr("file");
            const url = await uploadBlob(f, name);
            const el = makeElement("embed", 0, 0, { width: 320, height: 96 }) as EmbedElement;
            el.url = `${url}?name=${encodeURIComponent(name)}`;
            el.title = name;
            el.site = `${fileLabel(name, f.type)} · ${formatBytes(f.size)}`;
            items.push([el]);
          } else if (kind === "pdf") {
            setImporting(tr("Reading PDF{tag}…", { tag }));
            const { openPdf } = await import("./pdfImport");
            const pdf = await openPdf(await (pdfOriginals.get(f) ?? f).arrayBuffer(), PDF_MAX_PAGES);
            const name = f.name.replace(/\.[^.]+$/, "");
            const side = pdfSideFor(qualityFor());
            // The original file too, so editors can download the PDF itself and not only its pages.
            const source = await uploadBlob(f, f.name).catch(() => undefined);
            const pageEl = (n: number, url: string, x: number) => {
              const s = pdf.sizes[n - 1];
              const k = Math.min(1, 900 / Math.max(s.w, s.h));
              const el = makeElement("image", x, 0, { width: s.w * k, height: s.h * k, fill: "transparent", stroke: "transparent" }) as ImageElement;
              el.src = url;
              el.plan = { name, page: n, paperWidthPt: s.w, ...(source && { source }) };
              return el;
            };
            if (pdf.sizes.length > 1 && source) {
              // One item, its first page, that expands into all of them; the other pages are rendered when they're needed.
              setImporting(tr("Rendering {name}{tag}…", { name, tag }));
              const cover = pageEl(1, await uploadBlob(await pdf.render(1, side), `${name}-p1.png`), 0);
              cover.plan = { ...cover.plan!, pages: pdf.sizes.map((s) => ({ w: s.w, h: s.h })), ...(pdf.numPages > PDF_MAX_PAGES && { totalPages: pdf.numPages }) };
              openPdfs.current.set(source, Promise.resolve(pdf));
              pdfDocsAdded.push(cover.id);
              items.push([cover]);
            } else {
              // One page (or the original couldn't be kept, so later pages couldn't be rendered): every page as a picture, as before.
              const els: BoardElement[] = [];
              let x = 0;
              const total = Math.min(pdf.sizes.length, 30);
              for (let n = 1; n <= total; n++) {
                setImporting(tr("Rendering page {n}/{total}{tag}…", { n, total, tag }));
                const el = pageEl(n, await uploadBlob(await pdf.render(n, side), `${name}-p${n}.png`), x);
                els.push(el);
                x += el.width + 40;
              }
              pdf.destroy();
              items.push(els);
            }
          } else if (kind === "model") {
            // Read here first: that checks the file can be drawn at all, and takes the picture the board shows of it.
            const format = modelFormatOf(f.name)!;
            setImporting(tr("Reading 3D model{tag}…", { tag }));
            const { readModelFile } = await import("./model3d/poster");
            const read = await readModelFile(f, format).catch((e) => { throw new Error(tr(e instanceof Error && e.message ? e.message : "This model can't be shown.")); });
            setImporting(tr("Uploading 3D model{tag}…", { tag }));
            const src = await uploadBlob(new File([f], f.name, { type: MODEL_FORMATS[format].mime }), f.name);
            const poster = await uploadBlob(read.poster, "model.webp").catch(() => undefined);
            const el = makeElement("model", 0, 0, { width: 480, height: 392, fill: "transparent", stroke: "transparent" }) as ModelElement;
            Object.assign(el, { src, name: f.name, format, size: f.size, view: read.view, ...(poster && { poster }), ...(read.layers.length && { layers: read.layers }) });
            items.push([el]);
          } else if (kind === "video") {
            setImporting(tr("Uploading video{tag}…", { tag }));
            const url = await uploadBlob(f, f.name);
            const size = await videoSize(url);
            const k = Math.min(1, 560 / Math.max(size.w, size.h));
            const el = makeElement("video", 0, 0, { width: size.w * k, height: size.h * k, fill: "transparent", stroke: "transparent" }) as VideoElement;
            el.src = url;
            el.name = f.name;
            el.mimeType = f.type || mediaTypeFromName(f.name);
            items.push([el]);
          } else {
            setImporting(tr("Uploading image{tag}…", { tag }));
            // A picture over the limit goes at the quality the person picked for it (or lighter, on a board with many pictures).
            const small = await reduceImage(f, lighter ? lowerQuality(lighter, qualityFor()) : qualityFor()).catch((e) => { if (lighter) throw new Error(tr("it is too large for this browser to make smaller")); throw e; });
            if (small.size > FILE_MAX_BYTES) throw new Error(tr("it couldn't be made small enough"));
            const url = await uploadBlob(small, f.name);
            const img = new window.Image();
            await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = url; });
            const k = Math.min(1, 480 / Math.max(img.width, img.height));
            const el = makeElement("image", 0, 0, { width: img.width * k, height: img.height * k, fill: "transparent", stroke: "transparent" }) as ImageElement;
            el.src = url;
            if (f.type === "image/gif") el.animated = true;
            items.push([el]);
          }
        } catch (e) {
          failed.push(`${f.name}: ${e instanceof Error ? e.message : "upload failed"}`);
        }
        pod.step(i + 1);
      }
      // The originals of pictures over the limit go into a new folder, next to whatever else was added.
      if (keepInFolder.length) {
        const kept: FolderFile[] = [];
        for (const [i, f] of keepInFolder.entries()) {
          const name = f.name || tr("image");
          setImporting(keepInFolder.length > 1 ? tr("Uploading {name} ({i} of {count})…", { name, i: i + 1, count: keepInFolder.length }) : tr("Uploading {name}…", { name }));
          try {
            const url = await uploadBlob(f, name, { keep: true });
            kept.push({ id: newId(), url, name, type: f.type || mediaTypeFromName(name), size: f.size, added: new Date().toISOString(), ...(p.user && { by: p.user.name }) });
          } catch (e) {
            failed.push(`${name}: ${e instanceof Error ? e.message : "upload failed"}`);
          }
          pod.step(files.length + i + 1);
        }
        if (kept.length) items.push([makeElement("folder", 0, 0, { title: kept.length === 1 ? kept[0].name.replace(/\.[^.]+$/, "") : tr("Original pictures"), files: kept } as Partial<BoardElement>)]);
      }
      // Rows about as wide as they are tall, centered on the drop point (or where the waiting card was dragged to).
      const land = pod.at();
      const gap = 32;
      const boxes = items.map((els) => unionRect(els.map(elBounds))!);
      const totalArea = boxes.reduce((a, b) => a + (b.width + gap) * (b.height + gap), 0);
      const rowMax = Math.max(Math.sqrt(totalArea) * 1.3, ...boxes.map((b) => b.width));
      const rows: { idx: number[]; w: number; h: number }[] = [];
      boxes.forEach((b, i) => {
        let row = rows[rows.length - 1];
        if (!row || row.w + b.width > rowMax) { row = { idx: [], w: 0, h: 0 }; rows.push(row); }
        row.idx.push(i); row.w += b.width + gap; row.h = Math.max(row.h, b.height);
      });
      const totalH = rows.reduce((a, r) => a + r.h + gap, -gap);
      let y = land.y - totalH / 2;
      const z = Date.now();
      for (const row of rows) {
        let x = land.x - (row.w - gap) / 2;
        for (const i of row.idx) {
          const b = boxes[i];
          for (const el of items[i]) created.push({ ...el, x: el.x - b.x + x, y: el.y - b.y + y, z: z + created.length });
          x += b.width + gap;
        }
        y += row.h + gap;
      }
      if (created.length) {
        added = created.length;
        api.add(created);
        setSelection(created.map((e) => e.id));
        const all = unionRect(created.map(elBounds));
        if (all && canvasRef.current && created.length > 1) {
          // Zoom out to show everything that was added, but never zoom in.
          const cam = canvasRef.current.cameraFor(all, 80);
          if (cam.scale < camera.scale) flyTo(cam);
        }
      }
      void (async () => {
        for (const id of pdfDocsAdded) {
          const doc = created.find((e) => e.id === id) as ImageElement | undefined;
          const n = Math.min(doc?.plan?.pages?.length ?? 0, PDF_EAGER_PAGES);
          if (doc && n > 1 && !(await pdfApi.current.renderPdfPages(doc, Array.from({ length: n - 1 }, (_, i) => i + 2), tr("{name}: preparing", { name: doc.plan!.name })))) break;
        }
      })();
      if (failed.length) setError(tr("Couldn't add {files}", { files: failed.join("; ") }));
      else if (tooBig) setError(tooBig);
      else if (unreadable) setToast(tr(unreadable));
      else if (keepInFolder.length && !skipped) setToast(trn(keepInFolder.length, "The original is in a folder on the board: open it to see or download the picture.", "The originals are in a folder on the board: open it to see or download the pictures."));
      else if (skipped) setToast(trn(skipped, "{n} file was skipped (files must be under {mb} MB)", "{n} files were skipped (files must be under {mb} MB)", { mb: FILE_MAX_BYTES / 1024 / 1024 }));
      else if (autoUsed) {
        const label = tr(QUALITIES.find((x) => x.id === autoUsed)!.label).replace(/^\w+ \((.*)\)$/, "$1");
        setToast(tr("This board has many pictures, so new ones were made lighter (up to {label}). You can turn this off in the board menu, Preferences.", { label }));
      }
    } finally {
      setImporting(null);
      pod.end();
    }
    return added;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, p.boardId, q, setSelection]);
  /** Why Google wouldn't hand over a Drive picture, in words. */
  const driveDownloadNote = (e: unknown) => ((e as DriveDownloadError).notPicked
    ? tr("Only someone who picked this picture from their Google Drive can turn it into an image")
    : tr("Couldn't get the picture from Google Drive. Try again in a moment"));
  /**
   * Files picked in Google Drive. Pictures marked `asImage` are copied onto the board as normal images (fetched in this
   * browser, then uploaded like a dropped file); everything else, and any picture Google wouldn't hand over, goes on live.
   */
  const addPickedFiles = async (files: PickedFile[]) => {
    const pictures = files.filter((f) => f.asImage);
    if (!pictures.length) { addGoogleFiles(files); return; }
    const live = files.filter((f) => !f.asImage);
    const got: File[] = [];
    setImporting(trn(pictures.length, "Getting the picture from Google Drive…", "Getting the pictures from Google Drive…"));
    try {
      const setup = await driveSetup();
      for (const f of pictures) {
        try { got.push(await downloadDriveFile(f, setup)); } catch { live.push(f); }
      }
    } finally {
      setImporting(null);
    }
    if (live.length) addGoogleFiles(live);
    if (got.length) await addFiles(got);
    if (got.length < pictures.length) setToast(trn(pictures.length - got.length, "{n} picture couldn't be copied from Google Drive, so it was added live", "{n} pictures couldn't be copied from Google Drive, so they were added live"));
  };
  /** Replaces a live Drive picture with a normal image of it, in the same place. */
  const drivePictureToImage = async (el: EmbedElement) => {
    let file: File;
    setImporting(tr("Getting the picture from Google Drive…"));
    try {
      file = await downloadDriveFile({ ref: el.google!, title: el.title ?? "" });
    } catch (e) {
      setError(driveDownloadNote(e));
      return;
    } finally {
      setImporting(null);
    }
    const n = await addFiles([file], { x: el.x + el.width / 2, y: el.y + el.height / 2 });
    // The live item goes only once the image is on the board (and only if nobody changed or removed it meanwhile).
    if (n && api.get(el.id)) api.remove([el.id]);
  };
  // ── Stickers, emojis and GIFs ──
  const [stickersOpen, setStickersOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [archOpen, setArchOpen] = useState(false);
  // Plug-ins share the right-hand panel spot with AI assist, comments, voting and history: opening one closes the others.
  // Color swatches is not a plug-in (it opens from a picture's bar) but takes the same spot.
  const [plugin, setPlugin] = useState<PluginId | "swatches" | null>(null);
  // Each person's pinned plug-ins: buttons of their own in the toolbar and the top of the Plug-ins menu, saved to their account.
  const [pins, setPins] = useState<PluginId[] | null>(p.pinnedPlugins ?? null);
  const pinPlugin = p.pinnedPlugins != null ? (id: PluginId, pin: boolean) => {
    const before = pins ?? [];
    setPins(togglePin(before, id, pin));
    setPluginPinned(id, pin).then((saved) => setPins(pinnedShown(saved))).catch(() => {
      setPins(before);
      setError(pin ? tr("Couldn't pin that plug-in. Try again.") : tr("Couldn't unpin that plug-in. Try again."));
    });
  } : undefined;
  const openPlugin = (id: PluginId | "swatches") => { if (id !== "swatches") countPluginOpen(id); setPlugin(id); setAiOpen(false); setHistoryOpen(false); setCommentsOpen(false); setChatOpen(false); setVoteOpen(false); };
  useEffect(() => { if (aiOpen || historyOpen || commentsOpen || voteOpen || chatOpen) setPlugin(null); }, [aiOpen, historyOpen, commentsOpen, voteOpen, chatOpen]);
  /** Downloads a picture named in pasted HTML (data: links are read in the browser); null when it isn't a picture. */
  const fetchImage = useCallback(async (src: string): Promise<File | null> => {
    try {
      const res = src.startsWith("data:") ? await fetch(src) : await fetch(`/api/boards/${p.boardId}/fetch${q ? `${q}&` : "?"}url=${encodeURIComponent(src)}`);
      if (!res.ok) return null;
      const blob = await res.blob();
      if (!blob.type.startsWith("image/")) return null;
      const name = decodeURIComponent(res.headers.get("x-file-name") ?? "") || "pasted";
      return new File([blob], withExtension(name, blob.type), { type: blob.type });
    } catch { return null; }
  }, [p.boardId, q]);

  const pluginCtx: PluginContext = {
    elements, selected, api, select: setSelection, toast: setToast, upload: uploadBlob, fetchImage, unit, boardTitle: title, boardId: p.boardId,
    exportImage: async (rect, pixelsPerUnit, type = "image/jpeg") => {
      // without the selection outline in the picture
      const keep = selected.map((e) => e.id);
      setSelection([]);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      try {
        const img = canvasRef.current?.exportImage({ rect, pixelsPerUnit, type });
        return img ? await (await fetch(img.url)).blob() : null;
      } finally { setSelection(keep); }
    },
    boardScale: session.boardScale ?? null, user: p.user ? { id: p.user.id, name: p.user.name } : null,
    center: () => canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 },
    focus: (els) => { const b = unionRect(els.map(elBounds)); if (b && canvasRef.current) flyTo(canvasRef.current.cameraFor(b, 120)); },
    reveal: (els) => {
      const b = unionRect(els.map(elBounds)), m = 64 / camera.scale; // room for the node controls on either side
      if (b) canvasRef.current?.reveal({ x: b.x - m, y: b.y, width: b.width + m * 2, height: b.height }, isPhone ? 0 : 344);
    },
    place: (els, o) => { if (els.length) { setPlacingState({ el: els[0], with: els.slice(1), ...o }); setSelection([]); setTool("select"); } },
  };
  // AI image nodes (part of the AI render plug-in): the one selected item gets the node controls, and a selected node its panel.
  const flowOn = canEdit && (!p.plugins || p.plugins.includes("render"));
  const flowItem = flowOn && tool === "select" && selected.length === 1 && !selected[0].locked ? selected[0] : null;
  const genNode = flowItem && isGen(flowItem) ? flowItem : null;
  // A node's panel opens on the right. Clicking a node leaves the board where it is, unless the panel would cover the node:
  // then the board slides sideways just far enough to clear it, without re-centring or zooming.
  const genNodeId = genNode?.id;
  useEffect(() => {
    const el = genNodeId ? elements.find((e) => e.id === genNodeId) : null, c = canvasRef.current;
    if (!el || !c || isPhone) return;
    const to = clearOfPanel(cameraRef.current, elBounds(el), c.size().width, 344);
    if (to) flyTo(to, 260);
  }, [genNodeId]); // eslint-disable-line react-hooks/exhaustive-deps
  const dark = useDarkMode();
  // An open 3D model is drawn over the board, not on it: a screenshot gets the view it shows right now, drawn where it sits.
  const withOpenModel = async (flat: Blob, area: { x: number; y: number; width: number; height: number }): Promise<Blob | null> => {
    const m = liveModelEl;
    if (!m || m.rotation || liveModel?.expanded) return null;
    // The view fills the item's whole box, so nothing of the picture underneath (its name strip, the 3D badge) shows around it.
    const w = { x: m.x, y: m.y, width: m.width, height: m.height };
    if (w.x >= area.x + area.width || w.x + w.width <= area.x || w.y >= area.y + area.height || w.y + w.height <= area.y) return null;
    const url = URL.createObjectURL(flat);
    let viewUrl = "";
    try {
      const base = await loadImage(url);
      const k = base.width / area.width; // picture pixels per board unit
      const view = await captureModelView(m.id, Math.max(2, Math.round(w.width * k)), Math.max(2, Math.round(w.height * k)), dark ? DARK_BOARD : "#ffffff");
      if (!view) return null;
      viewUrl = URL.createObjectURL(view);
      const c = document.createElement("canvas");
      c.width = base.width; c.height = base.height;
      const g = c.getContext("2d")!;
      g.drawImage(base, 0, 0);
      g.drawImage(await loadImage(viewUrl), (w.x - area.x) * k, (w.y - area.y) * k, w.width * k, w.height * k);
      return await new Promise<Blob | null>((done) => c.toBlob(done, "image/png"));
    } catch { return null; } finally { URL.revokeObjectURL(url); if (viewUrl) URL.revokeObjectURL(viewUrl); }
  };
  const genFlow = useGenFlow(pluginCtx, q, {
    active: !!genNode, scale: camera.scale, edit: (id) => canvasRef.current?.edit(id),
    paper: dark ? DARK_BOARD : session.background ?? "#f8fafc",
    pickArea: () => { setSelection([]); setTool("snip"); },
    donePicking: () => setTool("select"),
    capture: async (rect, pixelsPerUnit) => {
      const c = canvasRef.current;
      if (!c) return null;
      // Off-screen items aren't normally drawn: draw (and load) what is in the area first.
      await c.prepareExport([rect]);
      try {
        const img = c.exportImage({ rect, pixelsPerUnit, type: "image/png" });
        if (!img) return null;
        const flat = await (await fetch(img.url)).blob();
        return (await withOpenModel(flat, img.rect)) ?? flat;
      } finally { c.endExport(); }
    },
  });
  // Leaving the screenshot tool without adding a picture forgets the one being looked at, and which node it was for.
  useEffect(() => { if (tool !== "snip") genFlow.snipCancel(); }, [tool]); // eslint-disable-line react-hooks/exhaustive-deps
  const boardColorList = useBoardColors(elements);
  const [moreOpen, setMoreOpen] = useState(false);
  const isPhone = useIsPhone();
  // Tapping anywhere outside the header closes the phone "More" menu.
  useEffect(() => {
    if (!moreOpen) return;
    const close = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest("header, .card")) setMoreOpen(false); };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [moreOpen]);
  const gifInputRef = useRef<HTMLInputElement>(null);
  const searchGifs = useCallback(async (query: string, page: number): Promise<GifPage> => {
    const share = p.shareToken ? `&share=${encodeURIComponent(p.shareToken)}` : "";
    const res = await fetch(`/api/boards/${p.boardId}/gifs?q=${encodeURIComponent(query)}&page=${page}${share}`);
    if (!res.ok) throw new Error(((await res.json().catch(() => ({}))).error && tr((await res.json().catch(() => ({}))).error)) ?? tr("GIF search failed"));
    return res.json();
  }, [p.boardId, p.shareToken]);
  const boardGifs = useMemo(() => Array.from(new Set(elements.filter((e) => e.type === "image" && (e as ImageElement).animated).map((e) => (e as ImageElement).src))), [elements]);
  /** Element to add for a sticker, emoji or GIF, centered on (0, 0). */
  const stickerTemplate = useCallback(async (pk: StickerPick): Promise<BoardElement> => {
    if (pk.kind === "gif") {
      let src = pk.id;
      // A GIF from search is copied to the board's own files first, so it keeps playing if KLIPY drops it, viewers of a
      // shared board see it, and the board can still be exported.
      if (!assetIdOf(src)) {
        const from = src;
        // The server makes the copy itself. Meanwhile this browser fetches the GIF straight from KLIPY's CDN to play it, and the
        // picker's small preview (already downloaded) stands in until the first frame is decoded, so it never shows as an empty box.
        const bytes = fetch(from, { mode: "cors" }).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
        const still = pk.preview ? loadCorsPicture(pk.preview) : Promise.resolve(null);
        setImporting(tr("Adding GIF…"));
        try {
          const share = p.shareToken ? `?share=${encodeURIComponent(p.shareToken)}` : "";
          const res = await fetch(`/api/boards/${p.boardId}/gifs${share}`, {
            method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: from }),
          });
          if (!res.ok) throw new Error(((await res.json().catch(() => ({}))).error && tr((await res.json().catch(() => ({}))).error)) ?? tr("Couldn't add that GIF"));
          src = ((await res.json()) as { url: string }).url;
        } finally { setImporting(null); }
        primeGif(src, bytes);
        primeThumb(src, still);
        // Its first frame is stored as the GIF's still, so everyone else (and this board next time) sees it at once.
        const aid = assetIdOf(src);
        if (aid) {
          bytes.then((b) => (b ? thumbFromBlob(new Blob([b], { type: "image/gif" })) : null))
            .then((t) => (t ? storeThumb(aid, t) : null)).catch(() => { /* the board stores one once it plays */ });
        }
      }
      let iw = pk.width ?? 0, ih = pk.height ?? 0;
      if (!iw || !ih) {
        const img = new window.Image();
        await new Promise((r) => { img.onload = r; img.onerror = r; img.src = src; });
        iw = img.width; ih = img.height;
      }
      const k = Math.min(1, 320 / Math.max(iw || 320, ih || 320));
      const w = (iw || 320) * k, h = (ih || 320) * k;
      const el = makeElement("image", -w / 2, -h / 2, { width: w, height: h, fill: "transparent", stroke: "transparent" });
      return Object.assign(el, { src, animated: true });
    }
    const size = pk.kind === "emoji" ? 120 : 180;
    const h = pk.kind === "emoji" ? size : size * (228 / 224);
    const el = makeElement("sticker", -size / 2, -h / 2, { width: size, height: h, fill: "transparent", stroke: "transparent" });
    return Object.assign(el as StickerElement, pk.kind === "emoji" ? { emoji: pk.id } : { sticker: pk.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.boardId, p.shareToken]);
  /** Places a copy of a template element centered at a board point. */
  const placeTemplate = useCallback((t: BoardElement, at: { x: number; y: number }) => {
    // A calendar goes under what's already there, like a frame, so notes on it stay on top.
    const z = t.type === "calendar" ? Math.min(Date.now(), ...elementsRef.current.map((e) => e.z)) - 1 : Date.now();
    const el = { ...t, id: makeElement(t.type, 0, 0).id, x: at.x - t.width / 2, y: at.y - t.height / 2, z } as BoardElement;
    api.add([el]);
    setSelection([el.id]);
    return el;
  }, [api, setSelection]);
  const addSticker = useCallback(async (pk: StickerPick, at?: { x: number; y: number }) => {
    const c = at ?? canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
    try { placeTemplate(await stickerTemplate(pk), c); } catch (e) { setError(e instanceof Error ? e.message : tr("Couldn't add that")); }
  }, [placeTemplate, stickerTemplate]);
  // Something picked from a menu follows the pointer as a ghost until a click puts it down (Esc cancels). A plug-in can put
  // down a group (a swatch and its caption), keep its own size, and hear where it went.
  const [placingState, setPlacingState] = useState<{
    el: BoardElement; with?: BoardElement[]; keepSize?: boolean; onPlaced?: (els: BoardElement[]) => void;
  } | null>(null);
  const placing = placingState?.el ?? null;
  const setPlacing = useCallback((el: BoardElement | null) => setPlacingState(el ? { el } : null), []);
  const [coarsePointer, setCoarsePointer] = useState(false);
  useEffect(() => { setCoarsePointer(window.matchMedia?.("(pointer: coarse)").matches ?? false); }, []);
  // Safari on iPhone ignores user-scalable=no, so stop page pinch-zoom here (the canvas handles its own pinch first).
  useEffect(() => {
    const stop = (e: Event) => e.preventDefault();
    document.addEventListener("gesturestart", stop);
    return () => document.removeEventListener("gesturestart", stop);
  }, []);
  const onPlace = (at: { x: number; y: number }, sized: BoardElement, withEls: BoardElement[]) => {
    if (!placingState) return;
    const { onPlaced } = placingState;
    setPlacing(null);
    if (!withEls.length) {
      const el = placeTemplate(sized, at);
      if (el.type === "doc") setOpenDoc(el.id);
      if (el.type === "folder") setOpenFolder(el.id);
      onPlaced?.([el]);
      return;
    }
    // A group: each part where the ghost showed it, with new ids and a group of its own.
    const z = Date.now(), groupId = newId();
    const els = [sized, ...withEls].map((e, i) => ({
      ...e, id: newId(), x: at.x + e.x, y: at.y + e.y, z: z + i, ...(e.groupId ? { groupId } : {}),
    }) as BoardElement);
    api.add(els);
    setSelection(els.map((e) => e.id));
    onPlaced?.(els);
  };
  const addImageFile = useCallback((f: File, at?: { x: number; y: number }) => addFiles([f], at), [addFiles]);

  // ── Paste ──
  // Files first (screenshots, files copied in the file manager, pictures copied in a browser), then files
  // copied in Miro (its clipboard only names them, so they're fetched through Miro's API), then a link,
  // then text (the person is asked what it becomes) with the pictures in copied HTML.
  const [miroPaste, setMiroPaste] = useState<{ clip: MiroClip; at?: { x: number; y: number }; error?: string } | null>(null);
  const fetchMiroFiles = useCallback(async (clip: MiroClip, token: string | null, at?: { x: number; y: number }) => {
    const files: File[] = [];
    const failed: string[] = [];
    let denied: string | null = null;
    for (const [i, it] of clip.files.entries()) {
      setImporting(tr("Getting {name} from Miro{count}…", { name: it.name || tr("file"), count: clip.files.length > 1 ? ` ${i + 1}/${clip.files.length}` : "" }));
      try {
        const res = await fetch(`/api/boards/${p.boardId}/import/miro/file${q}`, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ board: clip.boardId, item: it.itemId, name: it.name, token: token ?? undefined }),
        });
        if (res.status === 401 || res.status === 403) {
          const j = await res.json().catch(() => ({}));
          // Not connected yet: the dialog explains, no need for an error line.
          denied = res.status === 401 && !token && j.needsConnect ? "" : (j.error && tr(j.error)) ?? tr("Miro didn't allow this. Connect Miro again");
          break;
        }
        if (!res.ok) throw new Error(((await res.json().catch(() => ({}))).error && tr((await res.json().catch(() => ({}))).error)) ?? tr("failed ({status})", { status: res.status }));
        if ((res.headers.get("content-type") ?? "").startsWith("application/json")) {
          const j = await res.json();
          if (j.link) addEmbed(j.link);
          continue;
        }
        const blob = await res.blob();
        files.push(new File([blob], withExtension(decodeURIComponent(res.headers.get("x-file-name") ?? it.name ?? "file"), blob.type), { type: blob.type }));
      } catch (e) {
        failed.push(`${it.name || it.kind}: ${e instanceof Error ? e.message : "failed"}`);
      }
    }
    setImporting(null);
    if (denied !== null) { if (token) setMiroToken(null); setMiroPaste({ clip, at, error: denied || undefined }); return; }
    if (files.length) await addFiles(files, at);
    if (failed.length) setError(tr("Couldn't paste from Miro: {reason}", { reason: failed.join("; ") }));
  }, [addFiles, addEmbed, p.boardId, q]);
  const pasteFromMiro = useCallback((clip: MiroClip, at?: { x: number; y: number }) => {
    // With a connected Miro account (or a remembered token) this just works; otherwise the server says so
    // and the dialog offers "Connect Miro".
    if (clip.boardId) fetchMiroFiles(clip, getMiroToken(), at);
    else setMiroPaste({ clip, at });
  }, [fetchMiroFiles]);

  /** Adds sticky notes in a grid at the view's center; returns a point to the right of them. */
  const addNotes = useCallback((notes: string[]) => {
    const c = canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
    const cols = Math.ceil(Math.sqrt(notes.length)), size = 200, gap = 24;
    const rows = Math.ceil(notes.length / cols);
    const z = Date.now();
    const els = notes.map((t, i) => makeElement("sticky", c.x - (cols * (size + gap)) / 2 + (i % cols) * (size + gap), c.y - (rows * (size + gap)) / 2 + Math.floor(i / cols) * (size + gap), {
      width: size, height: size, text: t, z: z + i, fontSize: t.length > 120 ? 13 : t.length > 60 ? 15 : 18,
    }));
    api.add(els);
    setSelection(els.map((x) => x.id));
    if (els.length > 1) setToast(tr("Pasted {length} sticky notes", { length: els.length }));
    return { x: c.x + (cols * (size + gap)) / 2 + 300, y: c.y };
  }, [api, setSelection]);

  /** Pasted text waiting for the person to say what it becomes, with the pictures copied along with it. */
  const [textPaste, setTextPaste] = useState<{ pasted: PastedText; imgs: string[] } | null>(null);
  /** Puts pasted text on the board as the picked kind, at the view's center; returns a point to the right of it. */
  const addPastedText = useCallback((pasted: PastedText, kind: PasteKind) => {
    const c = canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
    const { elements: els, docs } = pastedTextItems(pasted, kind, c);
    ydoc.transact(() => {
      api.add(els);
      for (const [id, body] of Object.entries(docs)) dataToDoc(body as DocNode[], ydoc.getXmlFragment(docFragment(id)));
    });
    setSelection(els.map((x) => x.id));
    if (els.length > 1) setToast(kind === "cards" ? tr("Pasted {length} task cards", { length: els.length }) : tr("Pasted {length} sticky notes", { length: els.length }));
    const box = itemsBox(els);
    return box ? { x: box.x + box.width + 300, y: c.y } : undefined;
  }, [api, setSelection, ydoc]);

  /** Downloads pictures named in pasted HTML and puts them on the board. */
  const pasteImageLinks = useCallback(async (srcs: string[], at?: { x: number; y: number }) => {
    const files: File[] = [];
    for (const [i, src] of srcs.entries()) {
      setImporting(srcs.length > 1 ? tr("Getting pictures {i}/{count}…", { i: i + 1, count: srcs.length }) : tr("Getting the picture…"));
      const f = await fetchImage(src);
      if (f) files.push(f);
    }
    setImporting(null);
    if (files.length) await addFiles(files, at);
    else setError(tr("Couldn't download the pasted picture. Try saving it and dropping the file on the board"));
  }, [addFiles, fetchImage]);

  useEffect(() => {
    if (!canEdit) return;
    const onPaste = (e: ClipboardEvent) => {
      const a = document.activeElement;
      if (a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || (a as HTMLElement | null)?.isContentEditable) return;
      const dt = e.clipboardData;
      if (e.defaultPrevented || !dt) return;
      let files = Array.from(dt.files ?? []);
      if (!files.length) files = Array.from(dt.items ?? []).filter((it) => it.kind === "file").map((it) => it.getAsFile()).filter((f): f is File => !!f);
      if (files.length) { e.preventDefault(); addFiles(files); return; }
      const html = dt.getData("text/html") ?? "";
      const text = dt.getData("text/plain") ?? "";
      const clip = decodeMiroClipboard(html);
      if (clip?.files.length) {
        e.preventDefault();
        // Notes and text copied along with the files still come over as sticky notes.
        let at: { x: number; y: number } | undefined;
        if (clip.widgetTypes.some((t) => ["sticker", "text", "shape", "card"].includes(t))) {
          const notes = pastedNotes(text, html);
          if (notes.length) at = addNotes(notes);
        }
        pasteFromMiro(clip, at);
        return;
      }
      if (looksLikeUrl(text) || liveUrlFor(text)) { e.preventDefault(); addEmbed(text); return; }
      // A whole page of HTML: it opens in the embed dialog, next to its preview, rather than landing as a wall of notes.
      if (looksLikeHtmlPage(text)) { e.preventDefault(); setEmbedDialog({ tab: "html", draft: { title: "", html: text } }); return; }
      // The code of a Claude artifact written as a React component (often a 3D scene): the dialog puts a page around it.
      if (looksLikeReactArtifact(text)) { e.preventDefault(); setEmbedDialog({ tab: "html", draft: { title: "", html: text } }); return; }
      const imgs = clip ? [] : htmlImageSources(html);
      const pasted = readPastedText(text, html);
      if (!imgs.length && !pasted) return;
      e.preventDefault();
      // Text: ask what it should become (a note, notes, text, a document, a table, task cards). Pictures copied with it follow.
      if (pasted) setTextPaste({ pasted, imgs });
      else pasteImageLinks(imgs);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [canEdit, addFiles, addEmbed, addNotes, pasteFromMiro, pasteImageLinks]);

  const duplicateSelected = () => {
    const src = selected.filter((s) => s.type !== "connector");
    const regroup = groupRemapper();
    const copies: BoardElement[] = src.map((s) => ({ ...s, id: makeElement(s.type, 0, 0).id, groupId: regroup(s.groupId), x: s.x + 24, y: s.y + 24, z: Date.now() + Math.random() }));
    // Documents keep their content outside the element, so copy it too.
    ydoc.transact(() => src.forEach((s, i) => {
      if (s.type !== "doc") return;
      copyXml(ydoc.getXmlFragment(docFragment(s.id)), ydoc.getXmlFragment(docFragment(copies[i].id)));
    }));
    api.add(copies);
    setSelection(copies.map((c) => c.id));
  };

  // ── AI assist: apply results to the board ──
  const selectionBox = () => (selected.length ? unionRect(selected.map(elBounds)) : null);
  const besideSelection = () => {
    const b = selectionBox();
    return b ? { x: b.x + b.width + 80, y: b.y } : canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
  };
  /** Shift a group of new elements right until it no longer covers anything already on the board. */
  const placeClear = (els: BoardElement[]) => {
    const box = unionRect(els.filter((e) => e.type !== "connector").map(elBounds));
    if (!box) return els;
    const others = elements.filter((e) => e.type !== "connector").map(elBounds);
    const gap = 60;
    let dx = 0;
    for (let i = 0; i < 100; i++) {
      const r = { ...box, x: box.x + dx };
      const hits = others.filter((o) => o.x < r.x + r.width + gap && o.x + o.width + gap > r.x && o.y < r.y + r.height + gap && o.y + o.height + gap > r.y);
      if (!hits.length) break;
      dx = Math.max(...hits.map((o) => o.x + o.width)) + gap * 2 - box.x;
    }
    if (!dx) return els;
    return els.map((e) => (e.type === "connector"
      ? { ...e, from: { ...(e as ConnectorElement).from, x: (e as ConnectorElement).from.x + dx }, to: { ...(e as ConnectorElement).to, x: (e as ConnectorElement).to.x + dx } }
      : { ...e, x: e.x + dx })) as BoardElement[];
  };
  /** Bring AI results into view, keeping clear of the AI panel on the right. */
  const revealEls = (els: BoardElement[]) => {
    const b = unionRect(els.filter((e) => e.type !== "connector").map(elBounds));
    if (b) requestAnimationFrame(() => canvasRef.current?.reveal(b, aiOpen ? 344 : 0));
  };
  const clusterByTheme = async () => {
    const items = textItems(selected);
    setImporting(tr("Clustering by theme…"));
    try {
      const res = await fetch(`/api/boards/${p.boardId}/ai${q}`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "cluster", items }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data.error && tr(data.error)) ?? tr("Couldn't cluster the selection"));
      aiCluster(data as AiResults["cluster"]);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Couldn't cluster the selection"));
    } finally { setImporting(null); }
  };
  const aiCluster = (r: AiResults["cluster"]) => {
    const b = selectionBox();
    const byId = new Map(elements.map((e) => [e.id, e]));
    const { updates, frames } = layoutClusters(r.clusters, byId, b ? { x: b.x, y: b.y } : { x: 0, y: 0 });
    api.add(frames);
    api.updateMany(updates);
    setSelection(updates.map((u) => u.id));
    revealEls(frames);
    setToast(tr("Grouped into {length} themes. Undo puts the notes back.", { length: frames.length }));
  };
  const aiSummary = (r: AiResults["summarize"]) => {
    const [el] = placeClear([summaryElement(r, besideSelection())]);
    api.add([el]);
    setSelection([el.id]);
    revealEls([...selected, el]);
    setToast(tr("Added a summary next to the selection."));
  };
  // ── A PDF on the board, read by the AI: a summary next to it, or slides made from it ──
  /** The PDF the selection stands for: a PDF item (or some of its laid-out pages), or one page of a PDF added page by page. */
  const aiPdf = (() => {
    if (!canEdit || !p.ai || !p.user || !selected.length) return undefined;
    const doc = pdfDocOf(selected[0], (id) => elements.find((e) => e.id === id));
    if (doc && selected.every((e) => e.id === doc.id || isPdfPageOf(e, doc.id))) {
      return doc.plan!.source ? { id: doc.id, name: doc.plan!.name || "PDF", source: doc.plan!.source, pages: doc.plan!.totalPages ?? doc.plan!.pages!.length } : undefined;
    }
    const plan = selected.length === 1 && selected[0].type === "image" ? (selected[0] as ImageElement).plan : undefined;
    if (!plan?.source || !plan.page) return undefined;
    const pages = elements.filter((e) => e.type === "image" && (e as ImageElement).plan?.source === plan.source).length;
    return { id: selected[0].id, name: plan.name || "PDF", source: plan.source, pages };
  })();
  /** Opens the PDF's own file and reads its text (or, when it has none, takes pictures of its first pages). */
  const loadPdfForAi = async (pdf: { name: string; source: string }, onProgress: (msg: string) => void, stopped: () => boolean) =>
    readPdfForAi(await openStoredPdf(pdf.source, pdf.name), pdf.name, onProgress, stopped);
  const [pdfAiBusy, setPdfAiBusy] = useState(false);
  /** Writes a summary of the selected PDF next to it. */
  const summarizePdf = async () => {
    const pdf = aiPdf;
    if (!pdf || pdfAiBusy) return;
    let stop = false;
    const work = (msg: string) => setPdfWork({ id: pdf.id, msg, cancel: () => { stop = true; setPdfAiBusy(false); } });
    setPdfAiBusy(true);
    work(tr("Reading the PDF…"));
    try {
      const input = await loadPdfForAi(pdf, work, () => stop);
      work(tr("Summarizing “{name}”…", { name: pdf.name }));
      const r = await askAboutPdf<PdfSummary>(p.boardId, q, "pdf-summary", input);
      if (stop) return;
      // Next to the PDF as it is now: it may have been moved, or laid out into its pages, while Claude was reading.
      const now = elementsRef.current.filter((e) => e.id === pdf.id || isPdfPageOf(e, pdf.id));
      const b = unionRect(now.map(elBounds));
      const at = b ? { x: b.x + b.width + 80, y: b.y } : canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
      const [el] = placeClear([pdfSummaryElement(r, at, pdfReadNote(input))]);
      api.add([el]);
      setSelection([el.id]);
      revealEls([...now, el]);
      setToast(tr("Added a summary next to the PDF. Undo takes it away."));
    } catch (e) {
      if (!(e instanceof PdfAiStopped) && !stop) setError(e instanceof Error ? e.message : tr("Something went wrong"));
    } finally {
      if (!stop) { setPdfWork(null); setPdfAiBusy(false); }
    }
  };
  const aiAnswer = (r: AiResults["ask"]) => {
    const [el] = placeClear([answerElement(r, besideSelection())]);
    api.add([el]);
    setSelection([el.id]);
    revealEls([...selected, el]);
    setToast(r.sources.length ? tr("Added the answer, using {v0}.", { v0: r.sources.join(", ") }) : tr("Added the answer next to the selection."));
  };
  const aiIdeas = (r: AiResults["ideas"]) => {
    const els = placeClear(ideaStickies(r.ideas, besideSelection()));
    api.add(els);
    setSelection(els.map((e) => e.id));
    revealEls([...selected, ...els]);
    setToast(tr("Added {length} idea notes.", { length: els.length }));
  };
  // ── Slides: the presentation's edit mode ──
  const [slidesOpen, setSlidesOpen] = useState(false);
  const [aiDeckOpen, setAiDeckOpen] = useState(false);
  // The Slides panel shares the right-hand spot with the other panels.
  const openSlides = () => { setSlidesOpen(true); setAiOpen(false); setHistoryOpen(false); setCommentsOpen(false); setChatOpen(false); setVoteOpen(false); setPlugin(null); };
  useEffect(() => { if (aiOpen || historyOpen || commentsOpen || voteOpen || chatOpen || plugin) setSlidesOpen(false); }, [aiOpen, historyOpen, commentsOpen, voteOpen, chatOpen, plugin]);
  /** Brings part of the board into the space the Slides panel leaves free: between the toolbar and the panel, under the top bar. */
  const showBesidePanel = (r: { x: number; y: number; width: number; height: number }, panel = slidesOpen) => {
    const c = canvasRef.current;
    if (!c) return;
    const size = c.size(), left = 76, free = size.width - 344 - left;
    if (!panel || free < 420) { flyTo(c.cameraFor({ x: r.x, y: r.y - 34, width: r.width, height: r.height + 34 }, 60)); return; }
    const scale = Math.min((free - 60) / r.width, (size.height - 240) / r.height);
    flyTo({ scale, x: left + (free - r.width * scale) / 2 - r.x * scale, y: (size.height + 40 - r.height * scale) / 2 - r.y * scale });
  };
  /** Goes to a slide and selects its frame. */
  const goToSlide = (f: BoardElement, select = true) => {
    if (select) setSelection([f.id]);
    showBesidePanel(f);
  };
  const patchSlides = (patches: { id: string; patch: Partial<BoardElement> }[]) => { if (patches.length) api.updateMany(patches); };
  /** Puts new slides on the board and into the presentation: after the slide at `after`, or at the end. */
  const addSlideElements = (els: BoardElement[], after?: number, keepFrames = false) => {
    const base = Date.now();
    const joined = joinDeck(deck, els.map((e) => (e.type === "frame" ? e : { ...e, z: base + e.z })), after, keepFrames);
    ydoc.transact(() => { api.add(joined.els); api.updateMany(joined.patches); });
    return joined.els;
  };
  const addSlide = (layout: SlideLayoutId, themeId: SlideThemeId, after?: number) => {
    const prev = deck.slides[after ?? deck.slides.length - 1];
    const at = nextSlideSpot(elements, prev, { width: SLIDE_W, height: SLIDE_H }, canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 });
    const els = addSlideElements(localizeElements(slideElements(SAMPLE[layout], slideTheme(themeId), at.x, at.y), tr), after, true);
    const frame = els.find((e) => e.type === "frame");
    if (frame) goToSlide(frame);
  };
  const duplicateSlide = (f: BoardElement, index: number) => {
    const src = itemsToCopy([f.id], elements);
    const at = nextSlideSpot(elements, f, f, { x: f.x, y: f.y });
    const copies = copyItems(src, at.x - f.x, at.y - f.y);
    // Documents keep their content outside the element, so copy it too.
    ydoc.transact(() => src.forEach((e, i) => {
      if (e.type === "doc") copyXml(ydoc.getXmlFragment(docFragment(e.id)), ydoc.getXmlFragment(docFragment(copies[i].id)));
    }));
    const joined = joinDeck(deck, copies, index, true);
    ydoc.transact(() => { api.add(joined.els); api.updateMany(joined.patches); });
    const frame = joined.els.find((e) => e.type === "frame");
    if (frame) goToSlide(frame);
  };
  const deleteSlide = (f: BoardElement) => {
    api.remove(slidePicture(f, elements).filter((e) => !e.locked || e.id === f.id).map((e) => e.id));
    setSelection([]);
    setToast(tr("Slide deleted. Undo brings it back."));
  };
  /** The AI's slides: laid out under everything on the board, added to the presentation, and shown in the Slides panel. */
  const aiDeck = (r: AiDeck, themeId: SlideThemeId, note = "") => {
    setAiDeckOpen(false);
    const box = unionRect(elements.filter((e) => e.type !== "connector").map(elBounds));
    const c = canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
    const at = box ? { x: Math.round(box.x), y: Math.round(box.y + box.height + 300) } : { x: Math.round(c.x - SLIDE_W / 2), y: Math.round(c.y - SLIDE_H / 2) };
    const els = addSlideElements(deckElements(deckSlides(r), slideTheme(themeId), at.x, at.y, 4));
    const made = els.filter((e) => e.type === "frame");
    openSlides();
    setSelection([]);
    const b = unionRect(made.map(elBounds));
    if (b) showBesidePanel(b, true);
    setToast(trn(made.length, "Added {n} slide. Edit it like anything else on the board; Undo takes it away.", "Added {n} slides. Edit them like anything else on the board; Undo takes them away.") + (note ? ` ${note}` : ""));
  };
  /** Adds a built-in template in the middle of the view (or to the right of what's there), as ordinary board items. */
  const insertTemplate = (t: TemplateInfo) => {
    const els = localizeElements(templateElements(t.id), tr);
    const b = unionRect(els.filter((e) => e.type !== "connector").map(elBounds));
    if (!b) return;
    const c = canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
    const dx = Math.round(c.x - (b.x + b.width / 2)), dy = Math.round(c.y - (b.y + b.height / 2));
    // Frames stay at the bottom of the stack; everything else goes on top of what's on the board, in the template's order.
    const base = Date.now();
    const moved = placeClear(els.map((e) => {
      if (e.type !== "connector") return { ...e, x: e.x + dx, y: e.y + dy, z: e.type === "frame" ? e.z : base + e.z };
      const k = e as ConnectorElement;
      return { ...k, z: base + k.z, from: { ...k.from, x: k.from.x + dx, y: k.from.y + dy }, to: { ...k.to, x: k.to.x + dx, y: k.to.y + dy } };
    }) as BoardElement[]);
    // A template's slides follow the slides the board already has.
    const joined = joinDeck(deck, moved);
    api.add(joined.els);
    if (joined.patches.length) api.updateMany(joined.patches);
    setSelection([]);
    setTemplatesOpen(false);
    revealEls(moved);
    setToast(tr("Added “{name}”. Undo takes it away again.", { name: t.name }));
  };
  const aiDiagram = (r: AiResults["diagram"], kind: "flowchart" | "mindmap") => {
    const els = kind === "flowchart" ? flowchartElements(r.nodes, r.edges, { x: 0, y: 0 }) : mindmapElements(r.nodes, { x: 0, y: 0 });
    const shapes = els.filter((e) => e.type !== "connector");
    const b = unionRect(shapes.map(elBounds));
    if (!b) { setToast(tr("The AI didn't return a diagram. Try describing it differently.")); return; }
    const c = canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 };
    const dx = c.x - (b.x + b.width / 2), dy = c.y - (b.y + b.height / 2);
    const moved = placeClear(els.map((e) => (e.type === "connector"
      ? { ...e, from: { ...(e as ConnectorElement).from, x: (e as ConnectorElement).from.x + dx, y: (e as ConnectorElement).from.y + dy },
          to: { ...(e as ConnectorElement).to, x: (e as ConnectorElement).to.x + dx, y: (e as ConnectorElement).to.y + dy } }
      : { ...e, x: e.x + dx, y: e.y + dy })) as BoardElement[]);
    api.add(moved);
    setSelection(moved.filter((e) => e.type !== "connector").map((e) => e.id));
    revealEls(moved);
    const boxes = shapes.filter((e) => e.type !== "text").length;
    setToast(kind === "flowchart" ? tr("Added a flowchart with {boxes} boxes.", { boxes }) : tr("Added a mind map with {boxes} boxes.", { boxes }));
  };

  const exportBoard = async (kind: ExportKind) => {
    const c = canvasRef.current;
    if (!c || exporting) return;
    const sel = selected.length ? unionRect(selected.map(elBounds)) : null;
    const selRect = sel ? { x: sel.x - 24, y: sel.y - 24, width: sel.width + 48, height: sel.height + 48 } : undefined;
    const name = (title || "board").replace(/[\\/:*?"<>|]+/g, "-");
    setExporting(true);
    setToast(kind.startsWith("pdf") ? tr("Preparing the PDF…") : tr("Preparing the image…"));
    try {
      await new Promise((r) => setTimeout(r, 30)); // let the toast paint before the heavy render
      const rects = kind === "pdf-frames" ? frames.map((f) => ({ x: f.x, y: f.y, width: f.width, height: f.height })) : [selRect];
      // Off-screen items aren't normally drawn: draw (and load) everything being exported first.
      await c.prepareExport(rects);
      if (kind === "png" || kind === "png-hi") {
        const img = c.exportImage({ rect: selRect, pixelsPerUnit: kind === "png-hi" ? 4 : 2 });
        if (!img) { setToast(tr("The board is empty.")); return; }
        const a = document.createElement("a");
        a.href = img.url;
        a.download = `${name}.png`;
        a.click();
        setToast(null);
        return;
      }
      // PDF pages are sized in points at 1 board unit = 1 pt, so a plan imported from a PDF keeps its paper size and scale.
      const { jsPDF } = await import("jspdf");
      let pdf: InstanceType<typeof jsPDF> | null = null;
      for (const rect of rects) {
        const img = c.exportImage({ rect, pixelsPerUnit: 3 });
        if (!img) continue;
        const f = Math.min(1, 14400 / Math.max(img.rect.width, img.rect.height));
        const w = img.rect.width * f, h = img.rect.height * f;
        const orientation = w > h ? "landscape" : "portrait";
        if (!pdf) pdf = new jsPDF({ unit: "pt", format: [w, h], orientation, compress: true });
        else pdf.addPage([w, h], orientation);
        pdf.addImage(img.url, "PNG", 0, 0, w, h, undefined, "FAST");
      }
      if (!pdf) { setToast(tr("The board is empty.")); return; }
      pdf.save(`${name}.pdf`);
      setToast(null);
    } catch (e) {
      setToast(e instanceof Error ? tr("Export failed: {message}", { message: e.message }) : tr("Export failed"));
    } finally {
      c.endExport();
      setExporting(false);
    }
  };

  if (status === "signed-out") {
    const next = typeof window === "undefined" ? "" : `?next=${encodeURIComponent(location.pathname + location.search)}`;
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="card max-w-sm p-6 text-center">
          <p>{tr("You've been signed out. Sign in again to open this board.")}</p>
          <a href={`/login${next}`} className="btn-primary mt-4">{tr("Sign in")}</a>
        </div>
      </div>
    );
  }

  if (status === "denied") {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="card max-w-sm p-6 text-center">
          <p>{tr("You don't have access to this board.")}</p>
          <Link href="/w" className="btn-primary mt-4">{tr("Go to my boards")}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className={`board-root fixed inset-0 select-none ${prefs.reduceMotion ? "reduce-motion" : ""}`}
      onDragOver={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        // Something that can land here (files, or a sticker or GIF from the panel) lights up the board and the spot under the pointer.
        const types = e.dataTransfer.types;
        const kind = types.includes("Files") ? "files" : types.includes(STICKER_DRAG_TYPE) ? "item" : null;
        if (!kind) { if (dropHover) setDropHover(null); return; }
        const rect = e.currentTarget.getBoundingClientRect();
        const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
        dropPt.current = { x: sx, y: sy };
        if (dropPadRef.current) dropPadRef.current.style.transform = `translate(${sx}px, ${sy}px)`;
        const cam = cameraRef.current;
        const folder = kind === "files" ? folderAt({ x: (sx - cam.x) / cam.scale, y: (sy - cam.y) / cam.scale }) : null;
        const folderId = folder && !folder.locked ? folder.id : null;
        if (!dropHover || dropHover.kind !== kind || dropHover.folderId !== folderId) setDropHover({ kind, folderId });
      }}
      onDragLeave={(e) => { if (dropHover && !e.currentTarget.contains(e.relatedTarget as Node | null)) setDropHover(null); }}
      onDrop={(e) => {
        setDropHover(null);
        if (!canEdit) return;
        e.preventDefault();
        const files = Array.from(e.dataTransfer.files);
        const sticker = e.dataTransfer.getData(STICKER_DRAG_TYPE);
        if (sticker) {
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
          try { addSticker(JSON.parse(sticker), { x: (sx - camera.x) / camera.scale, y: (sy - camera.y) / camera.scale }); } catch { /* not ours */ }
        } else if (files.length) {
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
          const at = { x: (sx - camera.x) / camera.scale, y: (sy - camera.y) / camera.scale };
          // Dropped on a folder: the files go in it.
          const folder = folderAt(at);
          if (folder && !folder.locked) addToFolder(folder.id, files);
          else addFiles(files, at);
        } else {
          const url = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
          if (looksLikeUrl(url)) addEmbed(url);
        }
      }}>
      <Canvas
        ref={canvasRef}
        tableCell={tableCell}
        onTableCell={setTableCell}
        elements={elements}
        api={plainApi}
        peers={peers}
        callRooms={callRooms}
        canEdit={canEdit && !presenting}
        onManualCamera={() => { if (anim.current) { cancelAnimationFrame(anim.current); anim.current = null; } stopFollowing(); }}
        onVote={castVote}
        badges={badges}
        hiddenIds={hiddenIds}
        presenting={presenting}
        tool={tool}
        setTool={setTool}
        selection={selection}
        setSelection={setSelection}
        camera={camera}
        setCamera={setCamera}
        penColor={penColor}
        penWidth={tipWidths[activeTip]}
        penTip={penTip}
        penSmoothing={prefs.penSmoothing}
        penPressure={prefs.penPressure}
        eraserMode={prefs.eraserMode}
        onDrawStart={closePenMenu}
        connectorStyle={connectorStyle}
        wheelMode={wheelMode}
        panGlide={prefs.panGlide && !prefs.reduceMotion}
        smoothZoom={!prefs.reduceMotion}
        landMotion={!prefs.reduceMotion}
        onLiveCamera={showZoom}
        onOpenVideo={(el) => setPlayingVideo(el)}
        onOpenModel={(el) => openModel(el)}
        onOpenDoc={(id) => { setOpenDoc(id); setOpenFolderState(null); setOpenCalendar(null); }}
        onOpenFolder={(id) => setOpenFolder(id)}
        googleEvents={gcal.events}
        onOpenCalendar={(id) => { setOpenCalendar(id); setOpenFolderState(null); setOpenDoc(null); }}
        placing={placing}
        placingWith={placingState?.with}
        placingKeepsSize={placingState?.keepSize}
        showAuthors={showAuthors}
        grid={prefs.grid}
        background={session.background}
        showCursors={prefs.showCursors}
        cursorStyle={prefs.cursorStyle}
        showConnectors={prefs.showConnectors}
        showDimensions={prefs.showDimensions}
        perf={perf}
        onPlace={onPlace}
        onCancelPlace={() => setPlacing(null)}
        onCopyDoc={(from, to) => ydoc.transact(() => copyXml(ydoc.getXmlFragment(docFragment(from)), ydoc.getXmlFragment(docFragment(to))))}
        boardId={p.boardId}
        readDoc={(id) => docToData(ydoc.getXmlFragment(docFragment(id)))}
        writeDoc={(id, body) => ydoc.transact(() => dataToDoc(body, ydoc.getXmlFragment(docFragment(id))))}
        boardScale={session.boardScale}
        unit={unit}
        placingSymbol={placingSymbol}
        placingShape={placingShape}
        shapeStyle={shapeStyle}
        tableSize={tableSize}
        onOpenSiteMap={(el) => setInsideMap(el.id)}
        onOpenPdf={openPdfReader}
        pdfMarksOf={pdfMarksOf}
        onOpenEmbed={(el) => {
          if (el.call) callRooms.get(el.id)?.join(false);
          else if (el.board) openBoardLink(el.board);
          else if (el.google) window.open(googleOpenUrl(el.google, el.url), "_blank", "noopener,noreferrer");
          // An HTML embed or a live page: double-click starts it (that is the person's go-ahead) and hands it the pointer.
          else if (runsOnBoard(el)) embedRuns.run(el);
          else if (embedUrlFor(el.url)) setViewing(el);
          // Uploaded files only open as downloads, which are for editors.
          else if (el.url.startsWith("/api/assets/")) {
            if (canEdit) downloadSelection([el]); else setToast(tr("Only editors can download files from this board."));
          } else window.open(el.url, "_blank", "noopener,noreferrer");
        }}
        onCalibrate={(l) => setScaleDialog({ lengthPx: Math.hypot(l.x2 - l.x1, l.y2 - l.y1), plan: planAt({ x: (l.x1 + l.x2) / 2, y: (l.y1 + l.y2) / 2 }) })}
        onComment={(pt) => { setCommentDraft(pt); setCommentsOpen(true); setActiveComment(null); }}
        onSnip={(rect) => { void genFlow.snip(rect); }}
        snipShown={genFlow.shot?.rect}
        overlay={<>
          <HtmlEmbeds embeds={runEmbeds} runs={embedRuns} origin={embedOrigin} dark={dark} meId={p.user?.id ?? null}
            selection={{ ids: selection, all: elements }} interactive={tool === "select"} onCode={openEmbedCode}
            onShot={canEdit && !preview ? (el, picture, size) => addModelShot(el, picture, size) : undefined} />
          {dropFolder && (
            // The folder the files would go into.
            <div className="drop-folder pointer-events-none absolute z-[4]"
              style={{ ...worldToScreenStyle(dropFolder.x, dropFolder.y), width: `calc(${dropFolder.width}px * var(--cam-s))`, height: `calc(${dropFolder.height}px * var(--cam-s))` }} />
          )}
          {dropPods.map((d) => (
            // Editors can drag it while the files are on their way: they land where it is let go.
            <div key={d.id} className={`drop-pod absolute z-[4] ${canEdit && !d.leaving ? "upload-ghost-draggable" : "pointer-events-none"} ${d.leaving ? "drop-pod-leaving" : ""}`}
              title={canEdit ? tr("Drag to move where it lands") : undefined}
              onPointerDown={(e) => dragGhost(e, d.id, (dx, dy) => setDropPods((ps) => ps.map((x) => (x.id === d.id ? { ...x, dx, dy } : x))))}
              style={{ ...worldToScreenStyle(d.x + d.dx, d.y + d.dy), width: d.w ? `calc(${d.w}px * var(--cam-s))` : 168, height: d.h ? `calc(${d.h}px * var(--cam-s))` : 112 }}>
              {d.preview && <img src={d.preview} alt="" className="drop-pod-preview" draggable={false} />}
              <span className="drop-pod-sheen" />
              {!d.preview && (
                <span className="drop-pod-count">
                  <Upload size={16} />{d.total > 1 ? `${Math.min(d.done + 1, d.total)} / ${d.total}` : tr("Uploading…")}
                </span>
              )}
              <span className="drop-pod-bar">
                <span className="drop-pod-bar-done" style={{ transform: `scaleX(${d.done / d.total})` }} />
                {/* The file on its way: its part of the bar fills slowly, and starts again with the next file. */}
                {d.done < d.total && <span key={d.done} className="drop-pod-bar-now" style={{ left: `${(d.done / d.total) * 100}%`, width: `${100 / d.total}%` }} />}
              </span>
            </div>
          ))}
          {!presenting && <NodeFlowOverlay el={flowItem} flow={genFlow} />}
          <GoogleEmbeds elements={elements} camera={camera} hiddenIds={hiddenIds} selection={selection} />
          {shrinkJobs.map((j) => (
            // A ghost of each video still on its way, where it will land, with its progress.
            <div key={j.id} className={`absolute z-[4] overflow-hidden rounded-md border-2 border-dashed border-brand-500/70 bg-slate-800/40 ${canEdit ? "upload-ghost-draggable" : "pointer-events-none"}`}
              title={canEdit ? tr("Drag to move where it lands") : undefined}
              onPointerDown={(e) => dragGhost(e, j.id, (dx, dy) => setShrinkJobs((js) => js.map((x) => (x.id === j.id ? { ...x, dx, dy } : x))))}
              style={{ ...worldToScreenStyle(j.x + (j.dx ?? 0), j.y + (j.dy ?? 0)), width: `calc(${j.w}px * var(--cam-s))`, height: `calc(${j.h}px * var(--cam-s))` }}>
              <video src={`${j.preview}#t=0.1`} muted playsInline preload="metadata" className="h-full w-full object-cover opacity-45" />
              <div className="absolute inset-0 flex items-center justify-center p-1">
                <span className="max-w-full truncate rounded-full bg-slate-900/80 px-2.5 py-1 text-xs text-white">
                  {j.retry < 0 ? tr("Uploading…") : tr("Lowering quality {v0}%", { v0: Math.round(j.progress * 100) })}
                </span>
              </div>
              <div className="absolute inset-x-0 bottom-0 h-1 bg-white/30">
                <div className="h-full bg-brand-500 transition-[width]" style={{ width: `${Math.round((j.retry < 0 ? 1 : j.progress) * 100)}%` }} />
              </div>
            </div>
          ))}
          {liveModelEl && (
            <ViewerFrame title={liveModelEl.name || tr("3D model")} subtitle={modelCaption(liveModelEl.format, liveModelEl.size)} dark={dark}
              place={liveModelEl} stay={tool === "snip"} expanded={liveModel!.expanded} onExpanded={(expanded) => setLiveModel({ id: liveModelEl.id, expanded })}
              onClose={() => setLiveModel(null)}>
              <ModelViewer key={liveModelEl.src} id={liveModelEl.id} src={liveModelEl.src} format={liveModelEl.format} view={readModelView(liveModelEl.view)}
                aspect={liveModelEl.width / Math.max(1, liveModelEl.height - 30)} dark={dark}
                onSaveView={canEdit && !preview ? (view, poster) => saveModelView(liveModelEl.id, view, poster) : undefined}
                onShot={canEdit && !preview ? (picture, size) => addModelShot(liveModelEl, picture, size) : undefined} />
            </ViewerFrame>
          )}
          {viewing && (
            // Keystone's live models and embedded players open in the same frame as 3D model files.
            <ViewerFrame title={viewing.title || viewing.url} dark={dark} expanded onClose={() => setViewing(null)}
              actions={<a className="btn-ghost h-8 shrink-0 px-2 text-sm" href={viewing.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} />{" "}{tr("Open")}</a>}>
              <iframe src={embedUrlFor(viewing.url) ?? undefined} className="absolute inset-0 h-full w-full bg-black" allow="autoplay; fullscreen; picture-in-picture"
                allowFullScreen sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" title={viewing.title || tr("Embedded content")} />
            </ViewerFrame>
          )}
          {!presenting && prefs.showComments && <CommentPins comments={comments.comments} activeId={activeComment} draft={commentDraft} showResolved={showResolved}
            onOpen={(id) => { setActiveComment(id); setCommentsOpen(true); }} />}
          {!prefs.reduceMotion && floating.map((r) => (
            <div key={r.key} className="reaction-float pointer-events-none absolute z-[6] text-4xl"
              style={worldToScreenStyle(r.x, r.y, -20, -20)}>{r.emoji}</div>
          ))}
        </>}
      />
      {/* The loading screen, over the canvas and under every bar and panel (they come after it or sit higher). */}
      <LoadingArea />

      {dropHover && (
        <div className="drop-glow pointer-events-none absolute inset-0 z-[45]" aria-hidden>
          <div className="drop-glow-frame" />
          {!dropHover.folderId && (
            <div ref={(n) => { dropPadRef.current = n; if (n) n.style.transform = `translate(${dropPt.current.x}px, ${dropPt.current.y}px)`; }} className="drop-pad">
              <span className="drop-pad-ring" />
              {dropHover.kind === "files" && <span className="drop-pad-label">{tr("Drop to add to the board")}</span>}
            </div>
          )}
          {dropFolder && (
            <div ref={(n) => { dropPadRef.current = n; if (n) n.style.transform = `translate(${dropPt.current.x}px, ${dropPt.current.y}px)`; }} className="drop-pad">
              <span className="drop-pad-label">{tr("Drop into “{folder}”", { folder: dropFolder.title || tr("Folder") })}</span>
            </div>
          )}
        </div>
      )}

      {followed && (
        <div className="pointer-events-none absolute inset-0 z-[35] border-4" style={{ borderColor: followed.color }}>
          <div className="pointer-events-auto absolute left-1/2 top-0 flex -translate-x-1/2 items-center gap-2 rounded-b-lg px-3 py-1 text-sm font-medium text-white"
            style={{ background: followed.color }}>
            {tr("Following {name}", { name: followed.name })}
            <button className="rounded bg-white/20 px-2 py-0.5 text-xs hover:bg-white/30" onClick={stopFollowing}>{tr("Stop")}</button>
          </div>
        </div>
      )}

      {presenting && current && notesOn && (
        <div data-speaker-notes className="absolute bottom-20 left-1/2 z-30 max-h-[35vh] w-[min(44rem,calc(100vw-24px))] -translate-x-1/2 overflow-y-auto whitespace-pre-wrap rounded-xl bg-slate-900/90 px-4 py-3 text-base leading-relaxed text-white shadow-xl">
          <div className="mb-1 text-xs font-medium uppercase tracking-wide text-white/50">{tr("Speaker notes · only on your screen")}</div>
          {current.slide?.notes || <span className="text-white/60">{tr("No notes for this slide.")}</span>}
        </div>
      )}
      {presenting && current && (
        <div className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-xl bg-slate-900/90 px-3 py-2 text-sm text-white shadow-xl">
          <button className="rounded p-1 hover:bg-white/10 disabled:opacity-30" disabled={slide === 0} onClick={() => setSlide((s) => Math.max(0, (s ?? 0) - 1))} title={tr("Previous (←)")}>
            <ChevronLeft size={18} />
          </button>
          <span className="min-w-[10ch] max-w-[50vw] truncate text-center tabular-nums">{Math.min(slide ?? 0, slides.length - 1) + 1} / {slides.length} · {current.text || tr("Frame")}</span>
          <button className="rounded p-1 hover:bg-white/10 disabled:opacity-30" disabled={(slide ?? 0) >= slides.length - 1} onClick={() => setSlide((s) => Math.min(slides.length - 1, (s ?? 0) + 1))} title={tr("Next (→)")}>
            <ChevronRight size={18} />
          </button>
          {slides.some((f) => f.slide?.notes) && (
            <button className={`rounded p-1 hover:bg-white/10 ${notesOn ? "bg-white/20" : ""}`} aria-pressed={notesOn} onClick={() => setNotesOn((o) => !o)} title={tr("Speaker notes (N)")}>
              <StickyNote size={16} />
            </button>
          )}
          <button className="ml-2 flex items-center gap-1 rounded bg-white/10 px-2 py-1 hover:bg-white/20" onClick={stopPresenting}><X size={14} />{" "}{tr("Exit")}</button>
        </div>
      )}

      {privateOn && !presenting && (
        <div className="m-toast absolute bottom-16 left-1/2 z-10 -translate-x-1/2 rounded-full bg-violet-600 px-3 py-1.5 text-xs font-medium text-white shadow">
          {tr("Private mode is on: new notes stay hidden from others until it's turned off")}
        </div>
      )}
      {genFlow.shot && tool === "snip" && (
        <SnipPreview shot={genFlow.shot} high={(genFlow.shot.rect.y + genFlow.shot.rect.height / 2) * camera.scale + camera.y > window.innerHeight / 2} onAdd={() => { void genFlow.snipAdd(); }} onCancel={() => setTool("select")} />
      )}
      {toast && (
        <div className="m-toast pointer-events-none absolute bottom-36 left-1/2 z-40 max-w-[calc(100vw-24px)] -translate-x-1/2 rounded-lg bg-slate-900 px-3 py-2 text-center text-sm text-white shadow-lg sm:bottom-20">{toast}</div>
      )}

      {p.sidebar && <SidebarDrawer data={p.sidebar} open={sidebarOpen && !presenting} onClose={closeSidebar} currentBoardId={p.boardId} />}
      {!presenting && <>
      {/* Top bar */}
      <header className="absolute left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] top-[max(0.75rem,env(safe-area-inset-top))] z-30 flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1 rounded-xl sm:flex-none border border-slate-200 bg-white px-2 py-1.5 shadow-lg">
          {p.sidebar ? <SidebarToggleButton onClick={() => setSidebarOpen(true)} /> : (
            <Link href={p.workspaceId ? `/w/${p.workspaceId}` : "/w"} className="btn-ghost p-1.5" title={tr("Back to boards")}>
              <ChevronLeft size={18} /><LogoMark size={22} />
            </Link>
          )}
          <input
            className="w-0 min-w-0 flex-1 rounded-md bg-transparent px-1 py-1 text-sm font-medium sm:w-auto sm:max-w-[40vw] sm:flex-none sm:px-2 outline-none hover:bg-slate-50 focus:bg-slate-50"
            value={title}
            disabled={!canEdit || !p.user}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => { if (title.trim() && title !== p.title) renameBoard(p.boardId, title).catch(() => setTitle(p.title)); }}
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          />
          {p.starred != null && (
            <button type="button" className={`btn-ghost shrink-0 p-1.5 ${starred ? "text-amber-500 hover:text-amber-600" : "text-slate-400"}`}
              title={starred ? tr("Unstar this board") : tr("Star this board")} aria-label={starred ? tr("Unstar this board") : tr("Star this board")} aria-pressed={starred}
              onClick={() => { setStarred((v) => !v); toggleStar(p.boardId).catch(() => setStarred((v) => !v)); }}>
              <Star size={16} fill={starred ? "currentColor" : "none"} />
            </button>
          )}
          {tabsOn && <BoardTabsButton boards={openBoards} currentId={p.boardId} workspaceId={p.workspaceId!} fallback={boardsHome} />}
          {tabsOn && <LinkedFromButton boardId={p.boardId} share={p.shareToken} onOpen={(id) => openBoards.openNew(id)} />}
          <span className={`mx-1 h-2 w-2 shrink-0 rounded-full ${status === "connected" ? "bg-emerald-500" : "bg-amber-400"}`}
            title={status === "connected" ? tr("Live") : tr("Reconnecting…")} />
          {!canEdit && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{tr("View only")}</span>}
        </div>
        {tabsOn && <BoardTabStrip boards={openBoards} currentId={p.boardId} workspaceId={p.workspaceId!} fallback={boardsHome} />}
        <div className="relative ml-auto flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-1.5 py-1.5 shadow-lg sm:gap-2 sm:px-2">
          {!isPhone && <TimerWidget timer={session.timer} canEdit={canEdit} me={me?.name ?? ""} onChange={(t) => api.setSession("timer", t)} />}
          <div className="flex -space-x-2">
            {me && <Avatar name={`${me.name} (you)`} color={me.color} src={me.avatar} size={28} />}
            {dedupePeers(peers).slice(0, isPhone ? 2 : 5).map((x) => (
              <button key={x.clientId} title={following === x.clientId ? tr("Stop following {name}", { name: x.name }) : tr("Follow {name}", { name: x.name })}
                className={`rounded-full ${following === x.clientId ? "ring-2 ring-offset-1" : ""}`} style={{ ["--tw-ring-color" as string]: x.color }}
                onClick={() => (following === x.clientId ? stopFollowing() : setFollowing(x.clientId))}>
                <Avatar name={x.name} color={x.color} src={x.avatar} size={28} />
              </button>
            ))}
            {dedupePeers(peers).length > (isPhone ? 2 : 5) && <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-xs ring-2 ring-white">+{dedupePeers(peers).length - (isPhone ? 2 : 5)}</span>}
          </div>
          <div className="relative">
            <button className={`btn-ghost relative p-1.5 ${call.joined ? "bg-emerald-600 text-white hover:bg-emerald-700" : call.inCall.length ? "text-emerald-600" : ""}`}
              title={call.joined ? tr("In a call") : call.inCall.length ? tr("Join the call") : tr("Call people on the board")} onClick={() => setCallMenu((o) => !o)}>
              <Phone size={18} />
              {!call.joined && call.inCall.length > 0 && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500 ring-2 ring-white" />}
            </button>
            {callMenu && (
              <div className="card m-pop absolute right-0 top-10 z-40 w-72 max-w-[calc(100vw-16px)] p-1" onMouseLeave={() => setCallMenu(false)}>
                <CallMenu call={call} onClose={() => setCallMenu(false)} onCard={canEdit && !presenting ? addCallCard : undefined} />
              </div>
            )}
          </div>
          <button className={`btn-ghost p-1.5 sm:hidden ${moreOpen ? "bg-slate-100" : ""}`} title={tr("More")} data-tour="more" onClick={() => setMoreOpen((o) => !o)}><MoreHorizontal size={18} /></button>
          {/* On phones these live in the "More" menu; on wider screens they sit in the bar. */}
          <div className={`${moreOpen ? "card m-pop absolute right-0 top-12 flex w-[min(19rem,calc(100vw-24px))] flex-wrap items-center gap-1 p-1.5" : "hidden"} sm:static sm:flex sm:w-auto sm:flex-nowrap sm:gap-2 sm:rounded-none sm:border-0 sm:p-0 sm:shadow-none`}
            onClick={(e) => { if (isPhone && (e.target as HTMLElement).closest("button[title]") && !(e.target as HTMLElement).closest("[data-keep-open]")) setTimeout(() => setMoreOpen(false), 0); }}>
          {isPhone && <div data-keep-open className="contents"><TimerWidget timer={session.timer} canEdit={canEdit} me={me?.name ?? ""} onChange={(t) => api.setSession("timer", t)} /></div>}
          {canEdit && peers.length > 0 && (
            <button className="btn-ghost p-1.5" title={tr("Bring everyone to my view")} onClick={summonEveryone}><Users size={18} /></button>
          )}
          <div className="hidden h-6 w-px bg-slate-200 sm:block" />
          <div data-keep-open className="contents"><ReactionPicker onReact={react} /></div>
          <PrivateModeButton mode={session.privateMode} canEdit={canEdit} me={me?.id ?? ""} onChange={setPrivateMode} />
          <button className={`btn-ghost p-1.5 ${voteOpen || vote?.open ? "bg-slate-100" : ""} ${vote?.open ? "text-brand-700" : ""}`} title={tr("Voting")}
            onClick={() => { setVoteOpen((o) => !o); setCommentsOpen(false); setChatOpen(false); setHistoryOpen(false); setAiOpen(false); }}>
            <Vote size={18} />
          </button>
          <div className="relative" data-keep-open>
            <button className={`btn-ghost p-1.5 ${slidesOpen ? "bg-slate-100" : ""}`} title={tr("Present frames as slides")} data-present-button onClick={() => setPresentMenu((o) => !o)}><Presentation size={18} /></button>
            {presentMenu && (
              <div className="card m-pop fixed left-3 right-3 top-40 z-40 sm:absolute sm:left-auto sm:right-0 sm:top-10 sm:z-30 sm:w-56 p-1" onMouseLeave={() => setPresentMenu(false)}>
                <button className="btn-ghost w-full justify-start" onClick={() => { setPresentMenu(false); startPresenting(false); }}>{tr("Present on my screen")}</button>
                {canEdit && <button className="btn-ghost w-full justify-start" onClick={() => { setPresentMenu(false); startPresenting(true); }}>{tr("Present to everyone")}</button>}
                <button className="btn-ghost w-full justify-start" onClick={() => { setPresentMenu(false); openSlides(); }}><LayoutList size={16} /> {canEdit ? tr("Edit slides") : tr("See the slides")}</button>
                <p className="px-3 pb-1 text-xs text-slate-500">{deck.picked ? trn(slides.length, "{n} slide, in the order set in the Slides panel.", "{n} slides, in the order set in the Slides panel.")
                  : trn(frames.length, "{n} frame, shown in reading order.", "{n} frames, shown in reading order.")}</p>
              </div>
            )}
          </div>
          <button className={`btn-ghost p-1.5 ${commentsOpen ? "bg-slate-100" : ""}`} title={tr("Comments")} onClick={() => { setCommentsOpen((o) => !o); setChatOpen(false); setVoteOpen(false); setHistoryOpen(false); setAiOpen(false); }}>
            <MessageSquare size={18} />
          </button>
          <button className={`btn-ghost relative p-1.5 ${chatOpen ? "bg-slate-100" : ""}`} title={tr("Chat")} data-tour="chat" onClick={() => { setChatOpen((o) => !o); setCommentsOpen(false); setVoteOpen(false); setHistoryOpen(false); setAiOpen(false); }}>
            <MessagesSquare size={18} />
            {chat.unread > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-semibold leading-none text-white">{chat.unread > 9 ? "9+" : chat.unread}</span>}
          </button>
          {canEdit && (
            <button className={`btn-ghost p-1.5 ${aiOpen ? "bg-violet-50 text-violet-700" : "text-violet-600"}`} title={tr("AI: chat with your board and MCP connections, group, summarize, ideas, diagrams")}
              onClick={() => { setAiOpen((o) => !o); setHistoryOpen(false); setCommentsOpen(false); setChatOpen(false); setVoteOpen(false); }}>
              <Sparkles size={18} />
            </button>
          )}
          {canEditBoard && (
            <button className={`btn-ghost p-1.5 ${historyOpen ? "bg-slate-100" : ""}`} title={tr("Version history")}
              onClick={() => { setHistoryOpen((o) => !o); setAiOpen(false); setCommentsOpen(false); setChatOpen(false); setVoteOpen(false); }}>
              <History size={18} />
            </button>
          )}
          <div data-keep-open className="contents"><BoardMenu prefs={prefs} setPref={setPref} perfLevel={perfLevel} board={boardActions}
            onExport={exportBoard} onImportCsv={() => setDialog("csv")} onImportMiro={p.user ? () => setDialog("miro") : undefined} onSaveTemplate={() => setDialog("template")}
            onShortcuts={() => setInfoDialog("shortcuts")} dark={dark} onToggleDark={() => setDarkMode(!dark)}
            onUndo={api.undo} onRedo={api.redo} onSelectAll={() => setSelection(elements.map((e) => e.id))}
            onDuplicate={duplicateSelected} onDelete={() => { api.remove(selection); setSelection([]); }}
            canEdit={canEdit} canTemplate={canEditBoard && !!p.user && !!p.workspaceId} frameCount={frames.length} hasSelection={selected.length > 0}
            aiToolsHref={p.user && p.workspaceId ? `/w/${p.workspaceId}/mcp` : null}
            onTips={() => setTipsOpen(true)} tipsLabel={onboardingCopy().tips.menu} /></div>
          </div>
          {p.sharing && <button className="btn-primary px-2.5 py-1.5 sm:px-4" title={tr("Share")} data-tour="share" onClick={() => setShareOpen(true)}><Share2 size={16} /> <span className="hidden sm:inline">{tr("Share")}</span></button>}
        </div>
      </header>

      <Toolbar tool={tool} setTool={pickTool} canEdit={canEdit} canComment={!!p.user} onImage={() => fileRef.current?.click()} onModel={() => modelInputRef.current?.click()}
        onEmbed={() => setEmbedDialog({ tab: "link" })} onBoardLink={tabsOn ? () => setBoardLinkDialog({}) : undefined} onGoogle={() => setGoogleDialog(true)} placingShape={placingShape} setPlacingShape={setPlacingShape}
        shapeStyle={shapeStyle} setShapeStyle={setShapeStyle}
        tableSize={tableSize} setTableSize={setTableSize}
        stickersOpen={stickersOpen} onStickers={() => { setStickersOpen((o) => !o); setArchOpen(false); }} onDoc={addDoc} onFolder={addFolder} onCalendar={addCalendar}
        archOpen={archOpen} onArch={canEdit ? () => { setArchOpen((o) => !o); setStickersOpen(false); } : undefined}
        onTemplates={() => { setTemplatesOpen(true); setStickersOpen(false); setArchOpen(false); }}
        plugin={plugin === "swatches" ? null : plugin} onPlugin={(id) => { openPlugin(id); setStickersOpen(false); setArchOpen(false); }} plugins={p.plugins}
        pinned={pins ? pinnedShown(pins, p.plugins) : null} onPin={pinPlugin} onClosePlugin={() => setPlugin(null)}
        browseHref={p.workspaceId ? `/w/${p.workspaceId}/plugins` : null} />
      {templatesOpen && (
        <TemplateGallery onClose={() => setTemplatesOpen(false)} onInsert={canEdit ? insertTemplate : undefined}
          onCreate={member ? (t) => {
            const fd = new FormData();
            fd.set("template", t.id);
            if (folderId) fd.set("folderId", folderId);
            setTemplatesOpen(false);
            setImporting(tr("Creating a board…"));
            createBoard(p.workspaceId!, fd).catch(fail(tr("create a board"))).finally(() => setImporting(null));
          } : undefined} />
      )}
      {canEdit && stickersOpen && (
        <StickerPicker gifs={boardGifs} searchGifs={p.gifSearch ? searchGifs : undefined}
          onPick={async (pk) => {
            try { setPlacing(await stickerTemplate(pk)); setTool("select"); if (isPhone) setStickersOpen(false); }
            catch (e) { setError(e instanceof Error ? e.message : tr("Couldn't add that")); }
          }} onUploadGif={() => gifInputRef.current?.click()} onClose={() => setStickersOpen(false)} />
      )}
      {!placing && coarsePointer && canEdit && SHAPE_HINT[tool] && (
        // Touch has no hover cursor to say what happens next, so say it once a shape tool is picked.
        <div className="m-pop pointer-events-none absolute left-1/2 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] z-20 -translate-x-1/2">
          <div className="whitespace-nowrap rounded-full border border-slate-200 bg-white px-3 py-1 text-sm text-slate-700 shadow-lg">
            {tr("Tap or drag on the board to add {v0}", { v0: tr(SHAPE_HINT[tool]) })}
          </div>
        </div>
      )}
      {placing && (
        <div className="m-pop pointer-events-none absolute left-1/2 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] z-20 -translate-x-1/2">
          <div className="pointer-events-auto flex items-center gap-2 whitespace-nowrap rounded-full border border-slate-200 bg-white py-1 pl-3 pr-1 text-sm text-slate-700 shadow-lg">
            <span>{coarsePointer ? tr("Drag it to move, tap it to place") : tr("Click to place · Esc to cancel")}</span>
            {coarsePointer && (
              <button className="btn-primary rounded-full px-3 py-1 text-sm" onClick={() => canvasRef.current?.placeHere()}>{tr("Place")}</button>
            )}
            <button className="btn-ghost rounded-full p-1" title={tr("Cancel")} onClick={() => setPlacing(null)}><X size={14} /></button>
          </div>
        </div>
      )}
      <input ref={gifInputRef} type="file" multiple accept="image/gif" hidden
        onChange={(e) => { const fs = Array.from(e.target.files ?? []); if (fs.length) addFiles(fs); e.target.value = ""; }} />
      <input ref={modelInputRef} type="file" multiple accept={MODEL_ACCEPT} hidden
        onChange={(e) => { const fs = Array.from(e.target.files ?? []); if (fs.length) addFiles(fs); e.target.value = ""; }} />
      <input ref={fileRef} type="file" multiple hidden
        onChange={(e) => { const fs = Array.from(e.target.files ?? []); if (fs.length) addFiles(fs); e.target.value = ""; }} />

      {canEdit && (
        <ArchToolbar tool={tool} setTool={pickTool} onImportPlan={() => planInputRef.current?.click()} importing={importing}
          placingSymbol={placingSymbol} setPlacingSymbol={setPlacingSymbol}
          unit={unit} setUnit={(u) => api.setSession("unit", u)} scaleText={scaleText} mobileOpen={archOpen} />
      )}
      <input ref={planInputRef} type="file" accept="application/pdf,.pdf,image/png,image/jpeg,image/webp" hidden
        onChange={(e) => { const f = e.target.files?.[0]; if (f) importPlan(f); e.target.value = ""; }} />

      {penFamily && canEdit && !presenting && (penMenuOpen ? (
        <PenPalette tip={tool === "eraser" ? "eraser" : activeTip} color={penColor} setColor={setPenColor}
          // The highlighter and eraser keep their own tools (and shortcuts); picking them here switches to that tool.
          setTip={(t) => { if (t === "highlighter" || t === "eraser") setTool(t); else { setPenTip(t); setTool("pen"); } }}
          width={tipWidths[activeTip]} setWidth={(w) => setTipWidths((m) => ({ ...m, [activeTip]: w }))}
          smoothing={prefs.penSmoothing} setSmoothing={(v) => setPref("penSmoothing", v)}
          pressure={prefs.penPressure} setPressure={(v) => setPref("penPressure", v)}
          eraserMode={prefs.eraserMode} setEraserMode={(v) => setPref("eraserMode", v)} boardColors={boardColorList} />
      ) : (
        <PenMenuButton tip={tool === "eraser" ? "eraser" : activeTip} color={penColor} onOpen={() => setPenMenuOpen(true)} />
      ))}
      {tool === "connector" && (
        <div className="m-pop absolute left-3 top-[4.25rem] z-10 flex gap-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg sm:left-16 sm:top-1/2 sm:ml-2 sm:-translate-y-1/2 sm:flex-col sm:[--m-x:-6px] sm:[--m-y:0px] sm:[--m-origin:left]">
          {CONNECTOR_STYLES.map(([id, label, d]) => (
            <button key={id} title={tr(label)} onClick={() => {
              setConnectorStyle(id);
              const conns = selected.filter((e) => e.type === "connector");
              if (conns.length) api.updateMany(conns.map((c) => ({ id: c.id, patch: { style: id } as Partial<BoardElement> })));
            }}
              className={`flex h-9 w-9 items-center justify-center rounded-lg ${connectorStyle === id ? "bg-brand-600 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
              <svg width="22" height="22" viewBox="0 0 22 22"><path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          ))}
        </div>
      )}

      {canEdit && !(isPhone && tool !== "select") && <PropertiesBar selected={selected} all={elements} api={api} onDuplicate={duplicateSelected}
        onSetScale={selectedPlan ? () => setScaleDialog({ lengthPx: null, plan: selectedPlan }) : undefined}
        members={p.members}
        tableCell={tableCell}
        onCrop={(el) => setCropping(el.id)}
        onMakeGif={presenting ? undefined : openGifMaker}
        onVideoGif={presenting ? undefined : (v) => openGifMaker([v])}
        onSwatches={presenting ? undefined : () => (plugin === "swatches" ? setPlugin(null) : openPlugin("swatches"))} swatchesOpen={plugin === "swatches"}
        onQuality={reduceSelectedImages}
        onAiCluster={p.ai ? clusterByTheme : undefined}
        onSelect={setSelection}
        onOpenModel={selected.length === 1 && selected[0].type === "model" ? () => openModel(selected[0] as ModelElement, true) : undefined}
        onDownload={selectedDownloads.length ? (as) => downloadSelection(selected, as) : undefined}
        downloadPictures={hasPictures(selectedDownloads)}
        pdf={selectedPdf}
        pdfAi={aiPdf && !presenting ? { busy: pdfAiBusy, onSummarize: () => void summarizePdf(), onDeck: () => setAiDeckOpen(true) } : undefined}
        embed={selectedRunEmbed ? {
          running: embedRuns.isRunning(selectedRunEmbed),
          onRun: () => embedRuns.run(selectedRunEmbed), onStop: () => embedRuns.stop(selectedRunEmbed.id),
          onFull: () => embedRuns.setFull(selectedRunEmbed.id),
          onCode: selectedRunEmbed.html ? () => { void openEmbedCode(selectedRunEmbed); } : undefined,
        } : undefined}
        google={selectedGoogle}
        callCard={canEdit && selected.length === 1 && selected[0].type === "embed" && (selected[0] as EmbedElement).call ? {
          name: (selected[0] as EmbedElement).title ?? "",
          onName: (title) => api.update(selected[0].id, { title } as Partial<BoardElement>),
        } : undefined}
        boardLink={selected.length === 1 && boardRefOf(selected[0]) ? {
          onOpen: () => openBoardLink(boardRefOf(selected[0])!),
          onChange: tabsOn ? () => setBoardLinkDialog({ el: selected[0] as EmbedElement }) : undefined,
        } : undefined}
        onCopyFrameLink={member && selected.length === 1 && selected[0].type === "frame" && isBoardId(selected[0].id) ? () => {
          const url = `${window.location.origin}${boardLinkPath({ id: p.boardId, frame: selected[0].id })}`;
          navigator.clipboard?.writeText(url).then(() => setToast(tr("Link to this frame copied. Paste it on another board to link here.")), () => setError(tr("Couldn't copy the link")));
        } : undefined}
        calendar={selectedCalendar ? { ...calendarActions(selectedCalendar, (patch) => changeCalendar(selectedCalendar, patch)), view: selectedCalendar.view, label: periodLabel(selectedCalendar), showsToday: inPeriod(selectedCalendar, today()), onOpen: () => setOpenCalendar(selectedCalendar.id) } : undefined}
        onDelete={() => { api.remove(selection); setSelection([]); }} />}

      {/* Zoom */}
      <div className={`absolute bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+3.75rem)] left-[max(0.75rem,env(safe-area-inset-left))] z-10 flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-lg sm:bottom-3 ${archOpen || stickersOpen ? "max-sm:hidden" : ""}`}>
        <button className="btn-ghost p-1.5" title={tr("Zoom out")} onClick={() => canvasRef.current?.zoomBy(1 / 1.2)}><Minus size={16} /></button>
        <button className="w-14 text-center text-xs tabular-nums" title={tr("Reset to 100%")} onClick={() => canvasRef.current?.zoomTo(1)}>
          <span ref={zoomLabelRef}>{Math.round(camera.scale * 100)}%</span>
        </button>
        <button className="btn-ghost p-1.5" title={tr("Zoom in")} onClick={() => canvasRef.current?.zoomBy(1.2)}><Plus size={16} /></button>
        <button className="btn-ghost p-1.5" title={tr("Fit to content")} onClick={() => canvasRef.current?.fitContent(true)}><Maximize size={16} /></button>
        <button className="btn-ghost hidden p-1.5 sm:inline-flex" onClick={cycleWheelMode}
          title={tr("Scroll wheel: {v0}. Click to change. Pinch always zooms.", { v0: tr(WHEEL_LABEL[wheelMode]) })}>
          {wheelMode === "pan" ? <Move size={16} /> : wheelMode === "zoom" ? <ZoomIn size={16} /> : <Mouse size={16} />}
        </button>
        {canEdit && prefs.showUndoRedo && (
          <>
            <div className="mx-0.5 h-5 w-px bg-slate-200" />
            <button className="btn-ghost p-1.5" title={tr("Undo (Ctrl+Z)")} onClick={api.undo}><Undo2 size={16} /></button>
            <button className="btn-ghost p-1.5" title={tr("Redo (Ctrl+Shift+Z)")} onClick={api.redo}><Redo2 size={16} /></button>
          </>
        )}
      </div>
      </>}

      {pdfWork && !importing && (
        <div className="absolute bottom-14 left-1/2 z-10 flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900 px-3 py-1.5 text-xs text-white">
          <span className="h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white" />
          <span className="truncate">{pdfWork.msg}</span>
          <button className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 hover:bg-white/25" onClick={() => { pdfWork.cancel(); setPdfWork(null); }}>{tr("Stop")}</button>
        </div>
      )}
      {importing && (
        <div className="absolute bottom-14 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900 px-3 py-1.5 text-xs text-white">
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white" /> {importing}
        </div>
      )}
      {(shrinkJobs.length > 0 || videoReady) && (
        <div className={`absolute left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5 ${importing ? "bottom-24" : "bottom-14"}`}>
          {shrinkJobs.map((j) => (
            <div key={j.id} className="flex max-w-[calc(100vw-24px)] items-center gap-2 rounded-full bg-slate-900 px-3 py-1.5 text-xs text-white">
              <span className="h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              <span className="truncate">{j.retry < 0 ? tr("Uploading") : j.retry ? tr("Making a bit smaller") : tr("Lowering quality of")} {j.name}{j.retry < 0 ? "…" : `… ${Math.round(j.progress * 100)}%`}</span>
              <button className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 hover:bg-white/25" onClick={() => j.abort.abort()}>{tr("Cancel")}</button>
            </div>
          ))}
          {videoReady && (
            <div className="flex max-w-[calc(100vw-24px)] items-center gap-2 rounded-full bg-emerald-700 px-3 py-1.5 text-xs text-white shadow-lg">
              <span className="truncate">{tr("“{name}” is on the board", { name: videoReady.name })}</span>
              <button className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 hover:bg-white/30" onClick={() => {
                const el = elements.find((e) => e.id === videoReady.id);
                if (el && canvasRef.current) { flyTo(canvasRef.current.cameraFor(elBounds(el), 200)); setSelection([el.id]); }
                setVideoReady(null);
              }}>{tr("Show")}</button>
              <button className="shrink-0 opacity-70 hover:opacity-100" title={tr("Dismiss")} onClick={() => setVideoReady(null)}><X size={14} /></button>
            </div>
          )}
        </div>
      )}
      <HoldLoading ready={synced} />
      {!synced && status !== "connected" && (
        <div className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-slate-900 px-3 py-1.5 text-xs text-white">{tr("Connecting…")}</div>
      )}
      {error && (
        <button className="absolute bottom-16 left-1/2 z-30 -translate-x-1/2 rounded-lg bg-rose-600 px-3 py-2 text-sm text-white" onClick={() => setError(null)}>{error}</button>
      )}

      {tipsOpen && !presenting && !preview && <BoardTips copy={onboardingCopy().tips} onFinish={closeTips} />}
      {chatOpen && !presenting && <ChatPanel chat={chat} meId={p.user?.id ?? null} signedIn={!!p.user} onClose={() => setChatOpen(false)} />}

      {/* The call: stays up while presenting. On phones a side panel covers it, but the sound keeps playing. */}
      {(() => {
        const sideOpen = (chatOpen || commentsOpen || voteOpen || historyOpen || aiOpen) && !presenting;
        return (
          <div className={`pointer-events-none absolute bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+7.25rem)] right-[max(0.75rem,env(safe-area-inset-right))] z-30 flex flex-col items-end gap-2 sm:bottom-3 ${sideOpen ? "max-sm:invisible sm:right-[21rem]" : ""}`}>
            <CallInvite call={call} compact={isPhone} />
            <CallDock call={call} me={me} />
            {call.error && !call.joined && (
              <button className="pointer-events-auto rounded-lg bg-rose-600 px-3 py-2 text-sm text-white shadow-lg" onClick={() => call.setError(null)}>{call.error}</button>
            )}
          </div>
        );
      })()}

      {commentsOpen && !presenting && (
        <CommentPanel comments={comments.comments} activeId={activeComment} setActiveId={setActiveComment} draft={commentDraft} setDraft={setCommentDraft}
          api={comments} meId={p.user?.id ?? null} canEdit={canEdit} signedIn={!!p.user} showResolved={showResolved} setShowResolved={setShowResolved}
          onClose={() => { setCommentsOpen(false); setChatOpen(false); setCommentDraft(null); }}
          onFocus={(c) => setCamera((cam) => ({ ...cam, x: window.innerWidth / 2 - c.x * cam.scale, y: window.innerHeight / 2 - c.y * cam.scale }))} />
      )}

      {preview && (
        <div className="absolute left-1/2 top-16 z-[35] flex -translate-x-1/2 items-center gap-3 rounded-full bg-ink px-4 py-2 text-sm text-white shadow-lg">
          <History size={15} />{" "}{tr("Viewing: {label}", { label: preview.label })}
          <button className="rounded-full bg-white/15 px-3 py-0.5 hover:bg-white/25" onClick={() => setPreview(null)}>{tr("Back to the live board")}</button>
        </div>
      )}
      {aiOpen && canEdit && !presenting && (
        <AiPanel enabled={!!p.ai} boardId={p.boardId} q={q} selected={selected} all={elements}
          pdf={aiPdf && { name: aiPdf.name, busy: pdfAiBusy, onSummarize: () => void summarizePdf() }}
          web={!!p.aiWeb} mcpServers={p.mcpServers ?? []} mcpHref={p.workspaceId ? `/w/${p.workspaceId}/mcp` : null}
          onCluster={aiCluster} onSummary={aiSummary} onIdeas={aiIdeas} onDiagram={aiDiagram} onAnswer={aiAnswer}
          onPlaced={(at) => setCamera((cam) => ({ ...cam, x: Math.max(40, (window.innerWidth - 400) * 0.15) - at.x * cam.scale, y: 140 - at.y * cam.scale }))}
          onWidgets={(made) => setAiWidgets((cur) => [...cur.filter((w) => !made.some((m) => m.id === w.id)), ...made])}
          onDeck={() => setAiDeckOpen(true)} onClose={() => setAiOpen(false)} />
      )}
      {slidesOpen && !presenting && !preview && (
        <SlidesPanel deck={deck} elements={elements} selection={selection} dark={dark} canEdit={canEdit} ai={canEdit && !!p.ai}
          onGo={(f) => goToSlide(f, canEdit)} onMove={(from, to) => patchSlides(moveSlide(deck, from, to))}
          onHide={(id, hidden) => patchSlides(editSlide(deck, id, { hidden }))} onNotes={(id, notes) => patchSlides(editSlide(deck, id, { notes }))}
          onAdd={addSlide} onDuplicate={duplicateSlide} onDelete={deleteSlide}
          onRemove={(id) => patchSlides(removeSlides(deck, [id]))} onInclude={(f) => patchSlides(addSlides(deck, [f]))}
          onOnly={(ids) => patchSlides(removeSlides(deck, deck.slides.filter((f) => !ids.includes(f.id)).map((f) => f.id)))}
          onPresent={(fromId) => startPresenting(false, fromId)} onAi={() => setAiDeckOpen(true)} onClose={() => setSlidesOpen(false)} />
      )}
      {aiDeckOpen && canEdit && !presenting && (
        <AiDeckDialog boardId={p.boardId} q={q} selected={selected} all={elements} onDeck={aiDeck}
          pdf={aiPdf && { name: aiPdf.name, pages: aiPdf.pages, load: (onProgress, stopped) => loadPdfForAi(aiPdf, onProgress, stopped) }} onClose={() => setAiDeckOpen(false)} />
      )}
      {plugin === "trace" && !genNode && canEdit && !presenting && (
        <TracePanel selected={selected} api={api} center={() => canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 }}
          onSelect={setSelection} toast={setToast} onClose={() => setPlugin(null)} />
      )}
      {genNode && !presenting && (
        <GenPanel node={genNode} ctx={pluginCtx} flow={genFlow} query={q} onOpenRender={() => { setSelection([]); openPlugin("render"); }} onClose={() => setSelection([])} />
      )}
      {plugin && !genNode && canEdit && !presenting && (
        plugin === "bubbles" ? <BubblePanel ctx={pluginCtx} onClose={() => setPlugin(null)} />
          : plugin === "rooms" ? <RoomsPanel ctx={pluginCtx} onClose={() => setPlugin(null)} />
            : plugin === "keystone" ? <KeystonePanel ctx={pluginCtx} onEmbed={(url) => { void addEmbed(url); }} onClose={() => setPlugin(null)} />
            : plugin === "materials" ? <MaterialsPanel ctx={pluginCtx} onClose={() => setPlugin(null)} />
              : plugin === "crit" ? <CritPanel ctx={pluginCtx} onClose={() => setPlugin(null)} onPresent={() => { setPlugin(null); startPresenting(false); }} />
                : plugin === "precedents" ? <PrecedentsPanel ctx={pluginCtx} onClose={() => setPlugin(null)} />
                  : plugin === "render" ? <RenderPanel ctx={pluginCtx} query={q} onClose={() => setPlugin(null)} />
                    : plugin === "movies" ? <MoviesPanel ctx={pluginCtx} share={p.shareToken} onClose={() => setPlugin(null)} />
                      : plugin === "swatches" ? <SwatchesPanel ctx={pluginCtx} onClose={() => setPlugin(null)} /> : null
      )}
      {plugin === "site" && !genNode && canEdit && !presenting && (
        <SitePanel upload={uploadBlob} center={() => canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 }} onClose={() => setPlugin(null)}
          onAdd={(els, focus) => {
            api.add(els);
            setSelection([focus.id]);
            if (canvasRef.current) flyTo(canvasRef.current.cameraFor(elBounds(focus), 80));
            setToast(tr("Site analysis added. The map has its real scale, so you can measure on it."));
          }} />
      )}
      {historyOpen && canEditBoard && !presenting && (
        <VersionPanel boardId={p.boardId} q={q} api={rawApi} previewing={preview?.id ?? null}
          onPreview={(v) => { setSelection([]); setPreview(v); if (v) requestAnimationFrame(() => canvasRef.current?.fitContent()); }}
          onRestored={(msg) => setToast(msg)}
          onClose={() => { setHistoryOpen(false); setPreview(null); }} />
      )}
      {infoDialog === "shortcuts" && <ShortcutsDialog onClose={() => setInfoDialog(null)} />}
      {infoDialog === "cover" && (() => {
        // The selected pictures first, then the rest of the board's, biggest first.
        const first = coverPictures(selected), seen = new Set(first.map((c) => c.src));
        const pictures = [...first, ...coverPictures(elements).filter((c) => !seen.has(c.src))];
        return (
          <BoardCoverDialog boardId={p.boardId} title={title} share={p.shareToken} pictures={pictures}
            onClose={() => setInfoDialog(null)} onSaved={(c) => setToast(c ? tr("Cover set. It shows on this board's card in the boards list.") : tr("The board's card shows its drawing again."))} />
        );
      })()}
      {infoDialog === "details" && p.details && (
        <DetailsDialog title={title} details={p.details} folder={p.folders?.find((f) => f.id === folderId)?.name ?? null}
          items={elements.length} frames={frames.length} sharing={p.sharing} teams={p.teams} onClose={() => setInfoDialog(null)} />
      )}
      {dialog === "csv" && canEdit && (
        <CsvDialog at={canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 }} members={p.members} onClose={() => setDialog(null)}
          onImport={(els) => {
            api.add(els);
            setSelection(els.map((e) => e.id));
            setDialog(null);
            setToast(els.length === 1 && els[0].type === "table" ? tr("Added a table from the CSV.") : tr("Added {count} items from the CSV.", { count: els.length }));
          }} />
      )}
      {dialog === "miro" && canEdit && (
        <MiroDialog boardId={p.boardId} q={q} at={canvasRef.current?.viewportCenter() ?? { x: 0, y: 0 }} onClose={() => setDialog(null)}
          onImport={(els, note) => {
            api.add(els);
            setDialog(null);
            setToast(note);
            setTimeout(() => canvasRef.current?.fitContent(), 250);
          }} />
      )}
      {textPaste && canEdit && (
        <PasteTextDialog pasted={textPaste.pasted} onClose={() => setTextPaste(null)}
          onPick={(kind) => {
            const { pasted, imgs } = textPaste;
            setTextPaste(null);
            const at = addPastedText(pasted, kind);
            if (imgs.length) pasteImageLinks(imgs, at);
          }} />
      )}
      {miroPaste && canEdit && (
        <MiroPasteDialog count={miroPaste.clip.files.length} needBoard={!miroPaste.clip.boardId} error={miroPaste.error}
          onClose={() => setMiroPaste(null)}
          onSubmit={(token, remember, link) => {
            const board = miroPaste.clip.boardId ?? miroBoardId(link);
            if (!board) { setMiroPaste({ ...miroPaste, error: tr("That doesn't look like a Miro board link") }); return; }
            if (token) setMiroToken(token, remember);
            setMiroPaste(null);
            fetchMiroFiles({ ...miroPaste.clip, boardId: board }, token, miroPaste.at);
          }} />
      )}
      {dialog === "template" && (
        <TemplateDialog boardId={p.boardId} title={title} elements={liveElements} onClose={() => setDialog(null)}
          onDone={(msg) => { setDialog(null); setToast(msg); }} />
      )}
      {voteOpen && !commentsOpen && !historyOpen && !aiOpen && !presenting && (
        <VotePanel vote={vote} votes={votes} myVotes={myVotes} canEdit={canEdit} me={me?.name ?? ""} elements={elements}
          onStart={(v) => { api.setSession("vote", v); setSelection([]); }}
          onEnd={() => vote && api.setSession("vote", { ...vote, open: false })}
          onClear={() => { if (vote) rawApi.clearVotes(vote.id); api.setSession("vote", null); }}
          onFocus={(el) => canvasRef.current && flyTo(canvasRef.current.cameraFor({ x: el.x, y: el.y, width: el.width, height: el.height }, 200))}
          onClose={() => setVoteOpen(false)} />
      )}

      {shrinkAsk && (() => {
        const can = shrinkAsk.items.filter((it) => it.plan.ok);
        const one = shrinkAsk.items.length === 1;
        const limit = `${FILE_MAX_BYTES / 1024 / 1024} MB`;
        const isPdf = (f: File) => kindOf(f) === "pdf";
        const allPdf = shrinkAsk.items.every((it) => isPdf(it.file)), anyPdf = shrinkAsk.items.some((it) => isPdf(it.file));
        const canVideos = can.filter((it) => !isPdf(it.file)).length, canPdfs = can.length - canVideos;
        return (
          <div className="m-scrim fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => shrinkAsk.resolve(false)}>
            <div className="card w-full max-w-md space-y-3 p-5" onClick={(e) => e.stopPropagation()}>
              <h2 className="text-lg font-semibold">{allPdf ? (one ? tr("This PDF is too large") : tr("Some PDFs are too large")) : anyPdf ? tr("Some files are too large") : one ? tr("This video is too large") : tr("Some videos are too large")}</h2>
              <p className="text-sm text-slate-600">{allPdf ? tr("Boards take PDFs up to {limit}.", { limit }) : anyPdf ? tr("Boards take files up to {limit}.", { limit }) : tr("Boards take videos up to {limit}.", { limit })}{canVideos > 0 && " " + trn(canVideos, "Lower its quality so it fits? It happens on your device while you keep working, and you'll be told when it's on the board. Keep this board open until then.", "Lower their quality so they fit? It happens on your device while you keep working, and you'll be told when they're on the board. Keep this board open until then.")}
                {canPdfs > 0 && " " + (anyPdf && !allPdf
                  ? tr("PDFs are made smaller on your device first: their pages are saved as pictures at a lower quality, so the text in them can no longer be selected or searched. Your own files stay as they are.")
                  : trn(canPdfs, "Make it smaller so it fits? Its pages are saved as pictures at a lower quality, so the text in it can no longer be selected or searched. It happens on your device, and your own file stays as it is.", "Make them smaller so they fit? Their pages are saved as pictures at a lower quality, so the text in them can no longer be selected or searched. It happens on your device, and your own files stay as they are."))}</p>
              <ul className="space-y-1.5 text-sm">
                {shrinkAsk.items.map(({ file, plan }, i) => (
                  <li key={i} className="rounded-lg bg-slate-50 px-3 py-2">
                    <div className="truncate font-medium">{file.name || (isPdf(file) ? "PDF" : tr("Video"))}</div>
                    <div className="text-xs text-slate-500">
                      {formatBytes(file.size)}
                      {plan.ok && "pages" in plan ? " " + trn(plan.pages, "· {n} page, under {limit}", "· {n} pages, under {limit}", { limit })
                        : plan.ok ? " " + tr("· {v0} · {v1}, under {limit}", { v0: formatDuration(plan.duration), v1: plan.outWidth < plan.width ? `${plan.width}×${plan.height} → about ${plan.outWidth}×${plan.outHeight}` : `stays ${plan.width}×${plan.height}`, limit })
                        : " " + tr("· can't be made smaller: {reason}", { reason: plan.reason })}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="flex justify-end gap-2">
                {can.length > 0 ? <>
                  <button className="btn-ghost" onClick={() => shrinkAsk.resolve(false)}>{tr("Skip")}</button>
                  <button autoFocus className="btn-primary" onClick={() => {
                    // A system notice when it's ready, if the person moves to another tab meanwhile (where browsers allow it).
                    if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission().catch(() => {});
                    shrinkAsk.resolve(true);
                  }}>{tr("Lower quality and add")}</button>
                </> : <button autoFocus className="btn-primary" onClick={() => shrinkAsk.resolve(false)}>OK</button>}
              </div>
            </div>
          </div>
        );
      })()}
      {pictureAsk && (() => {
        const one = pictureAsk.files.length === 1;
        const limit = `${FILE_MAX_BYTES / 1024 / 1024} MB`;
        const opts = pictureAsk.files.map((f) => heavyPictureOptions(f, heavyLimits));
        const canReduce = opts.some((o) => o.reduce), canKeep = opts.some((o) => o.keep);
        const label = (id: Quality) => tr(QUALITIES.find((x) => x.id === id)!.label);
        return (
          <div className="m-scrim fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => pictureAsk.resolve(null)}>
            <div className="card w-full max-w-[38rem] space-y-3 p-5" data-testid="picture-ask" onClick={(e) => e.stopPropagation()}>
              <h2 className="text-lg font-semibold">{one ? tr("This picture is too large") : tr("Some pictures are too large")}</h2>
              <p className="text-sm text-slate-600">{tr("Boards take pictures up to {limit}.", { limit })}{" "}
                {canReduce && canKeep ? trn(pictureAsk.files.length, "Make it smaller so it fits, or keep the original in a folder on the board, to download. Your own file stays as it is.", "Make them smaller so they fit, or keep the originals in a folder on the board, to download. Your own files stay as they are.")
                  : canReduce ? trn(pictureAsk.files.length, "Make it smaller so it fits? Your own file stays as it is.", "Make them smaller so they fit? Your own files stay as they are.")
                  : canKeep ? trn(pictureAsk.files.length, "Keep the original in a folder on the board, to download?", "Keep the originals in a folder on the board, to download?")
                  : trn(pictureAsk.files.length, "It can't be added.", "They can't be added.")}</p>
              <ul className="max-h-48 space-y-1.5 overflow-y-auto text-sm">
                {pictureAsk.files.map((file, i) => (
                  <li key={i} className="rounded-lg bg-slate-50 px-3 py-2">
                    <div className="truncate font-medium">{file.name || tr("image")}</div>
                    <div className="text-xs text-slate-500">
                      {formatBytes(file.size)}
                      {!opts[i].reduce && " " + tr("· can't be made smaller here")}
                      {!opts[i].keep && KEEP_MAX > FILE_MAX_BYTES && " " + tr("· too large for a folder (up to {limit} MB)", { limit: Math.round(KEEP_MAX / 1024 / 1024) })}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap justify-end gap-2">
                {canReduce || canKeep ? <>
                  <button className="btn-ghost" onClick={() => pictureAsk.resolve(null)}>{tr("Skip")}</button>
                  {canKeep && <button autoFocus={!canReduce} className={canReduce ? "btn-ghost" : "btn-primary"} onClick={() => pictureAsk.resolve("folder")}><FolderIcon size={15} />{" "}{tr("Keep in a folder")}</button>}
                  {canReduce && <button className="btn-ghost" onClick={() => pictureAsk.resolve("medium")}>{label("medium")}</button>}
                  {canReduce && <button autoFocus className="btn-primary" onClick={() => pictureAsk.resolve("high")}>{label("high")}</button>}
                </> : <button autoFocus className="btn-primary" onClick={() => pictureAsk.resolve(null)}>OK</button>}
              </div>
            </div>
          </div>
        );
      })()}
      {googleDialog && <GoogleDialog signedIn={!!p.user} onAdd={(files) => { void addPickedFiles(files); }} onClose={() => setGoogleDialog(false)} />}
      {sheetFor && <SheetRangeDialog sheet={sheetFor.google!} title={sheetFor.title ?? ""} onCells={(c) => addSheetTable(sheetFor, c)} onClose={() => setSheetFor(null)} />}
      {boardLinkDialog && tabsOn && (
        <BoardLinkDialog workspaceId={p.workspaceId!} currentId={p.boardId} initial={boardLinkDialog.el?.board} onClose={() => setBoardLinkDialog(null)}
          onPick={(ref) => {
            const el = boardLinkDialog.el;
            if (el && api.get(el.id)) api.update(el.id, { board: ref } as Partial<BoardElement>);
            else addBoardLink(ref);
          }} />
      )}
      {embedDialog && (
        <HtmlEmbedDialog key={embedDialog.el?.id ?? "new"} tab={embedDialog.tab} initial={embedDialog.draft} editing={!!embedDialog.el} readOnly={!canEdit}
          ai={!!p.ai && !!p.user} boardId={p.boardId} q={q} origin={embedOrigin} dark={dark} by={embedDialog.by}
          onLink={(url) => { void addEmbed(url); }}
          onSave={(draft) => saveHtmlEmbed(draft, embedDialog.el)}
          onClose={() => setEmbedDialog(null)} />
      )}
      {openDocEl && (
        <DocPanel key={openDocEl.id} doc={ydoc} el={openDocEl} canEdit={canEdit} onClose={() => setOpenDoc(null)}
          onUpdate={(patch) => api.update(openDocEl.id, patch as Partial<BoardElement>)}
          onLocate={() => { const b = elBounds(openDocEl); if (canvasRef.current) flyTo(canvasRef.current.cameraFor(b, 200)); }}
          uploadImage={(f) => uploadBlob(f, f.name)} />
      )}
      {openCalendarEl && (
        <CalendarPanel key={openCalendarEl.id} el={openCalendarEl} all={elements} canEdit={canEdit} signedIn={!!p.user}
          boardId={p.boardId} shareToken={p.shareToken} api={api}
          google={{ link: gcal.links.get(openCalendarEl.id), events: gcal.events.get(openCalendarEl.id), reload: gcal.reload }}
          onClose={() => setOpenCalendar(null)}
          onChange={(patch) => changeCalendar(openCalendarEl, patch)}
          onLocate={() => { const b = elBounds(openCalendarEl); if (canvasRef.current) flyTo(canvasRef.current.cameraFor(b, 120)); }}
          onShow={(id) => { const e = elements.find((x) => x.id === id); if (!e) return; setSelection([id]); if (canvasRef.current) flyTo(canvasRef.current.cameraFor(elBounds(e), 400)); }} />
      )}
      {openFolderEl && (
        <FolderPanel key={openFolderEl.id} el={openFolderEl} canEdit={canEdit} busy={folderBusy?.id === openFolderEl.id ? folderBusy.msg : null}
          onClose={() => setOpenFolder(null)}
          onUpdate={(patch) => api.update(openFolderEl.id, patch as Partial<BoardElement>)}
          onLocate={() => { const b = elBounds(openFolderEl); if (canvasRef.current) flyTo(canvasRef.current.cameraFor(b, 200)); }}
          onAddFiles={(fs) => addToFolder(openFolderEl.id, fs)}
          onDownload={(f) => downloadFolderFiles([f], f.name)}
          onDownloadAll={() => downloadFolderFiles(openFolderEl.files, `${openFolderEl.title || tr("Folder")}.zip`)}
          onOpenPdf={canEdit ? (f) => void openFolderPdf(f) : undefined} />
      )}
      {readingDoc && (
        <PdfEditor key={readingDoc.id} title={readingDoc.plan!.name || "PDF"} pages={readingDoc.plan!.pages!.map((s, i) => ({ n: i + 1, w: s.w, h: s.h }))} start={readingPdf!.page}
          pageSrc={(n) => pdfPageSrc(readingDoc, n)}
          render={canEdit && readingDoc.plan!.source ? (n) => renderPdfPage(readingDoc, n) : undefined}
          note={readingDoc.plan!.totalPages ? tr("the first {length} of {totalPages} pages", { length: readingDoc.plan!.pages!.length, totalPages: readingDoc.plan!.totalPages }) : undefined}
          onClose={() => setReadingPdf(null)}
          edits={pdfEditsOf(readingDoc.plan!.source)}
          // A longer file than the board keeps can't have its pages rearranged: the rest of it would be lost.
          whole={!readingDoc.plan!.totalPages}
          edit={canEdit && readingDoc.plan!.source ? pdfEditApi(readingDoc.plan!.source) : undefined}
          onDownload={canEdit ? () => (readingDoc.plan!.source ? void downloadPdf(readingDoc.plan!.source, readingDoc.plan!.name) : void downloadSelection([readingDoc])) : undefined}
          onExpand={canEdit ? () => { setReadingPdf(null); if (readingDoc.plan!.expanded) collapsePdf(readingDoc.id); else void expandPdf(readingDoc.id); } : undefined}
          expandLabel={readingDoc.plan!.expanded ? tr("Collapse on the board") : tr("Expand on the board")} />
      )}
      {readingSheet && (
        <PdfEditor key={readingSheet.id} title={readingSheet.plan!.name || "PDF"} whole={false} start={readingSheet.plan!.page}
          pages={[{ n: readingSheet.plan!.page!, w: readingSheet.plan!.paperWidthPt!, h: (readingSheet.plan!.paperWidthPt! * readingSheet.height) / Math.max(1, readingSheet.width) }]}
          pageSrc={() => readingSheet.src}
          onClose={() => setReadingPdf(null)}
          edits={pdfEditsOf(readingSheet.plan!.source)}
          edit={canEdit ? pdfEditApi(readingSheet.plan!.source!) : undefined}
          onDownload={canEdit ? () => void downloadPdf(readingSheet.plan!.source!, readingSheet.plan!.name) : undefined} />
      )}
      {readingFile && (
        <PdfEditor key={readingFile.file.id} title={readingFile.file.name} pages={readingFile.pdf.sizes.map((s, i) => ({ n: i + 1, w: s.w, h: s.h }))}
          pageSrc={(n) => filePreviews.current[n]}
          render={async (n) => (filePreviews.current[n] ??= await readingFile.pdf.preview(n, 2400))}
          note={readingFile.pdf.numPages > readingFile.pdf.sizes.length ? tr("the first {length} of {numPages} pages", { length: readingFile.pdf.sizes.length, numPages: readingFile.pdf.numPages }) : undefined}
          onClose={() => setReadingFile(null)}
          edits={pdfEditsOf(readingFile.file.url)}
          whole={readingFile.pdf.numPages <= readingFile.pdf.sizes.length}
          edit={canEdit ? pdfEditApi(readingFile.file.url) : undefined}
          onDownload={() => void downloadPdf(readingFile.file.url, readingFile.file.name.replace(/\.pdf$/i, ""))}
          onExpand={() => void placeFolderPdf(readingFile.file)} expandLabel={tr("Put on the board")} />
      )}
      {insideMapEl?.siteMap && (
        <SiteMapDialog el={insideMapEl} onClose={() => setInsideMap(null)}
          onApply={async (view) => { await applySiteView(insideMapEl, view); setInsideMap(null); }} />
      )}
      {gifFrom && <GifDialog source={gifFrom.source} maxBytes={FILE_MAX_BYTES} onAdd={addGif} onClose={() => setGifFrom(null)} />}
      {croppingEl && (
        <CropDialog el={croppingEl} onClose={() => setCropping(null)}
          onApply={(c, trim) => {
            const patch = applyCrop(croppingEl, c) as Partial<BoardElement>;
            api.update(croppingEl.id, croppingEl.type === "video" ? { ...patch, trim } as Partial<BoardElement> : patch);
            setCropping(null);
          }} />
      )}
      {playingVideo && (
        <div className="m-scrim fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4" onClick={() => setPlayingVideo(null)}>
          <div className="w-full max-w-5xl space-y-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-white">
              <span className="truncate font-medium">{playingVideo.name || tr("Video")}</span>
              <button className="btn-ghost text-white hover:bg-white/10" onClick={() => setPlayingVideo(null)}><X size={16} /></button>
            </div>
            <VideoPlayer el={playingVideo} canEdit={canEdit} />
          </div>
        </div>
      )}

      {scaleDialog && (
        <ScaleDialog lengthPx={scaleDialog.lengthPx} plan={scaleDialog.plan} unit={unit} onClose={() => setScaleDialog(null)}
          onSavePlan={(pl, mpp) => { api.update(pl.id, { scale: { metersPerPx: mpp, refWidth: pl.width } } as Partial<BoardElement>); setToast(tr("Scale saved for this plan")); }}
          onSaveBoard={(mpp) => { api.setSession("boardScale", { metersPerPx: mpp }); setToast(tr("Scale saved for the board")); }} />
      )}

      {shareOpen && p.sharing && (
        <ShareDialog boardId={p.boardId} initial={p.sharing} teams={p.teams} canManage={p.canManage} onClose={() => setShareOpen(false)} />
      )}
    </div>
  );
}

/** Counts a plug-in being opened, for the site's usage stats (only which plug-in, by whom, when). Fire and forget. */
function countPluginOpen(id: PluginId) {
  try {
    void fetch("/api/usage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: `plugin.${id}` }), keepalive: true }).catch(() => {});
  } catch { /* never mind */ }
}

function dedupePeers<T extends { name: string; color: string }>(peers: T[]) {
  const seen = new Set<string>();
  return peers.filter((x) => { const k = x.name + x.color; if (seen.has(k)) return false; seen.add(k); return true; });
}

const EXT_TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", pdf: "application/pdf",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime", ogv: "video/ogg",
};
function mediaTypeFromName(name: string) {
  return EXT_TYPES[name.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
}
/** "1:05" or "1:02:03". */
function formatDuration(sec: number) {
  const s = Math.round(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}
/** Files on their way up, shown where they will land (board coordinates, centered there). `w`/`h`: a single picture's size on the board, once read. */
type DropPod = { id: string; x: number; y: number; dx: number; dy: number; w?: number; h?: number; preview?: string; total: number; done: number; leaving?: boolean };

/** First piece of an upload; the server says the size of the rest (see the board's assets route). */
const UPLOAD_PIECE = 4 * 1024 * 1024;
/** Largest file the board stores (no object storage on this deployment). */
const DEFAULT_FILE_MAX_BYTES = 25 * 1024 * 1024;
/** How a file goes on the board: a picture, PDF pages, a video player, a 3D model to turn, or a file card to download. */
function kindOf(f: File): "image" | "pdf" | "video" | "model" | "file" {
  // 3D models go by their name: browsers give most of them no type at all.
  if (modelFormatOf(f.name)) return "model";
  const t = f.type || mediaTypeFromName(f.name);
  if (t === "application/pdf") return "pdf";
  if (["image/png", "image/jpeg", "image/gif", "image/webp"].includes(t)) return "image";
  if (["video/mp4", "video/webm", "video/quicktime", "video/ogg"].includes(t)) return "video";
  return "file";
}
/** A picture in a format the board doesn't keep, redrawn as PNG; null when the browser can't read it. */
async function toPng(f: File): Promise<File | null> {
  const url = URL.createObjectURL(f);
  try {
    const img = new window.Image();
    await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = url; });
    const w = img.naturalWidth || 800, h = img.naturalHeight || 600;
    const k = Math.min(1, 4000 / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    return blob ? new File([blob], (f.name || "picture").replace(/\.[^.]+$/, "") + ".png", { type: "image/png" }) : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
const TYPE_EXT: Record<string, string> = Object.fromEntries(Object.entries(EXT_TYPES).map(([e, t]) => [t, e]));
Object.assign(TYPE_EXT, { "image/jpeg": "jpg", "video/mp4": "mp4", "image/svg+xml": "svg" });
/** Adds an extension from the file type when the name has none (Miro titles often don't). */
function withExtension(name: string, type: string) {
  const ext = TYPE_EXT[type];
  return !ext || /\.[a-z0-9]{1,5}$/i.test(name) ? name : `${name}.${ext}`;
}
function fileLabel(name: string, type: string) {
  const ext = name.match(/\.([a-z0-9]{1,5})$/i)?.[1];
  return ext ? ext.toUpperCase() : type ? type.split("/").pop()!.toUpperCase().slice(0, 12) : tr("File");
}
function formatBytes(n: number) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}
/** Natural size of an uploaded video (16:9 if the browser can't read it). */
function videoSize(url: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const done = (w: number, h: number) => { v.removeAttribute("src"); v.load(); resolve({ w, h }); };
    const timer = setTimeout(() => done(640, 360), 8000);
    v.preload = "metadata";
    v.onloadedmetadata = () => { clearTimeout(timer); done(v.videoWidth || 640, v.videoHeight || 360); };
    v.onerror = () => { clearTimeout(timer); done(640, 360); };
    v.src = url;
  });
}

const CONNECTOR_STYLES: [ConnectorStyle, string, string][] = [
  ["straight", "Straight connector", "M4 18 L18 4"],
  ["curved", "Curved connector", "M4 18 C12 18 10 4 18 4"],
  ["elbow", "Angled connector", "M4 18 L11 18 L11 4 L18 4"],
];

const SHAPE_HINT: Partial<Record<Tool, string>> = {
  rect: "a rectangle", ellipse: "an ellipse", diamond: "a diamond", shape: "the shape", frame: "a frame", table: "the table",
};
const WHEEL_LABEL: Record<WheelMode, string> = {
  auto: "mouse wheel zooms, trackpad scrolls",
  zoom: "always zooms",
  pan: "always scrolls (hold Ctrl or ⌘ to zoom)",
};

/** Deep-copies Yjs XML content (a document's body) into an empty, already attached parent. */
function copyXml(from: Y.XmlFragment | Y.XmlElement, to: Y.XmlFragment | Y.XmlElement) {
  from.toArray().forEach((node, i) => {
    if (node instanceof Y.XmlText) {
      const t = new Y.XmlText();
      to.insert(i, [t]);
      t.applyDelta(node.toDelta());
    } else if (node instanceof Y.XmlElement) {
      const el = new Y.XmlElement(node.nodeName);
      to.insert(i, [el]);
      for (const [k, v] of Object.entries(node.getAttributes())) el.setAttribute(k, v as string);
      copyXml(node, el);
    }
  });
}

/** True below Tailwind's `sm` breakpoint, where the board switches to its phone layout. */
function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639.98px)");
    const upd = () => setPhone(mq.matches);
    upd();
    mq.addEventListener("change", upd);
    return () => mq.removeEventListener("change", upd);
  }, []);
  return phone;
}

/**
 * The item a board link opened this board on (`?at=<id>`, see boardLinks.ts), taken out of the address so reloading later opens
 * the board as usual. Null when there is none.
 */
function landingItem(): string | null {
  if (typeof window === "undefined") return null;
  const u = new URL(window.location.href);
  const at = u.searchParams.get("at");
  if (!at) return null;
  u.searchParams.delete("at");
  try { window.history.replaceState(window.history.state, "", `${u.pathname}${u.search}${u.hash}`); } catch { /* keep it */ }
  return isBoardId(at) ? at : null;
}
