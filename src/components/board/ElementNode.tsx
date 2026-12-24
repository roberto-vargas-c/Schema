"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import Konva from "konva";
import { trimRange } from "./VideoTrim";
import { loadGif, type GifFrames } from "./gif";
import { gifFrameNow, playGif } from "./gifClock";
import { loadImage, loadStill, loadThumb, peekImage, peekThumb, storeStill, type Picture } from "./imageCache";
import { isKeystoneEmbed } from "./embeds";
import { GOOGLE_HEADER, GOOGLE_ICONS, GOOGLE_KINDS, googlePreviewUrl } from "@/lib/board/googleFiles";
import { PenStroke } from "./PenStroke";
import { stickerUrl } from "@/lib/board/stickers";
import { HIGHLIGHT_OPACITY, TEXT_BASELINE, TEXT_LINE, markSegs, segsPath, type PdfMark } from "@/lib/board/pdfEdit";
import { Group, Rect, Text, Ellipse, Line, Image as KImage, Path, Label as KLabel, Tag } from "react-konva";
import type {
  BoardElement, CalendarElement, CardElement, EmbedElement, FolderElement, GenElement, GenPicture, FolderFile, ImageElement, VideoElement, ModelElement, StickerElement, DocElement, WallElement, MeasureElement, PenElement, ShapeElement, SymbolElement, TableElement, TopicElement,
} from "@/lib/board/types";
import { drawnPaint, tableGrid, tableLook } from "@/lib/board/table";
import { cellStyle } from "@/lib/board/tableCells";
import { shownCells } from "@/lib/board/tableFormulas";
import { FRAME_TITLE_SIZE, fontFamily, fontStyleOf, frameTitleScale, frameTitleX, textAlignOf, textDecorationOf, textValignOf, type Movie, type MovieRating } from "@/lib/board/types";
import { movieCardLayout, ratingChips } from "@/lib/movieLinks";
import { SHAPE_BY_ID } from "@/lib/board/shapes";
import { darkInk, SURFACE } from "@/lib/board/darkMode";
import { EMBED_HEADER, EMBED_STOP_ROOM, isClaudeArtifactLink } from "@/lib/board/htmlEmbed";
import { cloudPath, polygonCentroid, SYMBOL_BY_ID } from "@/lib/board/arch";
import { bands, cells, dayChipHeight, dayNumberBand, dayNumberSize, periodLabel, today as todayOf, weekdayNames, type DueChip, type GoogleEvent } from "@/lib/board/calendar";
import { folderSummary, isLight, kindOfFile, KIND_COLOR, extOf, shade } from "@/lib/board/folder";
import { genBusy, genLayout, shownPicture } from "@/lib/board/gen";
import { modelCaption } from "@/lib/board/models";
import { tr, trn } from "@/lib/i18n";
import { BOARD_LINK_BAR, boardLinkLabel } from "@/lib/board/boardLinks";
import { useLinkedBoard } from "./boardLinkCards";
import { CALL_CARD_ACCENT, callCardLayout, type CallCardPerson, type CallRoom } from "@/lib/board/callCard";
import { stickyAuthorLabel } from "./stickyAuthor";

function useImage(src: string) {
  const [img, setImg] = useState<HTMLImageElement | null>(() => (src ? peekImage(src) : null));
  useEffect(() => {
    if (!src) { setImg(null); return; }
    const hit = peekImage(src);
    if (hit) { setImg(hit); return; }
    let alive = true;
    loadImage(src).then((i) => { if (alive && i) setImg(i); });
    return () => { alive = false; };
  }, [src]);
  return img;
}

/** A picture's small preview (see imageCache); "" loads nothing. */
function useThumb(src: string) {
  const [t, setT] = useState<Picture | null>(() => (src ? peekThumb(src) : null));
  useEffect(() => {
    if (!src) { setT(null); return; }
    const hit = peekThumb(src);
    if (hit) { setT(hit); return; }
    let alive = true;
    loadThumb(src).then((i) => { if (alive && i) setT(i); });
    return () => { alive = false; };
  }, [src]);
  return t;
}

/** A GIF's stored still (its first frame, small), shown while the GIF itself downloads and decodes; "" loads nothing. */
function useStill(src: string) {
  const [t, setT] = useState<Picture | null>(() => (src ? peekThumb(src) : null));
  useEffect(() => {
    if (!src) { setT(null); return; }
    const hit = peekThumb(src);
    if (hit) { setT(hit); return; }
    let alive = true;
    loadStill(src).then((i) => { if (alive && i) setT(i); });
    return () => { alive = false; };
  }, [src]);
  return t;
}

/**
 * Current frame of an animated GIF, advancing on its own timing; null until decoded. `failed` once it turns out it can't be
 * played (one frame, or not a GIF after all), so the picture is shown as a plain image instead.
 */
function useGifFrame(src: string, enabled: boolean, nodeRef: React.RefObject<Konva.Image | null>) {
  const [gif, setGif] = useState<GifFrames | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setGif(null); setFailed(false);
    if (!enabled) return;
    let alive = true;
    loadGif(src).then((g) => {
      if (!alive) return;
      if (g) setGif(g); else setFailed(true);
      // A GIF added before stills were stored gets one now, so the next visit shows something at once.
      if (g) loadStill(src).then((t) => { if (!t) storeStill(src, g.frames[0]); });
    });
    return () => { alive = false; };
  }, [src, enabled]);
  // The board's GIF clock puts each next frame on the node itself: no render here, and only the GIF's patch is redrawn.
  useEffect(() => (gif ? playGif(nodeRef, gif) : undefined), [gif, nodeRef]);
  return { frame: gif ? gifFrameNow(gif) : null, failed };
}

/**
 * Tracing paper: a filter that keeps a drawing's lines and drops its paper. Each pixel takes the tint color, and the darker it
 * was, the more opaque it stays, so white paper turns see-through and two tinted plans can be laid over each other.
 */
function lineTintFilter(hex: string) {
  const v = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  const r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
  return (data: ImageData) => {
    const d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      const ink = 1 - (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      d[i] = r; d[i + 1] = g; d[i + 2] = b;
      d[i + 3] = Math.round(d[i + 3] * Math.min(1, Math.max(0, (ink - 0.06) * 1.6)));
    }
  };
}

/** `small`: the picture is drawn small enough on screen that its preview has all the pixels needed. */
function ImageShape({ el, small }: { el: ImageElement; small: boolean }) {
  const animated = !!el.animated;
  const preview = small && !animated;
  const ref = useRef<Konva.Image>(null);
  // A GIF is downloaded once, by its player, and shows its still until the first frame is decoded. The file is loaded as a
  // plain image only when it can't be played.
  const { frame, failed } = useGifFrame(el.src, animated, ref);
  const stillPic = useStill(animated ? el.src : "");
  const full = useImage(preview || (animated && !failed) ? "" : el.src);
  const thumb = useThumb(preview ? el.src : "");
  // While one loads, show the other if it's at hand (a blurry picture beats an empty box).
  const img: Picture | null = animated ? full ?? stillPic ?? peekImage(el.src)
    : preview ? thumb ?? peekImage(el.src) : full ?? peekThumb(el.src);
  const tint = animated ? undefined : el.tint;
  const filters = useMemo(() => (tint ? [lineTintFilter(tint)] : []), [tint]);
  const c = el.crop;
  // Filters work on a cached bitmap: cache it at the picture's own resolution so the lines stay sharp when zoomed in.
  useEffect(() => {
    const node = ref.current;
    if (!node || !img) return;
    if (!tint) { node.clearCache(); node.getLayer()?.batchDraw(); return; }
    const natural = img.width * (c?.width ?? 1);
    try {
      node.cache({ pixelRatio: Math.min(4, Math.max(1, natural / Math.max(1, el.width))) });
    } catch { node.clearCache(); } // a picture from another site can't be read back
    node.getLayer()?.batchDraw();
  }, [img, tint, el.width, el.height, c?.x, c?.y, c?.width, c?.height, el.flipX, el.flipY]);
  const source = frame ?? img;
  if (!source) return <Rect width={el.width} height={el.height} fill="#f1f5f9" stroke="#cbd5e1" dash={[6, 6]} />;
  const crop = c ? { x: c.x * source.width, y: c.y * source.height, width: c.width * source.width, height: c.height * source.height } : undefined;
  return (
    <KImage ref={ref} image={source} crop={crop} width={el.width} height={el.height} filters={filters}
      scaleX={el.flipX ? -1 : 1} scaleY={el.flipY ? -1 : 1} x={el.flipX ? el.width : 0} y={el.flipY ? el.height : 0} />
  );
}

/** What was drawn on a PDF page in the PDF editor, over the page's picture: it follows the picture's size, crop and mirroring. */
function PdfMarks({ el, marks, widthPt }: { el: ImageElement; marks: PdfMark[]; widthPt: number }) {
  const c = el.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  // Board units per point, for the whole page (of which a crop shows a part).
  const k = el.width / c.width / Math.max(1, widthPt);
  const heightPt = el.height / c.height / k;
  return (
    <Group listening={false} clipX={0} clipY={0} clipWidth={el.width} clipHeight={el.height}>
      <Group x={el.flipX ? el.width : 0} y={el.flipY ? el.height : 0} scaleX={el.flipX ? -1 : 1} scaleY={el.flipY ? -1 : 1}>
        <Group x={-c.x * widthPt * k} y={-c.y * heightPt * k} scaleX={k} scaleY={k}>
          {marks.map((m) => {
            if (m.kind === "text") {
              return <Text key={m.id} x={m.x} y={m.y + m.size * (TEXT_BASELINE - 0.86)} text={m.text} fontSize={m.size} lineHeight={TEXT_LINE} fill={m.color}
                fontFamily="Helvetica, Arial, sans-serif" wrap="none" perfectDrawEnabled={false} />;
            }
            const segs = markSegs(m), hl = m.kind === "pen" && m.hl;
            return (
              <Group key={m.id} globalCompositeOperation={hl ? "multiply" : undefined} opacity={hl ? HIGHLIGHT_OPACITY : 1}>
                <Path data={segsPath(segs.stroke)} stroke={m.color} strokeWidth={m.size} lineJoin="round" lineCap={hl ? "butt" : "round"} perfectDrawEnabled={false} />
                {segs.fill && <Path data={segsPath(segs.fill)} fill={m.color} />}
              </Group>
            );
          })}
        </Group>
      </Group>
    </Group>
  );
}

/** One sheet peeking out of a folder: a picture's preview when it is one, else a page with its file type. */
function FolderSheet({ file, x, y, width, height, rotation, paper, line }: {
  file?: FolderFile; x: number; y: number; width: number; height: number; rotation: number; paper: string; line: string;
}) {
  const kind = file ? kindOfFile(file) : "file";
  const pic = useThumb(file && kind === "image" ? file.url : "");
  const pad = 6;
  let crop: { x: number; y: number; width: number; height: number } | undefined;
  if (pic) {
    // Cover the sheet, cut from the middle of the picture.
    const iw = pic.width, ih = pic.height, w = width - pad * 2, h = height - pad * 2;
    const k = Math.max(w / iw, h / ih);
    const cw = w / k, ch = h / k;
    crop = { x: (iw - cw) / 2, y: (ih - ch) / 2, width: cw, height: ch };
  }
  const ext = file ? (extOf(file.name) || kind).toUpperCase().slice(0, 4) : "";
  return (
    <Group x={x} y={y} rotation={rotation} listening={false}>
      <Rect width={width} height={height} fill={paper} cornerRadius={4} stroke={line} strokeWidth={1}
        shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.12} shadowBlur={6} shadowOffsetY={1} />
      {pic ? (
        <KImage image={pic} crop={crop} x={pad} y={pad} width={width - pad * 2} height={height - pad * 2} cornerRadius={2} />
      ) : (
        <>
          {file && <Rect x={pad + 2} y={pad + 2} width={30} height={14} cornerRadius={3} fill={KIND_COLOR[kind]} />}
          {file && <Text x={pad + 2} y={pad + 5} width={30} text={ext} align="center" fontSize={8.5} fontStyle="700" fill="#fff" />}
          {[0, 1, 2, 3].map((i) => (
            <Rect key={i} x={pad + 2} y={pad + 24 + i * 9} width={(width - pad * 2 - 4) * (i === 3 ? 0.55 : 1)} height={3} cornerRadius={1.5} fill={line} />
          ))}
        </>
      )}
    </Group>
  );
}

/** A folder: back with a tab, the first files peeking out as sheets, and a front with its name and what's inside. */
function FolderShape({ el, dark }: { el: FolderElement; dark: boolean }) {
  const w = el.width, h = el.height, r = Math.min(12, w * 0.05, h * 0.06);
  const color = el.fill || "#f2b84b";
  const tabH = Math.max(12, Math.min(22, h * 0.1)), tabW = Math.min(w * 0.42, 150);
  const front = Math.max(tabH + 26, h * 0.34);
  const files = el.files ?? [];
  // Pictures make the best sheets; then the most recent other files.
  const sheets = [...files.filter((f) => kindOfFile(f) === "image"), ...files.filter((f) => kindOfFile(f) !== "image").reverse()].slice(0, 3);
  const ink = isLight(color) ? "#1f2937" : "#ffffff";
  const sub = isLight(color) ? "rgba(31,41,55,0.72)" : "rgba(255,255,255,0.82)";
  const paper = dark ? "#e8edf3" : "#ffffff", line = dark ? "#c5ced9" : "#e2e8f0";
  const back = `M${r} 0 H${tabW - tabH * 0.6} Q${tabW - tabH * 0.25} 0 ${tabW} ${tabH * 0.6} L${tabW + tabH * 0.4} ${tabH} H${w - r} Q${w} ${tabH} ${w} ${tabH + r} `
    + `V${h - r} Q${w} ${h} ${w - r} ${h} H${r} Q0 ${h} 0 ${h - r} V${r} Q0 0 ${r} 0 Z`;
  const fr = `M0 ${front + r} Q0 ${front} ${r} ${front} H${w - r} Q${w} ${front} ${w} ${front + r} V${h - r} Q${w} ${h} ${w - r} ${h} H${r} Q0 ${h} 0 ${h - r} Z`;
  // Sheets: fanned a little, the most recent in front.
  const sw = Math.min(w * 0.36, (front - tabH) * 1.6 + 40), sh = Math.max(40, (h - tabH) * 0.62);
  const slots = [{ dx: -0.25, rot: -6 }, { dx: 0.25, rot: 5 }, { dx: 0, rot: -1 }];
  const titleSize = Math.max(12, Math.min(20, w * 0.07));
  return (
    <>
      <Path data={back} fill={shade(color, -0.16)} shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={dark ? 0.4 : 0.18} shadowBlur={16} shadowOffsetY={6} />
      {sheets.map((f, i) => {
        const s = sheets.length === 1 ? slots[2] : sheets.length === 2 ? slots[i] : slots[i];
        return <FolderSheet key={f.id} file={f} x={w / 2 + s.dx * w - sw / 2} y={tabH + 10 + (i === 2 ? 4 : 0)} width={sw} height={sh}
          rotation={s.rot} paper={paper} line={line} />;
      })}
      {!files.length && <FolderSheet x={w / 2 - sw / 2} y={tabH + 12} width={sw} height={sh} rotation={-2} paper={paper} line={line} />}
      <Path data={fr} fillLinearGradientStartPoint={{ x: 0, y: front }} fillLinearGradientEndPoint={{ x: 0, y: h }}
        fillLinearGradientColorStops={[0, shade(color, 0.14), 1, color]} shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.14} shadowBlur={8} shadowOffsetY={-2} />
      <Line points={[r, front + 1, w - r, front + 1]} stroke="#ffffff" strokeWidth={1.5} opacity={0.45} listening={false} />
      <Text x={18} y={h - titleSize * 1.25 - 34} width={w - 36} text={el.title || tr("Folder")} fontSize={titleSize} fontStyle="700" fill={el.textColor ?? ink}
        wrap="none" ellipsis listening={false} fontFamily={fontFamily()} />
      <Text x={18} y={h - 30} width={w - 36} text={files.length ? folderSummary(el) : tr("Empty folder")} fontSize={12.5} fill={sub}
        wrap="none" ellipsis listening={false} fontFamily={fontFamily()} />
    </>
  );
}

/** A calendar: its title band, the weekday names, and a box per day with its number, today ringed, and task cards due. */
function CalendarShape({ el, dark, due, gevents }: { el: CalendarElement; dark: boolean; due?: Map<string, DueChip[]>; gevents?: Map<string, GoogleEvent[]> }) {
  const P = dark ? SURFACE.dark : SURFACE.light;
  const accent = dark ? "#2dd4bf" : "#0f8573";
  // Its own words (the month, the day numbers) take the color chosen for it; what sits on its days keeps its own.
  const ink = el.textColor ?? P.ink;
  const { head, names } = bands(el);
  const days = cells(el);
  const now = todayOf();
  const first = days[0];
  // Every size follows the calendar's: a calendar drawn large has large words, as if the whole of it were scaled.
  const numSize = first ? dayNumberSize(first) : 14;
  const chipH = first ? dayChipHeight(first) : 18;
  // Gaps, corners and the bar at a chip's start, in proportion to the chip (22 on a new calendar).
  const u = chipH / 22;
  // Its lines thicken with it too, or a large calendar seen from afar would lose its grid.
  const line = Math.max(1, u);
  const titleSize = head * 0.42;
  const order = el.weekStart === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];
  const cw = el.width / 7;
  const weekend = dark ? "#202834" : "#f8fafc";
  return (
    <>
      <Rect width={el.width} height={el.height} fill={P.paper} stroke={P.rule} strokeWidth={1.5 * line} cornerRadius={10 * line}
        shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={dark ? 0.35 : 0.08} shadowBlur={14 * line} shadowOffsetY={4 * line} />
      <Text x={head * 0.4} y={0} height={head} verticalAlign="middle" text={periodLabel(el)} fontSize={titleSize} fontStyle="700" fill={ink}
        listening={false} fontFamily={fontFamily()} />
      {el.title && (
        <Text x={el.width / 2} y={0} width={el.width / 2 - head * 0.4} height={head} align="right" verticalAlign="middle" text={el.title}
          fontSize={titleSize * 0.7} fill={P.muted} wrap="none" ellipsis listening={false} fontFamily={fontFamily()} />
      )}
      {order.map((wd, i) => (
        <Text key={wd} x={i * cw} y={head} width={cw} height={names} align="center" verticalAlign="middle"
          text={(cw > 110 ? weekdayNames()[wd].slice(0, 3) : weekdayNames()[wd].slice(0, 1)).toUpperCase()}
          fontSize={names * 0.42} fontStyle="600" letterSpacing={names * 0.015} fill={P.faint} listening={false} />
      ))}
      {days.map((c) => {
        const wd = new Date(`${c.day}T12:00:00Z`).getUTCDay();
        const isToday = c.day === now;
        // Google events first (all-day, then by time), then task cards due.
        const gcolor = dark ? "#7aa7f7" : "#1a73e8";
        const list: { key: string; text: string; color: string; bg: string; done: boolean }[] = [
          ...(gevents?.get(c.day) ?? []).map((g) => {
            // Each Google calendar in its own color.
            const col = /^#[0-9a-f]{6}$/i.test(g.color ?? "") ? (dark ? darkInk(g.color!) : g.color!) : gcolor;
            return { key: `g:${g.id}`, text: g.time ? `${g.time} ${g.title}` : g.title, color: col, bg: `${col}${dark ? "2e" : "24"}`, done: false };
          }),
          ...(c.inMonth ? due?.get(c.day) ?? [] : []).map((d) => {
            const st = CARD_STATUS[d.status] ?? CARD_STATUS.todo;
            const color = dark ? darkInk(st.color) : st.color;
            return { key: d.id, text: d.text, color, bg: dark ? `${color}2e` : st.bg, done: d.done };
          }),
        ];
        const band = dayNumberBand(c);
        const gap = 3 * u;
        const maxChips = Math.max(0, Math.floor((c.height - band - 6 * u) / (chipH + gap)));
        const shown = list.length > maxChips ? list.slice(0, Math.max(0, maxChips - 1)) : list;
        const more = list.length - shown.length;
        const num = String(Number(c.day.slice(8)));
        return (
          <Group key={c.day} x={c.x} y={c.y} listening={false}>
            {(wd === 0 || wd === 6 || !c.inMonth) && <Rect width={c.width} height={c.height} fill={c.inMonth ? weekend : dark ? "#181e27" : "#f1f5f9"} />}
            <Rect width={c.width} height={c.height} stroke={P.line} strokeWidth={line} />
            {isToday && (
              <Rect x={band * 0.12} y={band * 0.12} width={numSize * (num.length > 1 ? 1.9 : 1.6)} height={numSize * 1.5} cornerRadius={numSize * 0.75} fill={accent} />
            )}
            <Text x={band * 0.12} y={band * 0.12} width={numSize * (num.length > 1 ? 1.9 : 1.6)} height={numSize * 1.5} align="center" verticalAlign="middle"
              text={num} fontSize={numSize} fontStyle={isToday ? "700" : "600"}
              fill={isToday ? "#ffffff" : c.inMonth ? ink : P.faint} />
            {shown.map((d, i) => (
              <Group key={d.key} x={4 * u} y={band + 2 * u + i * (chipH + gap)}>
                <Rect width={c.width - 8 * u} height={chipH} cornerRadius={4 * u} fill={d.bg} />
                <Rect width={3 * u} height={chipH} cornerRadius={[4 * u, 0, 0, 4 * u]} fill={d.color} />
                <Text x={7 * u} width={c.width - 18 * u} height={chipH} verticalAlign="middle" text={d.text} fontSize={chipH * 0.6}
                  fill={P.ink} wrap="none" ellipsis textDecoration={d.done ? "line-through" : ""} />
              </Group>
            ))}
            {more > 0 && (
              <Text x={7 * u} y={band + 2 * u + shown.length * (chipH + gap)} height={chipH} verticalAlign="middle" text={tr("+{more} more", { more })}
                fontSize={chipH * 0.58} fill={P.muted} />
            )}
          </Group>
        );
      })}
    </>
  );
}

const EMOJI_FONT = "'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif";
let emojiMeasure: CanvasRenderingContext2D | null = null;
/** Width of an emoji drawn at 100px. Fonts differ a lot: Segoe UI Emoji (Windows) is about 137px wide, Noto about 117px. */
function emojiWidthAt100(emoji: string) {
  emojiMeasure ??= document.createElement("canvas").getContext("2d");
  if (!emojiMeasure) return 100;
  emojiMeasure.font = `100px ${EMOJI_FONT}`;
  return emojiMeasure.measureText(emoji).width || 100;
}

/** A big emoji, sized to fit its box. Konva drops a line that is wider than the text box, so the font size must keep the emoji inside it. */
function EmojiSticker({ el, emoji }: { el: StickerElement; emoji: string }) {
  const w100 = useMemo(() => emojiWidthAt100(emoji), [emoji]);
  const fs = Math.min(Math.min(el.width, el.height) * 0.8, (el.width * 0.98 * 100) / w100);
  return (
    <>
      <Rect width={el.width} height={el.height} fill="rgba(0,0,0,0)" />
      <Text text={emoji} width={el.width} height={el.height} fontSize={fs} lineHeight={1} wrap="none" align="center" verticalAlign="middle"
        fontFamily={EMOJI_FONT} fill="#111827" listening={false} />
    </>
  );
}

function StickerShape({ el }: { el: StickerElement }) {
  const img = useImage(el.sticker ? stickerUrl(el.sticker) ?? "" : "");
  if (el.emoji) return <EmojiSticker el={el} emoji={el.emoji} />;
  return img ? <KImage image={img} width={el.width} height={el.height} /> : <Rect width={el.width} height={el.height} fill="rgba(0,0,0,0)" />;
}

/** Uploaded video: shows its first frame (of the trimmed part), plays in place from the button (each viewer on their own). */
function VideoShape({ el }: { el: VideoElement }) {
  const imgRef = useRef<Konva.Image>(null);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const trimStart = el.trim?.start ?? 0, trimEnd = el.trim?.end;
  useEffect(() => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.playsInline = true;
    v.src = `${el.src}#t=${trimStart || 0.1}`;
    const redraw = () => imgRef.current?.getLayer()?.batchDraw();
    v.onloadeddata = () => { setVideo(v); redraw(); };
    v.onseeked = redraw;
    v.onended = () => setPlaying(false);
    v.onpause = () => setPlaying(false);
    v.onplay = () => setPlaying(true);
    return () => { v.pause(); v.removeAttribute("src"); v.load(); };
  }, [el.src, trimStart]);
  useEffect(() => {
    if (!playing || !video) return;
    const layer = imgRef.current?.getLayer();
    let last = 0;
    const anim = new Konva.Animation((f) => {
      const { start, end } = trimRange(el, video.duration);
      // Stop at the end of the kept part and go back to its first frame, ready to play again.
      if (video.currentTime >= end - 0.02) { video.pause(); video.currentTime = start; setProgress(0); return; }
      if (f && f.time - last > 250) { last = f.time; setProgress(end > start ? (video.currentTime - start) / (end - start) : 0); }
    }, layer);
    anim.start();
    return () => { anim.stop(); };
  }, [playing, video, trimStart, trimEnd]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (e: Konva.KonvaEventObject<Event>) => {
    e.cancelBubble = true;
    if (!video) return;
    if (video.paused) {
      const { start, end } = trimRange(el, video.duration);
      if (video.currentTime < start || video.currentTime >= end - 0.05) video.currentTime = start;
      video.play().catch(() => {});
    } else video.pause();
  };
  const r = Math.max(14, Math.min(34, Math.min(el.width, el.height) / 6));
  const c = el.crop;
  return (
    <>
      <Rect width={el.width} height={el.height} fill="#0f172a" cornerRadius={4} />
      {video && <KImage ref={imgRef} image={video} width={el.width} height={el.height} crop={c && video.videoWidth ? {
        x: c.x * video.videoWidth, y: c.y * video.videoHeight, width: c.width * video.videoWidth, height: c.height * video.videoHeight } : undefined} />}
      {!video && <Text text={el.name ?? tr("Video")} width={el.width} height={el.height} align="center" verticalAlign="middle" fill="#94a3b8" fontSize={14} listening={false} />}
      <Group x={el.width / 2} y={el.height / 2} opacity={playing ? 0 : 0.92} onClick={toggle} onTap={toggle} name="video-play">
        <Ellipse radiusX={r} radiusY={r} fill="rgba(15,23,42,0.65)" stroke="white" strokeWidth={2} />
        {playing
          ? <><Rect x={-r * 0.32} y={-r * 0.4} width={r * 0.22} height={r * 0.8} fill="white" /><Rect x={r * 0.1} y={-r * 0.4} width={r * 0.22} height={r * 0.8} fill="white" /></>
          : <Line points={[-r * 0.3, -r * 0.45, r * 0.5, 0, -r * 0.3, r * 0.45]} closed fill="white" />}
      </Group>
      {playing && <Rect x={0} y={el.height - 4} width={el.width * progress} height={4} fill="#14b8a6" listening={false} />}
      {/* While playing, a click anywhere on the video pauses it. */}
      {playing && <Rect width={el.width} height={el.height} fill="rgba(0,0,0,0)" onClick={toggle} onTap={toggle} />}
    </>
  );
}

/**
 * A 3D model as it sits on the board: its picture (taken when it was added, or when someone set a new cover), its name and
 * a button that opens it to turn it. The model file itself is only downloaded when it is opened.
 */
function ModelShape({ el, small, P, onOpen }: { el: ModelElement; small: boolean; P: typeof SURFACE.light; onOpen: () => void }) {
  const full = useImage(small || !el.poster ? "" : el.poster);
  const thumb = useThumb(small && el.poster ? el.poster : "");
  const pic: Picture | null = el.poster ? (small ? thumb ?? peekImage(el.poster) : full ?? peekThumb(el.poster)) : null;
  const w = el.width, h = el.height;
  const u = Math.max(9, Math.min(15, Math.min(w, h) * 0.045));
  const bar = u * 2.3;
  const area = { w, h: Math.max(1, h - bar) };
  let img: { x: number; y: number; width: number; height: number } | null = null;
  if (pic) {
    // The whole picture, as large as it fits above the caption.
    const k = Math.min(area.w / pic.width, area.h / pic.height);
    img = { width: pic.width * k, height: pic.height * k, x: (area.w - pic.width * k) / 2, y: (area.h - pic.height * k) / 2 };
  }
  const r = Math.max(11, Math.min(20, Math.min(w, h) * 0.07));
  const open = (e: Konva.KonvaEventObject<Event>) => { e.cancelBubble = true; onOpen(); };
  return (
    <>
      {/* A soft grey ground rather than paper white: white massing models are the common case, and need something to stand on. */}
      <Rect width={w} height={h} fill={P === SURFACE.dark ? "#171d26" : "#eef1f5"} stroke={P.rule} strokeWidth={1} cornerRadius={8}
        shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.08} shadowBlur={10} shadowOffsetY={3} />
      {pic && img
        ? <KImage image={pic} {...img} listening={false} />
        : <Text text="⬢" width={w} height={area.h} align="center" verticalAlign="middle" fontSize={Math.min(w, area.h) * 0.3} fill={P.line} listening={false} />}
      <Rect y={h - bar} width={w} height={bar} fill={P.header} cornerRadius={[0, 0, 8, 8]} listening={false} />
      <Text x={u * 0.8} y={h - bar} width={Math.max(0, w * 0.62 - u)} height={bar} verticalAlign="middle" text={el.name || tr("3D model")} fontSize={u} fontStyle="600"
        fill={el.textColor ?? P.ink} wrap="none" ellipsis listening={false} />
      <Text x={w * 0.62} y={h - bar} width={Math.max(0, w * 0.38 - u * 0.8)} height={bar} verticalAlign="middle" align="right" text={modelCaption(el.format, el.size)}
        fontSize={u * 0.85} fill={P.faint} wrap="none" ellipsis listening={false} />
      <Group x={w - r - u * 0.7} y={r + u * 0.7} onClick={open} onTap={open} name="model-open">
        <Ellipse radiusX={r} radiusY={r} fill="rgba(15,23,42,0.72)" stroke="white" strokeWidth={1.5} />
        <Text text="3D" x={-r} y={-r} width={r * 2} height={r * 2} align="center" verticalAlign="middle" fontSize={r * 0.78} fontStyle="700" fill="#ffffff" listening={false} />
      </Group>
    </>
  );
}

/** A shape's outline: its thickness and pattern (2, solid when not set). */
function outline(el: BoardElement) {
  const w = el.weight ?? 2;
  return {
    strokeWidth: w,
    strokeEnabled: w > 0 && el.stroke !== "transparent",
    dash: el.pattern === "dashed" ? [Math.max(4, w * 4), Math.max(3, w * 3)] : el.pattern === "dotted" ? [0.1, Math.max(3, w * 2.5)] : undefined,
    lineCap: el.pattern === "dotted" ? ("round" as const) : undefined,
  };
}

function textColorFor(fill: string) {
  if (!fill.startsWith("#") || fill.length !== 7) return "#111827";
  const r = parseInt(fill.slice(1, 3), 16), g = parseInt(fill.slice(3, 5), 16), b = parseInt(fill.slice(5, 7), 16);
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? "#111827" : "#ffffff";
}

let measurer: Konva.Text | null = null;
/** How tall a text item's words are drawn (see Label), which can be more than its stored height. */
export function labelHeight(el: BoardElement): number {
  const size = el.fontSize ?? 16;
  if (!el.text) return size * 1.25;
  measurer ??= new Konva.Text({ lineHeight: 1.25, wrap: "word" });
  measurer.setAttrs({ text: el.text, width: Math.max(1, el.width - 20), fontSize: size, fontFamily: fontFamily(el.font), fontStyle: fontStyleOf(el) });
  return measurer.height();
}

/** How tall `text` is drawn in an item's font at a width and a size; an empty text counts as one line. */
export function textHeight(el: BoardElement, text: string, width: number, fontSize: number, weight = "normal"): number {
  measurer ??= new Konva.Text({ lineHeight: 1.25, wrap: "word" });
  measurer.setAttrs({ text: text || " ", width: Math.max(1, width), fontSize, fontFamily: fontFamily(el.font), fontStyle: fontStyleOf(el, weight) });
  return measurer.height();
}

/** The room around a sticky note's words: 16 on a standard note, less on a small one so the words keep their space. */
export function stickyPad(el: { width: number; height: number }): number {
  return Math.min(16, Math.min(el.width, el.height) * 0.09);
}

/** A sticky note's font size after the note is resized by sx × sy: the words grow and shrink with the note. */
export function resizedStickyFont(el: BoardElement, sx: number, sy: number): number {
  return Math.max(4, Math.round((el.fontSize ?? 18) * Math.min(sx, sy)));
}

const fitCache = new Map<string, number>();
/**
 * The size a sticky note's words are drawn at: its font size, or smaller when the words would not fit the note, so
 * long text (typed, pasted or imported from Miro) shrinks to fit instead of being cut off.
 */
export function stickyFontSize(el: BoardElement, text = el.text ?? ""): number {
  const size = el.fontSize ?? 18;
  if (!text) return size;
  const pad = stickyPad(el);
  const w = Math.max(1, el.width - pad * 2), h = Math.max(1, el.height - pad * 2);
  const key = `${size}|${w.toFixed(1)}|${h.toFixed(1)}|${el.font ?? ""}${el.bold ? "|b" : ""}${el.italic ? "|i" : ""}|${text}`;
  const hit = fitCache.get(key);
  if (hit !== undefined) return hit;
  measurer ??= new Konva.Text({ lineHeight: 1.25, wrap: "word" });
  const fits = (fs: number) => {
    measurer!.setAttrs({ text, width: w, fontSize: fs, fontFamily: fontFamily(el.font), fontStyle: fontStyleOf(el) });
    return measurer!.height() <= h + 0.5;
  };
  let best = size;
  if (!fits(size)) {
    // Search down to a quarter of the size; below that the note is too full to read anyway and the end is cut off.
    let lo = size / 4, hi = size;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid; else hi = mid;
    }
    best = Math.floor(lo * 10) / 10;
  }
  if (fitCache.size > 2000) fitCache.clear();
  fitCache.set(key, best);
  return best;
}

/** The author's name on a sticky note, sized to the note and its words (see stickyAuthorLabel); null when there's no room. */
function authorLabel(el: BoardElement, name: string) {
  measurer ??= new Konva.Text({ lineHeight: 1.25, wrap: "word" });
  measurer.setAttrs({ text: name, width: undefined, fontSize: 100, fontFamily: fontFamily() });
  return stickyAuthorLabel(el, stickyFontSize(el), measurer.getTextWidth() / 100);
}

/** How wide the band above a frame that holds its title is (a guess from its length), never wider than the frame. */
export const frameTitleWidth = (el: BoardElement) => Math.min(el.width, Math.max(80, (el.text?.length ?? 5) * 9 + 24));

/** How many times bigger a frame's title is drawn at this zoom (see frameTitleScale), measured with the title's own words and font. */
export function frameTitleZoom(el: BoardElement, zoom: number) {
  if (zoom >= 1) return 1;
  measurer ??= new Konva.Text({ lineHeight: 1.25, wrap: "word" });
  measurer.setAttrs({ text: el.text || tr("Frame"), width: undefined, fontSize: FRAME_TITLE_SIZE, fontFamily: fontFamily(el.font), fontStyle: fontStyleOf(el, "600") });
  return frameTitleScale(zoom, el.width, measurer.getTextWidth());
}

export function Label({ el, editing }: { el: BoardElement; editing: boolean }) {
  if (editing || !el.text) return null;
  const sticky = el.type === "sticky";
  const pad = sticky ? stickyPad(el) : el.type === "diamond" ? el.width * 0.18 : 10;
  return (
    <Text
      name={sticky ? "label" : undefined}
      text={el.text}
      x={pad}
      y={el.type === "text" ? 0 : pad}
      width={Math.max(1, el.width - pad * 2)}
      height={el.type === "text" ? undefined : Math.max(1, el.height - pad * 2)}
      fontSize={sticky ? stickyFontSize(el) : el.fontSize ?? 16}
      fontFamily={fontFamily(el.font)}
      fontStyle={fontStyleOf(el)}
      textDecoration={textDecorationOf(el)}
      fill={el.type === "text" ? el.stroke : el.textColor ?? textColorFor(el.fill)}
      align={textAlignOf(el)}
      verticalAlign={textValignOf(el)}
      lineHeight={1.25}
      wrap="word"
      ellipsis={el.type !== "text"}
      listening={false}
    />
  );
}

type Props = {
  el: BoardElement;
  /** Markup drawn on this PDF page in the PDF editor, in points, and the page's width in points. */
  pdfMarks?: { marks: PdfMark[]; widthPt: number };
  /** Show who created sticky notes. */
  showAuthor?: boolean;
  dark?: boolean;
  /** Private mode: someone else's note, shown face-down. */
  hidden?: boolean;
  /** Measurement text for dimension / area elements. */
  measure?: string;
  /** Current zoom, so measurement labels stay readable. */
  zoom?: number;
  /** Pictures: drawn small enough on screen to use the preview. */
  small?: boolean;
  /** Table cell being edited (hidden so the editor overlay shows instead). */
  editingCell?: [number, number] | null;
  draggable: boolean;
  /** The copy an Alt-drag is pulling off the original: drawn faint until it is dropped. */
  ghost?: boolean;
  editing: boolean;
  selected: boolean;
  onDragStart: (id: string, evt?: MouseEvent | PointerEvent | TouchEvent) => void;
  onDragMove: (id: string, evt?: MouseEvent | PointerEvent | TouchEvent) => void;
  onDragEnd: (id: string) => void;
  onTransformEnd: (id: string) => void;
  onDblClick: (id: string) => void;
  /** Calendars: task cards due, by day. */
  due?: Map<string, DueChip[]>;
  /** Calendars: events from the Google calendar it shows, by day. */
  gevents?: Map<string, GoogleEvent[]>;
  /** Call cards: who is in the card's call, and what its buttons do. */
  room?: CallRoom;
};

/** How faint the copy being dragged with Alt is drawn until it is placed. */
export const GHOST_OPACITY = 0.45;

type TextBase = { x: number; y: number; width?: number; height?: number; fontSize: number };

/**
 * While the transformer resizes an element it scales the whole group, which would stretch its text. Undo that on the text
 * so it keeps its size and only its box grows or shrinks; the real layout is drawn again once the resize ends.
 * Free text is left alone: resizing it is how you make it bigger. Sticky note words grow and shrink with the note.
 */
function keepTextUnscaled(group: Konva.Group, saved: Map<Konva.Text, TextBase>, sticky?: BoardElement) {
  const sx = group.scaleX() || 1, sy = group.scaleY() || 1;
  for (const t of group.find<Konva.Text>(tr("Text"))) {
    let b = saved.get(t);
    if (!b) {
      b = { x: t.x(), y: t.y(), width: t.getAttr("width"), height: t.getAttr("height"), fontSize: t.fontSize() };
      saved.set(t, b);
    }
    t.scale({ x: 1 / sx, y: 1 / sy });
    if (sticky) {
      // Sticky notes: draw the words as they will look once the resize ends, growing and shrinking with the note.
      const live = { ...sticky, width: sticky.width * sx, height: sticky.height * sy, fontSize: resizedStickyFont(sticky, sx, sy) };
      if (t.name() === "label") {
        const pad = stickyPad(live);
        t.position({ x: pad / sx, y: pad / sy });
        t.width(Math.max(1, live.width - pad * 2));
        t.height(Math.max(1, live.height - pad * 2));
        t.fontSize(stickyFontSize(live));
      } else if (t.name() === "author") {
        const at = authorLabel(live, t.text());
        t.visible(!!at);
        if (at) {
          t.position({ x: at.x / sx, y: at.y / sy });
          t.width(at.width);
          t.fontSize(at.fontSize);
        }
      }
      continue;
    }
    // Titles drawn outside the element (a frame's name above it) keep their distance from it.
    if (t.name() === "outside") t.position({ x: b.x / sx, y: b.y / sy });
    if (typeof b.width === "number") t.width(b.width * sx);
    if (typeof b.height === "number") t.height(b.height * sy);
  }
}

function restoreText(saved: Map<Konva.Text, TextBase>) {
  saved.forEach((b, t) => {
    t.scale({ x: 1, y: 1 });
    t.position({ x: b.x, y: b.y });
    t.visible(true);
    t.fontSize(b.fontSize);
    if (typeof b.width === "number") t.width(b.width);
    if (typeof b.height === "number") t.height(b.height);
  });
  saved.clear();
}

export const ElementNode = memo(function ElementNode({ el, pdfMarks, showAuthor, dark, hidden, measure, zoom = 1, small, editingCell, draggable, ghost, editing, onDragStart, onDragMove, onDragEnd, onTransformEnd, onDblClick, due, gevents, room }: Props) {
  const textBase = useRef(new Map<Konva.Text, TextBase>()).current;
  const textHitHeight = useMemo(
    () => (el.type === "text" ? Math.max(el.height, labelHeight(el)) : el.height),
    [el.type, el.height, el.width, el.text, el.fontSize, el.font], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Colors of the surfaces the board draws itself (documents, cards, tables, link cards).
  const P = dark ? SURFACE.dark : SURFACE.light;
  const common = {
    id: el.id,
    name: "element",
    x: el.x,
    y: el.y,
    rotation: el.rotation,
    // Pen strokes apply their own opacity to the line (the highlighter is translucent).
    opacity: (el.type === "pen" ? 1 : el.opacity ?? 1) * (ghost ? GHOST_OPACITY : 1),
    draggable,
    onDragStart: (e: { evt?: MouseEvent | PointerEvent | TouchEvent }) => onDragStart(el.id, e.evt),
    onDragMove: (e: { evt?: MouseEvent | PointerEvent | TouchEvent }) => onDragMove(el.id, e.evt),
    onDragEnd: () => onDragEnd(el.id),
    onTransform: (e: { target: Konva.Node }) => {
      if (el.type !== "text" && el.type !== "calendar" && e.target instanceof Konva.Group) keepTextUnscaled(e.target, textBase, el.type === "sticky" ? el : undefined);
    },
    onTransformEnd: () => { restoreText(textBase); onTransformEnd(el.id); },
    onDblClick: () => onDblClick(el.id),
    onDblTap: () => onDblClick(el.id),
  };

  if (hidden) {
    return (
      <Group {...common} draggable={false}>
        <Rect width={el.width} height={el.height} fill="#e2e8f0" cornerRadius={3} stroke="#cbd5e1" dash={[8, 6]} />
        <Text text={tr("Private note")} width={el.width} height={el.height} align="center" verticalAlign="middle" fontSize={15} fill="#64748b" listening={false} />
      </Group>
    );
  }

  switch (el.type) {
    case "sticky": {
      const author = showAuthor && el.author ? authorLabel(el, el.author.name) : null;
      return (
        <Group {...common}>
          <Rect width={el.width} height={el.height} fill={el.fill} cornerRadius={3}
            shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.18} shadowBlur={12} shadowOffsetY={4} />
          <Label el={el} editing={editing} />
          {author && (
            <Text name="author" x={author.x} y={author.y} width={author.width} text={el.author!.name} fontSize={author.fontSize} fill={textColorFor(el.fill)}
              opacity={0.65} ellipsis wrap="none" listening={false} fontFamily={fontFamily()} />
          )}
        </Group>
      );
    }
    case "rect":
      return (
        <Group {...common}>
          <Rect width={el.width} height={el.height} fill={el.fill} stroke={el.stroke} {...outline(el)} cornerRadius={8} />
          <Label el={el} editing={editing} />
        </Group>
      );
    case "ellipse":
      return (
        <Group {...common}>
          <Ellipse x={el.width / 2} y={el.height / 2} radiusX={el.width / 2} radiusY={el.height / 2} fill={el.fill} stroke={el.stroke} {...outline(el)} />
          <Label el={el} editing={editing} />
        </Group>
      );
    case "diamond":
      return (
        <Group {...common}>
          <Line points={[el.width / 2, 0, el.width, el.height / 2, el.width / 2, el.height, 0, el.height / 2]} closed fill={el.fill} stroke={el.stroke} {...outline(el)} lineJoin="round" />
          <Label el={el} editing={editing} />
        </Group>
      );
    case "text":
      return (
        <Group {...common}>
          {/* The whole box is a handle, also where the words run past the stored height (imported or guessed sizes). */}
          {/* A background, when it has one (text imported from Miro can); otherwise see-through. */}
          <Rect width={el.width} height={textHitHeight} fill={el.fill && el.fill !== "transparent" ? el.fill : "rgba(0,0,0,0)"} />
          <Label el={el} editing={editing} />
        </Group>
      );
    case "frame": {
      // The title grows as the board is zoomed out, so frames can still be told apart from far away.
      const k = frameTitleZoom(el, zoom), titleW = Math.min(el.width, frameTitleWidth(el) * k);
      // Only the title bar and the border are hit targets, so you can still click and marquee-select inside a frame.
      return (
        <Group {...common}>
          <Rect width={el.width} height={el.height} fill={el.fill} stroke={el.stroke} strokeWidth={1.5} cornerRadius={6} listening={false}
            shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.06} shadowBlur={8} />
          {/* The border: an invisible band about 12 screen pixels wide, whatever the zoom. */}
          <Rect width={el.width} height={el.height} cornerRadius={6} fillEnabled={false} stroke="rgba(0,0,0,0)" strokeWidth={1.5}
            hitStrokeWidth={12 / zoom} perfectDrawEnabled={false} />
          <Rect x={frameTitleX(el, titleW)} y={-30 * k} width={titleW} height={26 * k} fill="rgba(0,0,0,0)" />
          {/* The title: at the frame's left, centered over it or at its right. One that is wider than the frame runs on from its left. */}
          {!editing && <Text name="outside" y={-24 * k} text={el.text || tr("Frame")} fontSize={FRAME_TITLE_SIZE * k} fontStyle={fontStyleOf(el, "600")}
            {...(textAlignOf(el) === "left" ? {} : { width: el.width, align: textAlignOf(el), wrap: "none" })}
            textDecoration={textDecorationOf(el)} fontFamily={fontFamily(el.font)} fill={el.textColor ?? (dark ? "#94a3b8" : "#475569")} listening={false} />}
        </Group>
      );
    }
    case "pen": {
      const p = el as PenElement;
      return (
        <Group {...common}>
          <Rect width={el.width} height={el.height} fill="rgba(0,0,0,0)" />
          <PenStroke points={p.points} pressures={p.pressures} stroke={p.stroke} width={p.strokeWidth} tip={p.tip} opacity={p.opacity ?? 1} />
        </Group>
      );
    }
    case "image": {
      const pages = (el as ImageElement).plan?.pages;
      const doc = pages && pages.length > 1 ? (el as ImageElement).plan! : null;
      // A PDF kept as one item: a stack of sheets behind its first page, and how many pages it has.
      const off = Math.max(4, Math.min(el.width, el.height) * 0.025);
      const badge = Math.max(12, Math.min(el.width * 0.055, 40));
      return (
        <Group {...common}>
          {doc && !doc.expanded && [2, 1].map((i) => (
            <Rect key={i} x={off * i} y={off * i} width={el.width} height={el.height} fill="#ffffff" stroke="#cbd5e1" strokeWidth={1}
              shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.1} shadowBlur={6} listening={false} />
          ))}
          <ImageShape el={el as ImageElement} small={!!small} />
          {pdfMarks && <PdfMarks el={el as ImageElement} marks={pdfMarks.marks} widthPt={pdfMarks.widthPt} />}
          {doc && (() => {
            const label = `${doc.expanded ? "1 / " : ""}${pages!.length}${doc.totalPages ? "+" : ""} pages`;
            // Tucked into the bottom-right corner (its width estimated from the text, which is short).
            const w = label.length * badge * 0.36 + badge * 0.44;
            return (
              <KLabel x={el.width - w - badge * 0.3} y={el.height - badge * 1.3} listening={false}>
                <Tag fill="#e5484d" cornerRadius={badge * 0.3} shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.25} shadowBlur={4} />
                <Text text={label} fontSize={badge * 0.62} fontStyle="600" fill="#ffffff" padding={badge * 0.22} />
              </KLabel>
            );
          })()}
        </Group>
      );
    }
    case "doc": {
      const d = el as DocElement;
      const fold = 22, pad = 18;
      return (
        <Group {...common}>
          <Path data={`M0 0 H${el.width - fold} L${el.width} ${fold} V${el.height} H0 Z`} fill={P.paper} stroke={P.rule} strokeWidth={1}
            shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.12} shadowBlur={14} shadowOffsetY={4} />
          <Path data={`M${el.width - fold} 0 V${fold} H${el.width} Z`} fill={P.line} stroke={P.rule} strokeWidth={1} />
          <Rect x={pad} y={pad} width={26} height={30} cornerRadius={4} fill="#2563eb" listening={false} />
          <Rect x={pad + 6} y={pad + 9} width={14} height={2.5} fill="#fff" listening={false} />
          <Rect x={pad + 6} y={pad + 14} width={14} height={2.5} fill="#fff" listening={false} />
          <Rect x={pad + 6} y={pad + 19} width={9} height={2.5} fill="#fff" listening={false} />
          <Text x={pad} y={pad + 44} width={el.width - pad * 2} text={d.title || tr("Untitled document")} fontSize={18} fontStyle="700"
            fill={el.textColor ?? P.ink} wrap="word" ellipsis height={46} lineHeight={1.2} listening={false} />
          <Text x={pad} y={pad + 96} width={el.width - pad * 2} height={Math.max(0, el.height - pad * 2 - 96)} text={el.text || tr("Double-click to write")}
            fontSize={13} lineHeight={1.45} fill={el.text ? P.muted : P.faint} wrap="word" ellipsis listening={false} />
        </Group>
      );
    }
    case "calendar":
      return (
        <Group {...common}>
          <CalendarShape el={el as CalendarElement} dark={!!dark} due={due} gevents={gevents} />
        </Group>
      );
    case "folder":
      return (
        <Group {...common}>
          <FolderShape el={el as FolderElement} dark={!!dark} />
        </Group>
      );
    case "gen":
      return (
        <Group {...common}>
          <GenShape el={el as GenElement} P={P} small={!!small} />
        </Group>
      );
    case "sticker":
      return (
        <Group {...common}>
          <StickerShape el={el as StickerElement} />
        </Group>
      );
    case "video":
      return (
        <Group {...common}>
          <VideoShape el={el as VideoElement} />
        </Group>
      );
    case "model":
      return (
        <Group {...common}>
          <ModelShape el={el as ModelElement} small={!!small} P={P} onOpen={() => onDblClick(el.id)} />
        </Group>
      );
    case "dimension": {
      const m = el as MeasureElement;
      const [x1, y1, x2, y2] = m.points;
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const tick = 7 / zoom;
      const nx = -Math.sin(ang) * tick, ny = Math.cos(ang) * tick;
      // Keep the label upright.
      let deg = (ang * 180) / Math.PI;
      if (deg > 90 || deg < -90) deg += 180;
      const fs = 13 / zoom;
      return (
        <Group {...common}>
          <Rect width={el.width} height={el.height} fill="rgba(0,0,0,0)" />
          <Line points={m.points} stroke={el.stroke} strokeWidth={1.5 / zoom} hitStrokeWidth={14 / zoom} />
          <Line points={[x1 - nx, y1 - ny, x1 + nx, y1 + ny]} stroke={el.stroke} strokeWidth={1.5 / zoom} />
          <Line points={[x2 - nx, y2 - ny, x2 + nx, y2 + ny]} stroke={el.stroke} strokeWidth={1.5 / zoom} />
          <KLabel x={(x1 + x2) / 2} y={(y1 + y2) / 2} rotation={deg} listening={false}>
            <Tag fill={P.paper} stroke={el.stroke} strokeWidth={1 / zoom} cornerRadius={3 / zoom} pointerDirection="none" />
            <Text text={measure ?? ""} fontSize={fs} padding={3 / zoom} fill={el.stroke} fontStyle="600" offsetX={0} />
          </KLabel>
        </Group>
      );
    }
    case "area": {
      const m = el as MeasureElement;
      const c = polygonCentroid(m.points);
      const fs = 13 / zoom;
      return (
        <Group {...common}>
          <Line points={m.points} closed fill={el.fill} stroke={el.stroke} strokeWidth={1.5 / zoom} dash={[6 / zoom, 4 / zoom]} />
          <KLabel x={c.x} y={c.y} listening={false}>
            <Tag fill={P.paper} stroke={el.stroke} strokeWidth={1 / zoom} cornerRadius={3 / zoom} />
            <Text text={measure ?? ""} fontSize={fs} padding={4 / zoom} fill={el.stroke} fontStyle="600" align="center" />
          </KLabel>
        </Group>
      );
    }
    case "wall": {
      const w = el as WallElement;
      if (w.points) {
        const t = w.thickness ?? 10;
        return (
          <Group {...common}>
            <Line points={w.points} closed={w.closed} stroke={el.stroke} strokeWidth={t + 2} lineJoin="miter" lineCap={w.closed ? "butt" : "square"} />
            <Line points={w.points} closed={w.closed} stroke={el.fill} strokeWidth={t} lineJoin="miter" lineCap={w.closed ? "butt" : "square"} hitStrokeWidth={Math.max(t, 12)} />
          </Group>
        );
      }
      return (
        <Group {...common}>
          <Rect width={el.width} height={el.height} fill={el.fill} stroke={el.stroke} strokeWidth={1} />
        </Group>
      );
    }
    case "cloud":
      return (
        <Group {...common}>
          <Rect width={el.width} height={el.height} fill="rgba(0,0,0,0)" />
          <Path data={cloudPath(el.width, el.height)} stroke={el.stroke} strokeWidth={2.5} lineJoin="round" />
          <Label el={{ ...el, fill: dark ? "#000000" : "#ffffff" }} editing={editing} />
        </Group>
      );
    case "card": {
      const c = el as CardElement;
      const base = CARD_STATUS[c.status] ?? CARD_STATUS.todo;
      const st = dark ? { ...base, color: darkInk(base.color), bg: `${darkInk(base.color)}2e` } : base;
      const today = new Date().toISOString().slice(0, 10);
      const overdue = !!c.due && c.due < today && c.status !== "done";
      return (
        <Group {...common}>
          <Rect width={el.width} height={el.height} fill={P.paper} cornerRadius={8} stroke={P.line}
            shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.1} shadowBlur={10} shadowOffsetY={3} />
          <Rect width={6} height={el.height} fill={c.accent ?? st.color} cornerRadius={[8, 0, 0, 8]} />
          {!editing && (
            <Text x={18} y={12} width={el.width - 30} height={el.height - 46} text={el.text || tr("Untitled task")} fontSize={el.fontSize ?? 16}
              fontStyle={fontStyleOf(el, "600")} textDecoration={textDecorationOf(el)} fontFamily={fontFamily(el.font)}
              align={textAlignOf(el)} verticalAlign={textValignOf(el)} fill={el.textColor ?? P.ink} wrap="word" ellipsis lineHeight={1.25} listening={false} />
          )}
          <KLabel x={18} y={el.height - 30} listening={false}>
            <Tag fill={st.bg} cornerRadius={9} />
            <Text text={tr(st.label)} fontSize={11} padding={4} fill={st.color} fontStyle="600" />
          </KLabel>
          {c.due && (
            <Text x={18 + tr(st.label).length * 7 + 22} y={el.height - 26} text={`${overdue ? "⚠ " : ""}${formatDue(c.due)}`} fontSize={12}
              fill={overdue ? (dark ? "#f87171" : "#dc2626") : P.muted} listening={false} />
          )}
          {c.assignee && (
            <Group x={el.width - 26} y={el.height - 22} listening={false}>
              <Ellipse radiusX={13} radiusY={13} fill={c.assignee.color} />
              <Text x={-13} y={-6} width={26} align="center" text={initials(c.assignee.name)} fontSize={11} fontStyle="bold" fill="#ffffff" />
            </Group>
          )}
        </Group>
      );
    }
    case "table": {
      const t = el as TableElement;
      const { xs, ys } = tableGrid(t);
      const fs = el.fontSize ?? 14;
      // What the cells show: their text, and for equations (=B2*C2) the result.
      const shown = shownCells(t.cells);
      // Chosen colors; in dark mode pale fills turn into a dark tone of their hue and text is lifted to stay readable.
      const paints = t.cells.map((row, r) => row.map((_, c) => drawnPaint(t, r, c, !!dark)));
      // Each cell's text style: its own where it was given one, the table's otherwise.
      const styles = t.cells.map((row, r) => row.map((_, c) => cellStyle(t, r, c)));
      // The table's look: which lines it has, its corners, and the weight of its text (see TABLE_STYLES).
      const look = tableLook(t, !!dark);
      const heavy = (y: number, color: string, key: string) => <Line key={key} points={[0, y, el.width, y]} stroke={color} strokeWidth={2} listening={false} />;
      return (
        <Group {...common}>
          <Rect width={el.width} height={el.height} fill={P.paper} stroke={look.frame ? el.stroke : undefined} strokeWidth={look.frame ? look.frameWidth : 0} cornerRadius={look.radius}
            {...(look.shadow ? { shadowColor: "#0f172a", shadowOpacity: dark ? 0.4 : 0.14, shadowBlur: 16, shadowOffsetY: 4, shadowForStrokeEnabled: false } : {})} />
          <Group listening={false} clipFunc={(ctx) => { ctx.beginPath(); ctx.roundRect(0, 0, el.width, el.height, look.radius); ctx.closePath(); }}>
            {t.header && !look.bareHeader && <Rect width={el.width} height={ys[1]} fill={P.header} />}
            {paints.map((row, r) => row.map((p, c) => p.fill && (
              <Rect key={`f${r}-${c}`} x={xs[c]} y={ys[r]} width={xs[c + 1] - xs[c]} height={ys[r + 1] - ys[r]} fill={p.fill} />
            )))}
          </Group>
          {look.grid !== "none" && ys.slice(1, -1).map((y, r) => (
            <Line key={`r${r}`} points={[0, y, el.width, y]} stroke={el.stroke} strokeWidth={1} listening={false} />
          ))}
          {look.grid === "all" && xs.slice(1, -1).map((x, c) => (
            <Line key={`c${c}`} points={[x, 0, x, el.height]} stroke={el.stroke} strokeWidth={1} listening={false} />
          ))}
          {look.rule && ys.length > 2 && heavy(ys[1], look.rule, "rule")}
          {look.edges && [heavy(0, look.edges, "top"), heavy(el.height, look.edges, "bottom")]}
          {/* Words wrap onto more lines when the cell is too narrow; only what runs past the cell's height is cut. */}
          {shown.map((row, r) => row.map((cell, c) => (
            editingCell && editingCell[0] === r && editingCell[1] === c ? null : (
              <Text key={`${r}-${c}`} x={xs[c] + 8} y={ys[r] + 4} width={Math.max(1, xs[c + 1] - xs[c] - 16)} height={Math.max(1, ys[r + 1] - ys[r] - 8)}
                text={look.caps && r === 0 ? cell.toUpperCase() : cell} fontSize={look.caps && r === 0 ? fs * 0.82 : fs} letterSpacing={look.caps && r === 0 ? fs * 0.05 : 0}
                lineHeight={1.25} verticalAlign={textValignOf(el)}
                fontStyle={fontStyleOf(styles[r][c])} textDecoration={textDecorationOf(styles[r][c])} fontFamily={fontFamily(el.font)}
                align={styles[r][c].align} fill={paints[r]?.[c]?.ink ?? el.textColor ?? P.ink} ellipsis wrap="word" listening={false} />
            )
          )))}
        </Group>
      );
    }
    case "topic": {
      const t = el as TopicElement;
      const root = t.level === 0;
      return (
        <Group {...common}>
          <Rect width={el.width} height={el.height} cornerRadius={Math.min(el.height / 2, 28)} fill={root ? el.fill : P.paper}
            stroke={el.stroke} strokeWidth={root ? 0 : 2} shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={root ? 0.15 : 0.06} shadowBlur={8} shadowOffsetY={2} />
          <Label el={{ ...el, fill: root ? el.fill : P.paper, type: "rect" } as BoardElement} editing={editing} />
        </Group>
      );
    }
    case "shape": {
      const def = SHAPE_BY_ID.get((el as ShapeElement).shape);
      if (!def) return null;
      return (
        <Group {...common}>
          {def.open && <Rect width={el.width} height={el.height} fill="rgba(0,0,0,0)" />}
          <Path data={def.path(el.width, el.height)} fill={def.open ? undefined : el.fill} stroke={el.stroke} {...outline(el)} lineJoin="round" lineCap="round" />
          {def.lines && <Path data={def.lines(el.width, el.height)} stroke={el.stroke} {...outline(el)} lineJoin="round" lineCap="round" listening={false} />}
          {def.solid && <Path data={def.solid(el.width, el.height)} fill={el.stroke === "transparent" ? el.fill : el.stroke} listening={false} />}
          <Label el={{ ...el, type: "rect" } as BoardElement} editing={editing} />
        </Group>
      );
    }
    case "embed":
      return <Group {...common}><EmbedCard el={el as EmbedElement} P={P} room={room} /></Group>;
    case "symbol": {
      const def = SYMBOL_BY_ID.get((el as SymbolElement).symbol);
      if (!def) return null;
      const sx = el.width / def.vb[0], sy = el.height / def.vb[1];
      return (
        <Group {...common}>
          <Rect width={el.width} height={el.height} fill="rgba(0,0,0,0)" />
          <Path data={def.d} scaleX={sx} scaleY={sy} stroke={el.stroke} strokeWidth={1.5 / Math.min(sx, sy)} fill={def.fill ?? (el.fill === "#ffffff" ? undefined : el.fill)}
            lineJoin="round" lineCap="round" />
        </Group>
      );
    }
    default:
      return null;
  }
});

/** The part of a w × h picture that fills a box of this shape (the middle of it). */
function coverCrop(pic: { width: number; height: number }, w: number, h: number) {
  const want = w / Math.max(1, h), have = pic.width / Math.max(1, pic.height);
  return have > want
    ? { x: (pic.width - pic.height * want) / 2, y: 0, width: pic.height * want, height: pic.height }
    : { x: 0, y: (pic.height - pic.width / want) / 2, width: pic.width, height: pic.width / want };
}

const GEN_ACCENT = "#0f8573";

function GenThumb({ pic, box, on, u, P }: { pic: GenPicture; box: { x: number; y: number; width: number; height: number }; on: boolean; u: number; P: typeof SURFACE.light }) {
  const img = useThumb(pic.src);
  return (
    <Group x={box.x} y={box.y} listening={false}>
      <Group clipFunc={(ctx) => { ctx.beginPath(); ctx.roundRect(0, 0, box.width, box.height, 6 * u); ctx.closePath(); }}>
        <Rect width={box.width} height={box.height} fill={P.header} />
        {img && <KImage image={img} crop={coverCrop(img, box.width, box.height)} width={box.width} height={box.height} />}
      </Group>
      <Rect width={box.width} height={box.height} cornerRadius={6 * u} stroke={on ? GEN_ACCENT : P.rule} strokeWidth={(on ? 3 : 1) * u} />
    </Group>
  );
}

/**
 * An AI image node: the picture it shows big (whole, never cropped), its other pictures as thumbnails, and a foot with the count
 * and a Generate button. The thumbnails and the button are pressed through the board's node controls (NodeFlow), which sit over them.
 */
function GenShape({ el, P, small }: { el: GenElement; P: typeof SURFACE.light; small: boolean }) {
  const L = genLayout(el);
  const { u, pad, main } = L;
  const pics = el.pictures ?? [];
  const shown = shownPicture(el);
  const full = useImage(small || !shown ? "" : shown.src);
  const thumb = useThumb(shown && small ? shown.src : "");
  const img: Picture | null = shown ? (small ? thumb ?? peekImage(shown.src) : full ?? peekThumb(shown.src)) : null;
  const busy = genBusy(el);
  // the picture whole inside the big area
  let at = { x: 0, y: 0, width: main.width, height: main.height };
  if (img && main.height > 0) {
    const k = Math.min(main.width / img.width, main.height / img.height);
    at = { x: (main.width - img.width * k) / 2, y: (main.height - img.height * k) / 2, width: img.width * k, height: img.height * k };
  }
  // a node that runs a ComfyUI workflow is named after it
  const name = el.workflow?.name ? (el.workflow.name.length > 28 ? `${el.workflow.name.slice(0, 27)}…` : el.workflow.name) : "";
  const label = name ? (pics.length ? `${name} · ${pics.length}` : name) : pics.length ? `${tr("Output")} · ${pics.length}` : tr("AI image");
  const count = pics.length ? trn(pics.length, "{n} picture", "{n} pictures") : tr("No pictures yet");
  const icon = 16 * u, fy = L.footY + (L.foot - icon) / 2;
  return (
    <>
      <Rect width={el.width} height={el.height} fill={P.paper} cornerRadius={L.radius} stroke={P.rule} strokeWidth={1.5 * u}
        shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.12} shadowBlur={14 * u} shadowOffsetY={4 * u} />
      {main.height > 0 && (
        <Group listening={false} clipFunc={(ctx) => { ctx.beginPath(); ctx.roundRect(u, u, main.width - 2 * u, main.height - u, [L.radius - u, L.radius - u, 0, 0]); ctx.closePath(); }}>
          <Rect width={main.width} height={main.height} fill={P.header} />
          {img
            ? <KImage image={img} {...at} />
            : !shown && (
              <>
                <Text y={main.height / 2 - 34 * u} width={main.width} align="center" text="✦" fontSize={30 * u} fill={GEN_ACCENT} />
                <Text x={28 * u} y={main.height / 2 + 6 * u} width={main.width - 56 * u} align="center" lineHeight={1.3} wrap="word"
                  text={tr("Join pictures and notes to this node, or write what to make, then press Generate.")} fontSize={13 * u} fill={P.muted} />
              </>
            )}
          {busy && (
            <>
              <Rect width={main.width} height={main.height} fill="rgba(15,23,42,0.55)" />
              <Text width={main.width} height={main.height} align="center" verticalAlign="middle" text={tr("Generating…")} fontSize={18 * u} fontStyle="600" fill="#ffffff" />
            </>
          )}
        </Group>
      )}
      <KLabel x={pad} y={pad} listening={false}>
        <Tag fill={GEN_ACCENT} cornerRadius={6 * u} />
        <Text text={label} fontSize={13 * u} fontStyle="600" fill="#ffffff" padding={6 * u} />
      </KLabel>
      {L.thumbs.map((t) => <GenThumb key={t.i} pic={pics[t.i]} box={t} on={t.i === Math.min(el.shown ?? 0, pics.length - 1)} u={u} P={P} />)}
      <Group x={pad + 2 * u} y={fy} listening={false}>
        <Rect x={icon * 0.22} width={icon * 0.78} height={icon * 0.78} cornerRadius={3 * u} stroke={P.muted} strokeWidth={1.5 * u} />
        <Rect y={icon * 0.22} width={icon * 0.78} height={icon * 0.78} cornerRadius={3 * u} stroke={P.muted} strokeWidth={1.5 * u} fill={P.paper} />
      </Group>
      <Text x={pad + icon + 10 * u} y={L.footY} height={L.foot} width={Math.max(1, L.button.x - pad - icon - 16 * u)} verticalAlign="middle" text={count}
        fontSize={14 * u} fill={P.muted} wrap="none" ellipsis listening={false} />
      <Rect {...L.button} cornerRadius={8 * u} fill={busy ? P.rule : GEN_ACCENT} listening={false} />
      <Text {...L.button} align="center" verticalAlign="middle" text={busy ? tr("Working…") : `✦ ${tr("Generate")}`} fontSize={13 * u} fontStyle="600" fill="#ffffff" listening={false} />
    </>
  );
}

/** A link card: the page's preview picture (or a placeholder icon for its kind of link), its title, description and site. */
function EmbedCard({ el: e, P, room }: { el: EmbedElement; P: typeof SURFACE.light; room?: CallRoom }) {
  if (e.call) return <CallCard el={e} P={P} room={room} />;
  if (e.board) return <BoardLinkCard el={e} P={P} />;
  if (e.google) return <GoogleCard el={e} P={P} />;
  if (e.meta?.movie) return <MovieCard el={e} movie={e.meta.movie} P={P} />;
  if (e.html?.key || e.live) return <RunCard el={e} P={P} />;
  return <LinkCard el={e} P={P} />;
}

/** Lucide's "phone" and "video", drawn 24 units wide. */
const PHONE_ICON = "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z";
const VIDEO_ICON = "M16 13l5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 10.5M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z";

/** Someone in a call card's call: their picture, or their initials on their color. */
function CallFace({ who, box, ring }: { who: CallCardPerson; box: { x: number; y: number; width: number; height: number }; ring: string }) {
  const pic = useImage(who.avatar ?? "");
  const r = box.width / 2;
  return (
    <Group x={box.x} y={box.y} listening={false}>
      <Ellipse x={r} y={r} radiusX={r} radiusY={r} fill={who.color} stroke={ring} strokeWidth={2} />
      {pic
        ? <Group clipFunc={(ctx) => { ctx.beginPath(); ctx.arc(r, r, r - 1, 0, Math.PI * 2); ctx.closePath(); }}><KImage image={pic} crop={coverCrop(pic, 1, 1)} width={box.width} height={box.height} /></Group>
        : <Text width={box.width} height={box.height} align="center" verticalAlign="middle" text={initials(who.name)} fontSize={box.width * 0.38} fontStyle="600" fill="#ffffff" />}
    </Group>
  );
}

/** A button drawn on a card. Pressing it doesn't pick the card up or select it. */
function CardButton({ box, fill, hover, onPress, children }: { box: { x: number; y: number; width: number; height: number }; fill: string; hover: string; onPress: () => void; children: React.ReactNode }) {
  const [over, setOver] = useState(false);
  const stop = (e: { cancelBubble: boolean }) => { e.cancelBubble = true; };
  const point = (e: { target: Konva.Node }, cursor: string) => { const c = e.target.getStage()?.container(); if (c) c.style.cursor = cursor; };
  return (
    <Group x={box.x} y={box.y} name="card-button"
      onPointerDown={stop} onMouseDown={stop} onTouchStart={stop} onDblClick={stop} onDblTap={stop}
      onClick={(e) => { e.cancelBubble = true; if (e.evt.button === 0) onPress(); }} onTap={(e) => { e.cancelBubble = true; onPress(); }}
      onMouseEnter={(e) => { setOver(true); point(e, "pointer"); }} onMouseLeave={(e) => { setOver(false); point(e, ""); }}>
      <Rect width={box.width} height={box.height} cornerRadius={box.height / 2} fill={over ? hover : fill} />
      {children}
    </Group>
  );
}

/**
 * A call card (callCard.ts): a call that lives on the board. It shows who is in it right now and anyone on the board can
 * join from it, with or without the camera. Exports and previews draw it as it looks at that moment.
 */
function CallCard({ el: e, P, room }: { el: EmbedElement; P: typeof SURFACE.light; room?: CallRoom }) {
  const people = room?.people ?? [], mine = !!room?.mine, live = people.length > 0;
  const L = callCardLayout(e.width, e.height, people.length, mine);
  const others = people.length - (mine ? 1 : 0);
  const sub = mine ? (others > 0 ? trn(others, "You and {n} other are in this call", "You and {n} others are in this call") : tr("You're in this call"))
    : live ? trn(people.length, "{n} person in the call", "{n} people in the call") : tr("Anyone on the board can join");
  const label = (box: { width: number; height: number }, text: string, x = 0) => (
    <Text x={x} width={box.width - x} height={box.height} align="center" verticalAlign="middle" text={text} fontSize={13} fontStyle="600" fill="#ffffff" wrap="none" listening={false} />
  );
  return (
    <>
      <Rect width={e.width} height={e.height} fill={P.paper} stroke={live ? CALL_CARD_ACCENT : P.rule} strokeWidth={live ? 2 : 1} cornerRadius={14}
        shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.1} shadowBlur={12} shadowOffsetY={4} />
      <Rect {...L.icon} cornerRadius={12} fill={live ? CALL_CARD_ACCENT : P.header} listening={false} />
      <Path x={L.icon.x + 10} y={L.icon.y + 10} data={PHONE_ICON} scaleX={20 / 24} scaleY={20 / 24} stroke={live ? "#ffffff" : P.muted} strokeWidth={2} lineJoin="round" lineCap="round" listening={false} />
      <Text {...L.title} verticalAlign="middle" text={e.title || tr("Call room")} fontSize={15} fontStyle="600" fill={e.textColor ?? P.ink} wrap="none" ellipsis listening={false} />
      {live && <Ellipse x={L.sub.x + 4} y={L.sub.y + L.sub.height / 2} radiusX={4} radiusY={4} fill={CALL_CARD_ACCENT} listening={false} />}
      <Text {...L.sub} x={L.sub.x + (live ? 13 : 0)} width={Math.max(0, L.sub.width - (live ? 13 : 0))} verticalAlign="middle" text={sub} fontSize={12} fill={live ? CALL_CARD_ACCENT : P.muted} wrap="none" ellipsis listening={false} />
      {L.faces.map((box, i) => <CallFace key={people[i].key} who={people[i]} box={box} ring={P.paper} />)}
      {L.moreAt && (
        <Group x={L.moreAt.x} y={L.moreAt.y} listening={false}>
          <Ellipse x={L.moreAt.width / 2} y={L.moreAt.height / 2} radiusX={L.moreAt.width / 2} radiusY={L.moreAt.height / 2} fill={P.header} stroke={P.paper} strokeWidth={2} />
          <Text width={L.moreAt.width} height={L.moreAt.height} align="center" verticalAlign="middle" text={`+${L.more}`} fontSize={11} fontStyle="600" fill={P.muted} />
        </Group>
      )}
      {room && L.join && L.join.width >= 44 && (
        <CardButton box={L.join} fill={CALL_CARD_ACCENT} hover="#047857" onPress={() => room.join(false)}>{label(L.join, tr("Join"))}</CardButton>
      )}
      {room && L.video && (
        <CardButton box={L.video} fill={CALL_CARD_ACCENT} hover="#047857" onPress={() => room.join(true)}>
          <Path x={L.video.width / 2 - 9} y={L.video.height / 2 - 9} data={VIDEO_ICON} scaleX={18 / 24} scaleY={18 / 24} stroke="#ffffff" strokeWidth={2} lineJoin="round" lineCap="round" listening={false} />
        </CardButton>
      )}
      {room && L.leave && (
        <CardButton box={L.leave} fill="#e11d48" hover="#be123c" onPress={room.leave}>{label(L.leave, tr("Leave"))}</CardButton>
      )}
    </>
  );
}

const LINK_ACCENT = "#0f8573";
/** Lucide's "layout-dashboard" (a board), drawn 24 units wide. */
const BOARD_ICON = "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z";
/** Lucide's "lock". */
const LOCK_ICON = "M5 11h14v10H5zM7 11V7a5 5 0 0 1 10 0v4";

/**
 * A link to another board (boardLinks.ts): a picture of that board (its cover, or a drawing of it or of the frame it opens on)
 * over a bar with its name. What it shows is fetched for whoever looks at it: a board they can't open is a locked card with no
 * name. Exports and previews of this board draw what the person exporting sees.
 */
function BoardLinkCard({ el: e, P }: { el: EmbedElement; P: typeof SURFACE.light }) {
  const dark = P === SURFACE.dark;
  const { info, picture } = useLinkedBoard(e.board ?? null, dark);
  const locked = !!info?.locked;
  const { title, sub } = boardLinkLabel(info, tr("Untitled board"));
  const bar = Math.min(BOARD_LINK_BAR, e.height);
  const body = { x: 8, y: 8, width: Math.max(0, e.width - 16), height: Math.max(0, e.height - bar - 8) };
  const icon = Math.min(56, body.width * 0.3, body.height * 0.45);
  return (
    <>
      <Rect width={e.width} height={e.height} fill={P.paper} stroke={locked ? P.rule : e.stroke} cornerRadius={12}
        shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.1} shadowBlur={12} shadowOffsetY={4} />
      {body.height > 8 && (
        <Group {...body} listening={false} clipFunc={(ctx) => { ctx.beginPath(); ctx.roundRect(0, 0, body.width, body.height, 8); ctx.closePath(); }}>
          <Rect width={body.width} height={body.height} fill={P.header} />
          {picture && !locked
            ? <KImage image={picture} crop={coverCrop(picture, body.width, body.height)} width={body.width} height={body.height} />
            : icon >= 12 && (
              <Path x={body.width / 2 - icon / 2} y={body.height / 2 - icon / 2 - (locked ? 10 : 0)} data={locked ? LOCK_ICON : BOARD_ICON} scaleX={icon / 24} scaleY={icon / 24}
                stroke={P.faint} strokeWidth={1.6} lineJoin="round" lineCap="round" />
            )}
          {locked && body.height > icon + 40 && (
            <Text y={body.height / 2 + icon / 2} width={body.width} align="center" text={tr("You don't have access to this board.")} fontSize={13} fill={P.muted}
              wrap="word" padding={6} />
          )}
        </Group>
      )}
      <Group x={12} y={e.height - bar} listening={false}>
        <Rect y={bar / 2 - 13} width={26} height={26} cornerRadius={7} fill={locked ? P.rule : LINK_ACCENT} />
        <Path x={5} y={bar / 2 - 8} data={locked ? LOCK_ICON : BOARD_ICON} scaleX={16 / 24} scaleY={16 / 24} stroke="#ffffff" strokeWidth={2.2} lineJoin="round" lineCap="round" />
        <Text x={36} y={sub ? bar / 2 - 17 : 0} height={sub ? 18 : bar} width={Math.max(0, e.width - 76)} verticalAlign="middle"
          text={locked ? tr("Locked board") : info ? title : tr("Loading…")} fontSize={15} fontStyle="600" fill={locked ? P.muted : e.textColor ?? P.ink} wrap="none" ellipsis />
        {sub && <Text x={36} y={bar / 2 + 2} height={16} width={Math.max(0, e.width - 76)} text={sub} fontSize={12} fill={P.muted} wrap="none" ellipsis />}
        {!locked && <Text x={e.width - 46} y={0} width={22} height={bar} align="center" verticalAlign="middle" text="↗" fontSize={16} fill={P.faint} />}
      </Group>
    </>
  );
}

/**
 * An HTML embed or a live page: a title strip (what it is, and who added it) over the area where the page runs. The
 * page itself is a frame laid over this card (HtmlEmbeds.tsx); what is drawn here shows through until it runs, and is
 * what exports and previews get.
 */
function RunCard({ el: e, P }: { el: EmbedElement; P: typeof SURFACE.light }) {
  const H = EMBED_HEADER;
  const by = e.author?.name ?? "";
  const room = EMBED_STOP_ROOM;
  const byW = by ? Math.min(Math.max(0, (e.width - room) * 0.4), by.length * 6.4 + 8) : 0;
  const bodyH = Math.max(0, e.height - H);
  return (
    <>
      <Rect width={e.width} height={e.height} fill={P.paper} stroke={e.stroke} cornerRadius={10}
        shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.08} shadowBlur={10} shadowOffsetY={3} />
      <Rect x={1} y={H} width={Math.max(0, e.width - 2)} height={Math.max(0, bodyH - 1)} fill={P.header} cornerRadius={[0, 0, 9, 9]} listening={false} />
      <Text x={12} y={0} height={H} verticalAlign="middle" text={e.html ? "</>" : "◉"} fontSize={12} fontStyle="700" fill="#0f8573" listening={false} />
      <Text x={40} y={0} width={Math.max(0, e.width - 52 - byW - room)} height={H} verticalAlign="middle" text={e.title || (e.html ? tr("HTML embed") : hostOf(e.url))}
        fontSize={13} fontStyle="600" fill={e.textColor ?? P.ink} wrap="none" ellipsis listening={false} />
      {byW > 0 && <Text x={e.width - byW - room - 4} y={0} width={byW} height={H} verticalAlign="middle" align="right" text={by} fontSize={11} fill={P.faint}
        wrap="none" ellipsis listening={false} />}
      {bodyH > 70 && <Text x={0} y={H} width={e.width} height={bodyH} align="center" verticalAlign="middle" lineHeight={1.5}
        text={`▶\n${e.html ? tr("Interactive embed") : tr("Live page")}`} fontSize={13} fill={P.faint} listening={false} />}
    </>
  );
}

/**
 * A Google file: a bar with its kind's mark and its title, over where the file shows. The file itself is a frame laid over the
 * board by GoogleEmbeds (the canvas can't draw one); what is drawn here shows through until it loads, when the item is too small
 * on screen for a frame, and in exports.
 */
function GoogleCard({ el: e, P }: { el: EmbedElement; P: typeof SURFACE.light }) {
  const g = e.google!;
  const kind = GOOGLE_KINDS[g.kind] ?? GOOGLE_KINDS.file;
  const H = GOOGLE_HEADER;
  const bodyH = Math.max(0, e.height - H);
  const live = !!googlePreviewUrl(g);
  const big = Math.max(0, Math.min(2.6, (bodyH - 60) / 30, (e.width - 40) / 30));
  return (
    <>
      <Rect width={e.width} height={e.height} fill={P.paper} stroke={e.stroke} cornerRadius={10}
        shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.08} shadowBlur={10} shadowOffsetY={3} />
      <Rect x={1} y={H} width={Math.max(0, e.width - 2)} height={Math.max(0, bodyH - 1)} fill={P.header} cornerRadius={[0, 0, 9, 9]} listening={false} />
      <Line points={[0.5, H, e.width - 0.5, H]} stroke={P.line} strokeWidth={1} listening={false} />
      <Group x={10} y={9} listening={false}>
        <Rect width={22} height={22} cornerRadius={5} fill={kind.color} />
        <Path data={GOOGLE_ICONS[g.kind] ?? GOOGLE_ICONS.file} stroke="#ffffff" strokeWidth={1.5} lineCap="round" lineJoin="round" />
      </Group>
      <Text x={40} y={13} width={Math.max(0, e.width - 40 - (live ? 78 : 44))} text={e.title || tr(kind.label)} fontSize={14} fontStyle="600"
        fill={e.textColor ?? P.ink} wrap="none" ellipsis listening={false} />
      {big >= 1 && (
        <Group x={e.width / 2 - 11 * big} y={H + bodyH / 2 - 11 * big - 16} scaleX={big} scaleY={big} opacity={0.9} listening={false}>
          <Rect width={22} height={22} cornerRadius={5} fill={kind.color} />
          <Path data={GOOGLE_ICONS[g.kind] ?? GOOGLE_ICONS.file} stroke="#ffffff" strokeWidth={1.5} lineCap="round" lineJoin="round" />
        </Group>
      )}
      {bodyH >= 34 && (
        <Text x={12} y={big >= 1 ? H + bodyH / 2 + 11 * big - 4 : H} width={Math.max(0, e.width - 24)} height={big >= 1 ? 34 : bodyH}
          align="center" verticalAlign={big >= 1 ? "top" : "middle"} fontSize={12} lineHeight={1.35} fill={P.muted} wrap="word" ellipsis listening={false}
          text={`${tr(kind.label)}\n${tr("Double-click to open it in Google")}`} />
      )}
    </>
  );
}

const RATING_CHIP: Record<MovieRating["source"], { bg: string; ink: string }> = {
  IMDb: { bg: "#f5c518", ink: "#000000" },
  Letterboxd: { bg: "#202830", ink: "#40bcf4" },
  MUBI: { bg: "#001489", ink: "#ffffff" },
  "Rotten Tomatoes": { bg: "#fa320a", ink: "#ffffff" },
  Metacritic: { bg: "#00ce7a", ink: "#000000" },
  TMDB: { bg: "#0d253f", ink: "#01b4e4" },
};

/** A movie card (Movies plug-in): the poster, the title and year, a chip per rating, then as many details as fit. */
function MovieCard({ el: e, movie: m, P }: { el: EmbedElement; movie: Movie; P: typeof SURFACE.light }) {
  const pic = useImage(e.image ?? "");
  const L = movieCardLayout(m, e.width, e.height);
  const { poster: po, text: t } = L;
  let crop: { x: number; y: number; width: number; height: number } | undefined;
  if (pic && po.height > 0) {
    const want = po.width / po.height, have = pic.width / pic.height;
    crop = have > want
      ? { x: (pic.width - pic.height * want) / 2, y: 0, width: pic.height * want, height: pic.height }
      : { x: 0, y: (pic.height - pic.width / want) / 2, width: pic.width, height: pic.width / want };
  }
  // Rows of chips that run past the card's bottom are left out.
  const chips = ratingChips(m, t.width).chips.filter((c) => L.ratingsY + c.y + 20 <= e.height - 6);
  return (
    <>
      <Rect width={e.width} height={e.height} fill={P.paper} stroke={e.stroke} cornerRadius={10}
        shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.08} shadowBlur={10} shadowOffsetY={3} />
      {po.height > 0 && (
        <Group x={po.x} y={po.y} listening={false}
          clipFunc={(ctx) => { ctx.beginPath(); ctx.roundRect(0, 0, po.width, po.height, 6); ctx.closePath(); }}>
          <Rect width={po.width} height={po.height} fill={P.header} />
          {pic ? <KImage image={pic} crop={crop} width={po.width} height={po.height} />
            : <Text width={po.width} height={po.height} align="center" verticalAlign="middle" text="🎬" fontSize={Math.min(po.width, po.height) * 0.3} />}
        </Group>
      )}
      <Text x={t.x} y={t.y} width={t.width} height={38} text={m.year ? `${m.title} (${m.year})` : m.title} fontSize={15} fontStyle="600"
        fill={e.textColor ?? P.ink} wrap="word" ellipsis lineHeight={1.2} listening={false} />
      {chips.map(({ r, label, x, y, w }) => (
        <Group key={r.source} x={t.x + x} y={L.ratingsY + y} listening={false}>
          <Rect width={w} height={20} cornerRadius={4} fill={RATING_CHIP[r.source].bg} />
          <Text x={7} y={4} text={label} fontSize={11} fontStyle="700" fill={RATING_CHIP[r.source].ink} />
          <Text y={4} width={w - 7} align="right" text={r.value} fontSize={11} fill={RATING_CHIP[r.source].ink} wrap="none" />
        </Group>
      ))}
      {L.rows.map((row) => (
        <Group key={row.label} y={row.y} listening={false}>
          <Text x={t.x} width={L.labelW - 6} text={row.label} fontSize={12} fill={P.faint} wrap="none" ellipsis />
          <Text x={t.x + L.labelW} width={t.width - L.labelW} height={row.lines * 15} text={row.value} fontSize={12} lineHeight={1.25}
            fill={e.textColor ?? P.ink} wrap="word" ellipsis />
        </Group>
      ))}
    </>
  );
}

function LinkCard({ el: e, P }: { el: EmbedElement; P: typeof SURFACE.light }) {
  if (e.chip) {
    // A pill under another item: one line, as tall as the box allows.
    return (
      <>
        <Rect width={e.width} height={e.height} fill={P.paper} stroke={P.rule} strokeWidth={Math.max(0.5, e.height / 30)} cornerRadius={e.height / 2} />
        <Text width={e.width} height={e.height} padding={e.height * 0.25} align="center" verticalAlign="middle" text={`↗ ${e.title || hostOf(e.url)}`}
          fontSize={e.height * 0.46} fontStyle="600" fill={e.textColor ?? LINK_ACCENT} wrap="none" ellipsis listening={false} />
      </>
    );
  }
  const video = /youtube\.com|youtu\.be|vimeo\.com|loom\.com/.test(e.url);
  const file = e.url.startsWith("/api/assets/");
  const keystone = isKeystoneEmbed(e.url);
  // An artifact page on claude.ai can't be shown inside another site, so its card says how it opens instead.
  const claude = isClaudeArtifactLink(e.url);
  const icon = file ? "📄" : video ? "▶" : keystone ? "⬢" : claude ? "✳" : /figma\.com/.test(e.url) ? "✦" : /maps\.|goo\.gl\/maps/.test(e.url) ? "⌖" : "🔗";
  const pic = useImage(e.image ?? "");
  const side = Math.max(0, e.height - 24);
  // A picture gets a wider, landscape frame (most previews are 1.91:1 or 16:9), but leaves the text at least half the card.
  const thumbW = pic ? Math.max(side, Math.min(Math.round(side * 16 / 9), Math.round(e.width * 0.5) - 12)) : side;
  const textX = 12 + thumbW + 12;
  const textW = Math.max(0, e.width - textX - 12);
  let crop: { x: number; y: number; width: number; height: number } | undefined;
  if (pic && side > 0) {
    // Cover the frame, cropping the middle of the picture.
    const want = thumbW / side, have = pic.width / pic.height;
    crop = have > want
      ? { x: (pic.width - pic.height * want) / 2, y: 0, width: pic.height * want, height: pic.height }
      : { x: 0, y: (pic.height - pic.width / want) / 2, width: pic.width, height: pic.width / want };
  }
  return (
    <>
      <Rect width={e.width} height={e.height} fill={P.paper} stroke={e.stroke} cornerRadius={10}
        shadowColor="#0f172a" shadowForStrokeEnabled={false} shadowOpacity={0.08} shadowBlur={10} shadowOffsetY={3} />
      {pic ? (
        <Group x={12} y={12} listening={false}
          clipFunc={(ctx) => { ctx.beginPath(); ctx.roundRect(0, 0, thumbW, side, 8); ctx.closePath(); }}>
          <Rect width={thumbW} height={side} fill={P.header} />
          <KImage image={pic} crop={crop} width={thumbW} height={side} />
          {video && (
            <>
              <Ellipse x={thumbW / 2} y={side / 2} radiusX={side * 0.2} radiusY={side * 0.2} fill="rgba(15,23,42,0.6)" />
              <Path x={thumbW / 2} y={side / 2} data={`M${-side * 0.06} ${-side * 0.09} L${side * 0.1} 0 L${-side * 0.06} ${side * 0.09} Z`} fill="#ffffff" />
            </>
          )}
        </Group>
      ) : (
        <>
          <Rect x={12} y={12} width={side} height={side} cornerRadius={8} fill={video ? "#fee2e2" : claude ? "#fbeee6" : "#e0f2fe"} listening={false} />
          <Text x={12} y={12} width={side} height={side} align="center" verticalAlign="middle" text={icon}
            fontSize={side * 0.4} fill={video ? "#dc2626" : claude ? "#c2643f" : "#0369a1"} listening={false} />
        </>
      )}
      <Text x={textX} y={16} width={textW} text={e.title || e.url} fontSize={15} fontStyle="600"
        fill={e.textColor ?? P.ink} wrap="word" ellipsis height={40} listening={false} />
      <Text x={textX} y={60} width={textW} text={claude ? tr("Claude doesn't let other sites show this artifact, so it can't run on the board. Double-click to open it in a new tab.") : e.description ?? ""} fontSize={12} fill={P.muted}
        ellipsis wrap="word" height={Math.max(0, e.height - 92)} listening={false} />
      <Text x={textX} y={e.height - 26} width={textW} text={claude ? `↗ ${tr("Opens in Claude")}` : e.site || hostOf(e.url)} fontSize={11} fill={claude ? LINK_ACCENT : P.faint}
        ellipsis wrap="none" listening={false} />
    </>
  );
}

export const CARD_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  todo: { label: "To do", color: "#475569", bg: "#f1f5f9" },
  doing: { label: "In progress", color: "#2563eb", bg: "#dbeafe" },
  blocked: { label: "Blocked", color: "#dc2626", bg: "#fee2e2" },
  done: { label: "Done", color: "#16a34a", bg: "#dcfce7" },
};

function initials(name: string) {
  return name.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
}

function formatDue(d: string) {
  const dt = new Date(`${d}T00:00:00`);
  return isNaN(dt.getTime()) ? d : dt.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function hostOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}
