"use client";

import type { BoardElement, EmbedElement, FolderElement, GenElement, FolderFile, ImageElement, ModelElement, VideoElement } from "@/lib/board/types";
import { tr } from "@/lib/i18n";
import { cropRect, exportName, exportSize, pdfPageSize, IMAGE_FORMATS, type ImageExport } from "@/lib/board/imageExport";

/** How a picture is shown on the board, so a converted copy looks the same: its crop and mirroring. */
type Look = { crop?: ImageElement["crop"]; flipX?: boolean; flipY?: boolean };

/** Something in the selection that can be saved as a file: a stored file, a PDF rebuilt from its pages, or a folder as a .zip. */
export type Download = { url: string; name: string; /** A picture, which can be saved in another format. */ picture?: Look } | { pages: ImageElement[]; name: string } | { zip: FolderFile[]; name: string };

const ASSET = /^\/api\/assets\/([0-9a-f]+)/;
const isPage = (e: BoardElement): e is ImageElement => e.type === "image" && !!(e as ImageElement).plan?.page;

/** Files behind the selected images, videos, file cards and PDF pages (each PDF once, whichever of its pages are selected). */
export function downloadsFor(selected: BoardElement[], all: BoardElement[]): Download[] {
  const out: Download[] = [];
  const seenPdf = new Set<string>();
  for (const el of selected) {
    if (isPage(el)) {
      const plan = el.plan!;
      const key = plan.source ?? `name:${plan.name}`;
      if (seenPdf.has(key)) continue;
      seenPdf.add(key);
      const name = `${plan.name || "document"}.pdf`;
      if (plan.source) out.push({ url: plan.source, name });
      else {
        // PDFs placed before the original file was kept: put the pages back together.
        const pages = all.filter((e): e is ImageElement => isPage(e) && !e.plan!.source && e.plan!.name === plan.name)
          .sort((a, b) => a.plan!.page! - b.plan!.page!);
        out.push({ pages, name });
      }
    } else if (el.type === "image") {
      const img = el as ImageElement;
      if (img.src) out.push({ url: img.src, name: img.plan?.name || "image", picture: { crop: img.crop, flipX: img.flipX, flipY: img.flipY } });
    } else if (el.type === "gen") {
      // every picture the node has made
      (el as GenElement).pictures?.forEach((g, i) => out.push({ url: g.src, name: `ai-image-${i + 1}`, picture: {} }));
    } else if (el.type === "video") {
      const v = el as VideoElement;
      if (v.src) out.push({ url: v.src, name: v.name || "video" });
    } else if (el.type === "model") {
      const m = el as ModelElement;
      if (m.src) out.push({ url: m.src, name: m.name || "model" });
    } else if (el.type === "folder") {
      const f = el as FolderElement;
      if (f.files?.length) out.push({ zip: f.files, name: `${(f.title || tr("Folder")).trim() || tr("Folder")}.zip` });
    } else if (el.type === "embed" && ASSET.test((el as EmbedElement).url)) {
      const e = el as EmbedElement;
      out.push({ url: e.url, name: e.title || new URL(e.url, location.origin).searchParams.get("name") || "file" });
    }
  }
  return out;
}

/** The address that saves a board file: the asset route checks that the person can edit the board. */
export function downloadUrl(url: string, name: string, boardId: string, shareToken: string | null) {
  const m = ASSET.exec(url);
  if (!m) return url;
  const q = new URLSearchParams({ download: "1", name, board: boardId });
  if (shareToken) q.set("share", shareToken);
  return `/api/assets/${m[1]}?${q}`;
}

/** Whether there are pictures among the downloads (they can be saved in another format). */
export const hasPictures = (items: Download[]) => items.some((d) => "url" in d && !!d.picture);

/** The picture formats this browser can write (PNG and JPG always; WebP and AVIF depend on the browser). */
export function writableFormats(): Set<string> {
  const out = new Set(["original", "png", "jpeg", "pdf"]);
  if (typeof document === "undefined") return out;
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  for (const f of ["webp", "avif"]) if (c.toDataURL(`image/${f}`).startsWith(`data:image/${f}`)) out.add(f);
  return out;
}

/** Saves each download in turn (spaced out so the browser doesn't drop any). Pictures are converted when `as` names a format. */
export async function runDownloads(items: Download[], boardId: string, shareToken: string | null, onProgress?: (msg: string) => void, as?: ImageExport) {
  if (as && as.format !== "original") {
    const pictures = items.filter((d): d is Extract<Download, { url: string }> => "url" in d && !!d.picture);
    items = items.filter((d) => !("url" in d && d.picture));
    if (as.format === "pdf") await savePicturesAsPdf(pictures, boardId, shareToken, as, onProgress);
    else for (const [i, d] of pictures.entries()) {
      if (i) await new Promise((r) => setTimeout(r, 400));
      onProgress?.(pictures.length > 1 ? tr("Converting {v1} of {length}…", { v1: i + 1, length: pictures.length }) : tr("Converting {name}…", { name: d.name }));
      const canvas = await drawPicture(d, boardId, shareToken, as);
      const f = IMAGE_FORMATS.find((x) => x.id === as.format)!;
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, f.mime, as.quality));
      if (!blob || blob.type !== f.mime) throw new Error(tr("This browser can't save pictures as {format}.", { format: f.label }));
      saveBlob(blob, exportName(d.name, as.format));
    }
    if (pictures.length && items.length) await new Promise((r) => setTimeout(r, 400));
  }
  for (const [i, d] of items.entries()) {
    if (i) await new Promise((r) => setTimeout(r, 400));
    if ("url" in d) {
      if (ASSET.test(d.url)) {
        // Check first, so a refused download shows a message instead of an error page.
        const href = downloadUrl(d.url, d.name, boardId, shareToken);
        const res = await fetch(href, { method: "HEAD" });
        if (res.status === 403) throw new Error(tr("Only editors can download files from this board."));
        if (!res.ok) throw new Error(`Couldn't download ${d.name}.`);
        save(href, d.name);
      } else if (d.url.startsWith("data:")) save(d.url, d.name);
      else window.open(d.url, "_blank", "noopener,noreferrer");
    } else if ("zip" in d) {
      await saveZip(d.zip, d.name, boardId, shareToken, onProgress);
    } else {
      onProgress?.(tr("Preparing {name}…", { name: d.name }));
      const blob = await pagesToPdf(d.pages);
      const href = URL.createObjectURL(blob);
      save(href, d.name);
      setTimeout(() => URL.revokeObjectURL(href), 60_000);
    }
  }
}

/** Fetches a folder's files (the server checks each one may be downloaded) and saves them as one .zip. */
export async function saveZip(files: FolderFile[], name: string, boardId: string, shareToken: string | null, onProgress?: (msg: string) => void) {
  if (files.length === 1) {
    const f = files[0];
    const href = downloadUrl(f.url, f.name, boardId, shareToken);
    const res = await fetch(href, { method: "HEAD" });
    if (res.status === 403) throw new Error(tr("Only editors can download files from this board."));
    if (!res.ok) throw new Error(`Couldn't download ${f.name}.`);
    save(href, f.name);
    return;
  }
  const { makeZip } = await import("@/lib/board/zip");
  const entries: { name: string; data: Uint8Array; modified?: Date }[] = [];
  for (const [i, f] of files.entries()) {
    onProgress?.(tr("Packing {name}: {v1} of {length}…", { name, v1: i + 1, length: files.length }));
    const res = await fetch(downloadUrl(f.url, f.name, boardId, shareToken));
    if (res.status === 403) throw new Error(tr("Only editors can download files from this board."));
    if (!res.ok) throw new Error(`Couldn't download ${f.name}.`);
    const added = new Date(f.added);
    entries.push({ name: f.name, data: new Uint8Array(await res.arrayBuffer()), modified: Number.isNaN(added.getTime()) ? undefined : added });
  }
  const href = URL.createObjectURL(makeZip(entries));
  save(href, name);
  onProgress?.(tr("{name} is downloading.", { name }));
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

export function saveBlob(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  save(href, name);
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

/** The bytes of a picture on the board: board files go through the asset route, which checks the person may download them. */
async function pictureBlob(d: { url: string; name: string }, boardId: string, shareToken: string | null): Promise<Blob> {
  const href = ASSET.test(d.url) ? downloadUrl(d.url, d.name, boardId, shareToken) : d.url;
  let res: Response;
  try {
    res = await fetch(href);
  } catch {
    throw new Error(tr("Couldn't convert {name}. Download the original file instead.", { name: d.name }));
  }
  if (res.status === 403) throw new Error(tr("Only editors can download files from this board."));
  if (!res.ok) throw new Error(`Couldn't download ${d.name}.`);
  return res.blob();
}

/** Draws a picture as it shows on the board (cropped and mirrored), at the chosen size. JPG and PDF get a white ground. */
async function drawPicture(d: { url: string; name: string; picture?: Look }, boardId: string, shareToken: string | null, as: ImageExport): Promise<HTMLCanvasElement> {
  const blob = await pictureBlob(d, boardId, shareToken);
  const src = URL.createObjectURL(blob);
  try {
    const img = new window.Image();
    await new Promise((r, j) => { img.onload = r; img.onerror = () => j(new Error(tr("Couldn't read {name} as a picture.", { name: d.name }))); img.src = src; });
    // An SVG without a size of its own reports 0: draw it at a sensible size instead.
    const nw = img.naturalWidth || 2048, nh = img.naturalHeight || 2048;
    const part = cropRect(nw, nh, d.picture?.crop);
    const size = exportSize(part.width, part.height, as.maxSide);
    const canvas = document.createElement("canvas");
    canvas.width = size.width; canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error(tr("This picture is too large to convert here."));
    if (as.format === "jpeg" || as.format === "pdf") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, size.width, size.height); }
    ctx.imageSmoothingQuality = "high";
    ctx.translate(d.picture?.flipX ? size.width : 0, d.picture?.flipY ? size.height : 0);
    ctx.scale(d.picture?.flipX ? -1 : 1, d.picture?.flipY ? -1 : 1);
    ctx.drawImage(img, part.x, part.y, part.width, part.height, 0, 0, size.width, size.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** Puts the pictures in one PDF, a page each, named after the picture when there is only one. */
async function savePicturesAsPdf(pictures: { url: string; name: string; picture?: Look }[], boardId: string, shareToken: string | null, as: ImageExport, onProgress?: (msg: string) => void) {
  if (!pictures.length) return;
  const { jsPDF } = await import("jspdf");
  let pdf: InstanceType<typeof jsPDF> | null = null;
  for (const [i, d] of pictures.entries()) {
    onProgress?.(pictures.length > 1 ? tr("Converting {v1} of {length}…", { v1: i + 1, length: pictures.length }) : tr("Converting {name}…", { name: d.name }));
    const canvas = await drawPicture(d, boardId, shareToken, as);
    const page = pdfPageSize(canvas.width, canvas.height);
    const orientation = page.width > page.height ? "landscape" : "portrait";
    if (!pdf) pdf = new jsPDF({ unit: "pt", format: [page.width, page.height], orientation, compress: true });
    else pdf.addPage([page.width, page.height], orientation);
    pdf.addImage(canvas.toDataURL("image/jpeg", as.quality), "JPEG", 0, 0, page.width, page.height, undefined, "FAST");
  }
  saveBlob(pdf!.output("blob"), pictures.length === 1 ? exportName(pictures[0].name, "pdf") : tr("Pictures") + ".pdf");
}

function save(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function pagesToPdf(pages: ImageElement[]): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  let pdf: InstanceType<typeof jsPDF> | null = null;
  for (const pg of pages) {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = pg.src; });
    // Sheets are PNG, WebP or JPEG; redraw them as JPEG, which every PDF reader understands.
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    const data = canvas.toDataURL("image/jpeg", 0.92);
    const w = pg.plan?.paperWidthPt ?? pg.width;
    const h = w * (img.naturalHeight / img.naturalWidth);
    const orientation = w > h ? "landscape" : "portrait";
    if (!pdf) pdf = new jsPDF({ unit: "pt", format: [w, h], orientation, compress: true });
    else pdf.addPage([w, h], orientation);
    pdf.addImage(data, "JPEG", 0, 0, w, h, undefined, "FAST");
  }
  if (!pdf) throw new Error(tr("The PDF has no pages."));
  return pdf.output("blob");
}
