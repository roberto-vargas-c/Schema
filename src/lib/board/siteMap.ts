import { tr } from "@/lib/i18n";
// Site map for the Site analysis plug-in: a place search (OpenStreetMap's Nominatim) and a north-up map picture stitched from
// map tiles (OpenStreetMap, or Esri's World Imagery for the satellite style), with its real scale. The browser asks for them
// itself, as their usage policies allow: once per click for the picture, and as you pan or zoom inside a placed map.

export type Place = { name: string; lat: number; lon: number };

/** "45.46, 9.19" (or with a space / semicolon) as a place; null when the text isn't coordinates. */
export function parseLatLon(text: string): Place | null {
  const m = text.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  if (Math.abs(lat) > 85 || Math.abs(lon) > 180) return null;
  return { name: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, lat, lon };
}

export async function searchPlaces(q: string): Promise<Place[]> {
  const coords = parseLatLon(q);
  if (coords) return [coords];
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`;
  const r = await fetch(url, { headers: { "accept-language": navigator.language || "en" } });
  if (!r.ok) throw new Error(`The place search answered ${r.status}. Try again in a moment`);
  const j = (await r.json()) as { display_name: string; lat: string; lon: string }[];
  return j.map((p) => ({ name: p.display_name, lat: Number(p.lat), lon: Number(p.lon) }));
}

export const TILE = 256;
const EARTH = 156543.03392; // meters per pixel at zoom 0 on the equator

/** How a map looks. Light and dark are OpenStreetMap's own tiles, recolored. */
export type MapStyle = "streets" | "light" | "dark" | "satellite";

type Filter = ["grayscale" | "invert" | "contrast" | "brightness", number];
type StyleDef = { label: string; credit: string; maxZoom: number; tile: (z: number, x: number, y: number) => string; filter?: Filter[]; ground: string };
const OSM = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
export const MAP_STYLES: Record<MapStyle, StyleDef> = {
  streets: { label: "Streets", credit: "Map data © OpenStreetMap contributors", maxZoom: 19, tile: OSM, ground: "#f2efe9" },
  light: {
    label: "Light", credit: "Map data © OpenStreetMap contributors", maxZoom: 19, tile: OSM, ground: "#ececec",
    filter: [["grayscale", 1], ["contrast", 0.7], ["brightness", 1.15]],
  },
  dark: {
    label: "Dark", credit: "Map data © OpenStreetMap contributors", maxZoom: 19, tile: OSM, ground: "#1e1e1e",
    filter: [["grayscale", 1], ["invert", 1], ["contrast", 0.8], ["brightness", 0.8]],
  },
  satellite: {
    label: "Satellite", credit: "Imagery © Esri, Maxar, Earthstar Geographics and the GIS user community", maxZoom: 19, ground: "#1f2937",
    tile: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
  },
};
export const MAP_STYLE_IDS = Object.keys(MAP_STYLES) as MapStyle[];
export const isMapStyle = (v: unknown): v is MapStyle => typeof v === "string" && v in MAP_STYLES;

/** The style's recoloring as a CSS filter, for showing tiles live (the same steps as `recolor`). */
export function cssFilter(style: MapStyle): string | undefined {
  return MAP_STYLES[style].filter?.map(([f, v]) => `${f}(${v})`).join(" ");
}

/** Recolors pixels in place, the way the CSS filter functions of the same names do. */
export function recolor(px: Uint8ClampedArray, filter: Filter[]) {
  for (let i = 0; i < px.length; i += 4) {
    let r = px[i], g = px[i + 1], b = px[i + 2];
    for (const [f, v] of filter) {
      if (f === "grayscale") { const l = 0.2126 * r + 0.7152 * g + 0.0722 * b; r = g = b = l * v + r * (1 - v); }
      else if (f === "invert") { r = v * (255 - r) + (1 - v) * r; g = v * (255 - g) + (1 - v) * g; b = v * (255 - b) + (1 - v) * b; }
      else if (f === "contrast") { const o = 127.5 * (1 - v); r = Math.min(255, Math.max(0, r * v + o)); g = Math.min(255, Math.max(0, g * v + o)); b = Math.min(255, Math.max(0, b * v + o)); }
      else { r = Math.min(255, r * v); g = Math.min(255, g * v); b = Math.min(255, b * v); }
    }
    px[i] = r; px[i + 1] = g; px[i + 2] = b;
  }
}

/** Web Mercator: a place as fractions (0–1) of the world map, x eastward from 180° W, y southward from the top. */
export function toMercator(lat: number, lon: number) {
  const latR = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
  return { x: (lon + 180) / 360, y: (1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2 };
}
export function fromMercator(x: number, y: number) {
  const lon = (((x * 360) % 360) + 360) % 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
  return { lat, lon };
}
/** Meters per pixel of a map at (fractional) zoom `z`, at a latitude. */
export const metersPerPx = (lat: number, z: number) => (EARTH * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
/** The (fractional) zoom at which `px` pixels show `widthM` meters. */
export const zoomForWidth = (lat: number, widthM: number, px: number) => Math.log2((EARTH * Math.cos((lat * Math.PI) / 180) * px) / widthM);

/** What a site map shows: where it is centered, how many meters across, in which style, and the site's pin. */
export type SiteView = { lat: number; lon: number; widthM: number; style: MapStyle; pin?: { lat: number; lon: number } };

/**
 * A north-up map `widthM` meters across, centered on `lat, lon`, with a pin on the site. Its longer side is `px` pixels, and its
 * shape is `aspect` (width / height). Returns the PNG and the meters per pixel of the picture.
 */
export async function renderSiteMap(view: SiteView, aspect = 1, px = 1024): Promise<{ blob: Blob; metersPerPx: number }> {
  const def = MAP_STYLES[view.style] ?? MAP_STYLES.streets;
  const w = Math.round(aspect >= 1 ? px : px * aspect), h = Math.round(aspect >= 1 ? px / aspect : px);
  const z = Math.max(1, Math.min(def.maxZoom, Math.floor(zoomForWidth(view.lat, view.widthM, w))));
  const n = 2 ** z, world = TILE * n;
  const c = toMercator(view.lat, view.lon);
  const spanX = view.widthM / metersPerPx(view.lat, z), k = w / spanX, spanY = h / k; // in tile pixels
  const x0 = c.x * world - spanX / 2, y0 = c.y * world - spanY / 2;
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = def.ground;
  ctx.fillRect(0, 0, w, h);
  const jobs: Promise<void>[] = [];
  let failed = 0;
  for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + spanY) / TILE); ty++) {
    for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + spanX) / TILE); tx++) {
      if (ty < 0 || ty >= n) continue;
      const wx = ((tx % n) + n) % n;
      jobs.push((async () => {
        try {
          const r = await fetch(def.tile(z, wx, ty), { mode: "cors" });
          if (!r.ok) throw new Error(String(r.status));
          const bmp = await createImageBitmap(await r.blob());
          ctx.drawImage(bmp, (tx * TILE - x0) * k, (ty * TILE - y0) * k, TILE * k + 0.5, TILE * k + 0.5);
          bmp.close();
        } catch { failed++; }
      })());
    }
  }
  await Promise.all(jobs);
  if (failed === jobs.length) throw new Error(`Couldn't load the ${def.label.toLowerCase()} map. Check the connection and try again`);
  if (def.filter) {
    const img = ctx.getImageData(0, 0, w, h);
    recolor(img.data, def.filter);
    ctx.putImageData(img, 0, 0);
  }
  // the site pin, where the site is (off the picture when the map was panned away from it)
  if (view.pin) {
    const p = toMercator(view.pin.lat, view.pin.lon);
    const sx = (p.x * world - x0) * k, sy = (p.y * world - y0) * k, r = Math.max(w, h) * 0.014;
    if (sx > -r && sy > -r && sx < w + r && sy < h + r) {
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fillStyle = "#e11d48"; ctx.fill();
      ctx.lineWidth = r * 0.45; ctx.strokeStyle = "#ffffff"; ctx.stroke();
    }
  }
  const blob = await new Promise<Blob>((ok, fail) => cv.toBlob((b) => (b ? ok(b) : fail(new Error(tr("Couldn't draw the map")))), "image/png"));
  return { blob, metersPerPx: view.widthM / w };
}

/** "500 m" / "1.2 km". */
export function formatWidth(m: number) {
  if (m >= 1000) return `${Number((m / 1000).toFixed(m >= 10000 ? 0 : 1))} km`;
  return `${Math.round(m >= 100 ? m / 10 : m) * (m >= 100 ? 10 : 1)} m`;
}

/** The line under a site map. */
export const mapCaption = (view: SiteView) => tr("{v0} across, north up. {credit}", { v0: formatWidth(view.widthM), credit: tr(MAP_STYLES[view.style].credit) });
