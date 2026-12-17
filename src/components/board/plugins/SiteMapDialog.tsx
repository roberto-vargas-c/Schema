"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Loader2, LocateFixed, Minus, Plus } from "lucide-react";
import type { ImageElement } from "@/lib/board/types";
import {
  MAP_STYLES, MAP_STYLE_IDS, TILE, cssFilter, formatWidth, fromMercator, isMapStyle, metersPerPx, toMercator, zoomForWidth,
  type MapStyle, type SiteView,
} from "@/lib/board/siteMap";
import { tr } from "@/lib/i18n";

const MIN_W = 40, MAX_W = 20000; // meters across
type Pt = { x: number; y: number };

/**
 * Inside a site map: drag to pan, scroll or pinch to zoom, pick another style. The live map is drawn from tiles; "Done" hands back
 * the new view, which the caller draws into the map's picture.
 */
export function SiteMapDialog({ el, onApply, onClose }: {
  el: ImageElement; onApply: (view: SiteView) => Promise<void>; onClose: () => void;
}) {
  const start = el.siteMap!;
  const aspect = el.width / el.height;
  const [style, setStyle] = useState<MapStyle>(isMapStyle(start.style) ? start.style : "streets");
  // The center as Web Mercator fractions, and the fractional zoom of the screen view (set once the view's width is known).
  const [center, setCenter] = useState<Pt>(() => toMercator(start.lat, start.lon));
  const [zoom, setZoom] = useState<number | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Pt>());
  const gesture = useRef<{ center: Pt; zoom: number; mid: Pt; dist: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  // The view keeps the map's shape and fills as much of the screen as it can.
  useLayoutEffect(() => {
    const fit = () => {
      const maxW = Math.min(window.innerWidth * 0.92 - 32, 1100), maxH = window.innerHeight - 220;
      const w = Math.max(200, Math.min(maxW, maxH * aspect));
      setSize({ w: Math.round(w), h: Math.round(w / aspect) });
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [aspect]);
  useEffect(() => {
    if (size.w && zoom === null) setZoom(zoomForWidth(start.lat, start.widthM, size.w));
  }, [size.w, zoom, start.lat, start.widthM]);

  const def = MAP_STYLES[style];
  const lat = fromMercator(center.x, center.y).lat;
  const widthM = zoom === null ? start.widthM : metersPerPx(lat, zoom) * size.w;
  /** Zoom limits from the widths a site map may show. */
  const clampZoom = (z: number, la = lat) => Math.min(zoomForWidth(la, MIN_W, size.w), Math.max(zoomForWidth(la, MAX_W, size.w), z));
  const clampCenter = (c: Pt): Pt => ({ x: c.x, y: Math.min(0.97, Math.max(0.03, c.y)) });

  /** Zoom to `z`, keeping the map point under the screen point `at` (from the view's top left) where it is. */
  const zoomAt = (z: number, at: Pt = { x: size.w / 2, y: size.h / 2 }) => {
    if (zoom === null) return;
    const nz = clampZoom(z);
    const before = TILE * 2 ** zoom, after = TILE * 2 ** nz;
    const ox = at.x - size.w / 2, oy = at.y - size.h / 2;
    setCenter((c) => clampCenter({ x: c.x + ox / before - ox / after, y: c.y + oy / before - oy / after }));
    setZoom(nz);
  };

  // Wheel zoom needs a listener that may cancel the page's own scrolling.
  const zoomRef = useRef(zoomAt);
  zoomRef.current = zoomAt;
  const zoomNow = useRef(zoom);
  zoomNow.current = zoom;
  useEffect(() => {
    const node = area.current;
    if (!node) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (zoomNow.current === null) return;
      const r = node.getBoundingClientRect();
      const step = e.deltaMode === 1 ? e.deltaY * 0.05 : e.deltaY * 0.0025;
      zoomRef.current(zoomNow.current - Math.max(-1, Math.min(1, step)), { x: e.clientX - r.left, y: e.clientY - r.top });
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);

  const local = (e: React.PointerEvent): Pt => {
    const r = area.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const beginGesture = () => {
    const pts = [...pointers.current.values()];
    if (!pts.length || zoom === null) { gesture.current = null; return; }
    const mid = { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length };
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    gesture.current = { center, zoom, mid, dist };
  };
  const onDown = (e: React.PointerEvent) => {
    if (busy) return;
    area.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    beginGesture();
  };
  const onMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, local(e));
    const g = gesture.current;
    if (!g) return;
    const pts = [...pointers.current.values()];
    const mid = { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length };
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    const nz = g.dist && dist ? clampZoom(g.zoom + Math.log2(dist / g.dist)) : g.zoom;
    // The map point that was under the gesture's start midpoint follows the midpoint.
    const before = TILE * 2 ** g.zoom, after = TILE * 2 ** nz;
    const px = g.center.x + (g.mid.x - size.w / 2) / before, py = g.center.y + (g.mid.y - size.h / 2) / before;
    setCenter(clampCenter({ x: px - (mid.x - size.w / 2) / after, y: py - (mid.y - size.h / 2) / after }));
    setZoom(nz);
  };
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    beginGesture();
  };

  const backToSite = () => {
    if (!start.pin) return;
    setCenter(toMercator(start.pin.lat, start.pin.lon));
  };
  const done = async () => {
    const c = fromMercator(center.x, center.y);
    setBusy(true); setError(null);
    try {
      await onApply({ lat: c.lat, lon: c.lon, widthM, style, pin: start.pin });
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Couldn't redraw the map"));
      setBusy(false);
    }
  };

  // The tiles on screen, at the nearest whole zoom, scaled to the fractional one.
  const tiles: { key: string; src: string; left: number; top: number; side: number }[] = [];
  let pin: Pt | null = null;
  if (zoom !== null && size.w) {
    const tz = Math.max(1, Math.min(def.maxZoom, Math.round(zoom)));
    const n = 2 ** tz, k = 2 ** (zoom - tz), side = TILE * k;
    const cx = center.x * TILE * n, cy = center.y * TILE * n;
    const x0 = cx - size.w / 2 / k, y0 = cy - size.h / 2 / k;
    for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((cy + size.h / 2 / k) / TILE); ty++) {
      if (ty < 0 || ty >= n) continue;
      for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((cx + size.w / 2 / k) / TILE); tx++) {
        const wx = ((tx % n) + n) % n;
        tiles.push({ key: `${tz}/${tx}/${ty}`, src: def.tile(tz, wx, ty), left: (tx * TILE - x0) * k, top: (ty * TILE - y0) * k, side });
      }
    }
    if (start.pin) {
      const p = toMercator(start.pin.lat, start.pin.lon), world = TILE * 2 ** zoom;
      pin = { x: (p.x - center.x) * world + size.w / 2, y: (p.y - center.y) * world + size.h / 2 };
    }
  }
  const pinOff = !pin || pin.x < 0 || pin.y < 0 || pin.x > size.w || pin.y > size.h;
  const filter = cssFilter(style);
  const mapBtn = "flex h-8 w-8 items-center justify-center rounded-md bg-white/95 text-slate-700 shadow ring-1 ring-slate-900/10 hover:bg-white disabled:opacity-40";

  return (
    <div className="m-scrim fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4" onPointerDown={() => { if (!busy) onClose(); }}>
      <div className="card flex max-w-[96vw] flex-col gap-3 p-4" onPointerDown={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto font-semibold">{el.plan?.name ?? tr("Site map")}</h2>
          <div className="flex gap-1" role="radiogroup" aria-label={tr("Map style")}>
            {MAP_STYLE_IDS.map((id) => (
              <button key={id} role="radio" aria-checked={style === id} onClick={() => setStyle(id)} disabled={busy}
                className={`rounded-md px-2 py-1 text-sm ${style === id ? "bg-brand-50 text-brand-700 ring-1 ring-brand-500" : "hover:bg-slate-100"}`}>
                {tr(MAP_STYLES[id].label)}
              </button>
            ))}
          </div>
        </div>
        <div ref={area} className="relative mx-auto cursor-grab touch-none select-none overflow-hidden rounded-md active:cursor-grabbing"
          style={{ width: size.w, height: size.h, background: def.ground }}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          onDoubleClick={(e) => zoom !== null && zoomAt(zoom + 1, { x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY })}>
          <div className="absolute inset-0" style={{ filter }}>
            {tiles.map((t) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={t.key} src={t.src} alt="" draggable={false} className="pointer-events-none absolute max-w-none"
                style={{ left: t.left, top: t.top, width: t.side + 0.5, height: t.side + 0.5 }} />
            ))}
          </div>
          {pin && !pinOff && (
            <div className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-rose-600 shadow"
              style={{ left: pin.x, top: pin.y }} />
          )}
          <div className="absolute right-2 top-2 flex flex-col gap-1" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
            <button className={mapBtn} title={tr("Zoom in")} disabled={busy} onClick={() => zoom !== null && zoomAt(zoom + 0.5)}><Plus size={16} /></button>
            <button className={mapBtn} title={tr("Zoom out")} disabled={busy} onClick={() => zoom !== null && zoomAt(zoom - 0.5)}><Minus size={16} /></button>
            {start.pin && <button className={mapBtn} title={tr("Back to the site")} disabled={busy} onClick={backToSite}><LocateFixed size={16} /></button>}
          </div>
          <div className="pointer-events-none absolute bottom-1 left-2 right-2 truncate text-[10px] text-slate-700 [text-shadow:0_0_3px_white]">
            {tr(def.credit)}
          </div>
          {busy && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/40">
              <Loader2 className="animate-spin text-slate-700" />
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-600">{tr("{v0} across · drag to pan, scroll or pinch to zoom", { v0: formatWidth(widthM) })}</span>
          {error && <span className="text-xs text-rose-600">{error}</span>}
          <div className="ml-auto flex gap-2">
            <button className="btn-outline" onClick={onClose} disabled={busy}>{tr("Cancel")}</button>
            <button className="btn-primary" onClick={done} disabled={busy || zoom === null}>{busy ? tr("Drawing…") : tr("Done")}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
