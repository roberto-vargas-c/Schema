"use client";

import { useEffect, useRef, useState } from "react";
import { Ban, ImagePlus } from "lucide-react";
import { tr } from "@/lib/i18n";
import { SCENES, drawScene, type SceneId } from "@/lib/board/callScenes";
import { MASKS, drawMask, type MaskId } from "@/lib/board/callMasks";
import { PHOTOS, photoUrl, readBackgroundImage, saveBackgroundImage, type PhotoId } from "./callEffects";
import type { CallApi } from "./Call";

const sceneName = (id: SceneId) => ({
  blueprint: tr("Blueprint"), concrete: tr("Concrete"), studio: tr("Studio"), tracing: tr("Tracing paper"), dusk: tr("Dusk"),
})[id];
const photoName = (id: PhotoId) => ({
  studio: tr("Design studio"), concrete: tr("Concrete room"), library: tr("Library"), loft: tr("City loft"), garden: tr("Garden room"), terrace: tr("Sea terrace"),
})[id];
const maskName = (id: MaskId) => ({
  glasses: tr("Glasses"), shades: tr("Sunglasses"), carnival: tr("Carnival"), cat: tr("Cat"), moustache: tr("Moustache"), hardhat: tr("Hard hat"),
})[id];

const TW = 144, TH = 96;

function SceneThumb({ id }: { id: SceneId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = ref.current?.getContext("2d"); if (c) drawScene(c, id, TW, TH); }, [id]);
  return <canvas ref={ref} width={TW} height={TH} className="h-full w-full" />;
}

/** A plain face to show a mask on: just the mesh points the masks use, where a face looking at the camera has them. */
const FACE: [number, number, number][] = [
  [33, 0.4, 0.5], [133, 0.46, 0.5], [362, 0.54, 0.5], [263, 0.6, 0.5], [10, 0.5, 0.3], [4, 0.5, 0.63], [2, 0.5, 0.66], [0, 0.5, 0.72], [234, 0.33, 0.54], [454, 0.67, 0.54],
];
const FACE_POINTS = (() => {
  const pts = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  FACE.forEach(([i, x, y]) => { pts[i] = { x, y }; });
  return pts;
})();

function MaskThumb({ id }: { id: MaskId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current?.getContext("2d");
    if (!c) return;
    c.fillStyle = "#334155"; c.fillRect(0, 0, TW, TH);
    c.fillStyle = "#e7cdb4";
    c.beginPath(); c.ellipse(TW / 2, TH * 0.57, TH * 0.27, TH * 0.35, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#475569";
    for (const x of [0.43, 0.57]) { c.beginPath(); c.arc(TW * x, TH * 0.5, 2.2, 0, Math.PI * 2); c.fill(); }
    c.strokeStyle = "#b08a70"; c.lineWidth = 1.5; c.lineCap = "round";
    c.beginPath(); c.arc(TW / 2, TH * 0.72, 7, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
    // The face sits in the middle of a square, so its points keep their shape on the wider thumbnail.
    drawMask(c, id, FACE_POINTS.map((p) => ({ x: (TW - TH) / 2 / TW + p.x * (TH / TW), y: p.y })), TW, TH);
  }, [id]);
  return <canvas ref={ref} width={TW} height={TH} className="h-full w-full" />;
}

function Option({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button role="radio" aria-checked={on} title={label} onClick={onClick} className="group flex min-w-0 flex-col items-center gap-0.5">
      <span className={`flex aspect-[3/2] w-full items-center justify-center overflow-hidden rounded-md bg-slate-700 text-slate-200 ring-2 ${on ? "ring-emerald-400" : "ring-transparent group-hover:ring-white/40"}`}>{children}</span>
      <span className={`w-full truncate text-center text-[10px] ${on ? "text-white" : "text-slate-300"}`}>{label}</span>
    </button>
  );
}

/** Pick the background behind me and a mask on my face. What I pick is what everyone in the call sees. */
export function CallEffectsPanel({ call }: { call: CallApi }) {
  const { fx, setFx } = call;
  const [own, setOwn] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => setOwn(readBackgroundImage()), []);
  const bg = (v: string) => setFx({ ...fx, bg: v });
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setFailed(false);
    try { setOwn(await saveBackgroundImage(f)); setFx({ ...fx, bg: "image" }); } catch { setFailed(true); }
  };
  return (
    <div data-call-effects className="relative w-72 max-w-full rounded-lg bg-white/10 p-2">
      {!call.joined?.video && <p className="pb-1.5 text-xs text-amber-300">{tr("Turn the camera on to see these.")}</p>}
      <p className="pb-1 text-xs font-medium text-slate-300">{tr("Background")}</p>
      <div role="radiogroup" aria-label={tr("Background")} className="grid grid-cols-4 gap-x-1.5 gap-y-1">
        <Option on={fx.bg === "none"} label={tr("None")} onClick={() => bg("none")}><Ban size={16} /></Option>
        <Option on={fx.bg === "blur"} label={tr("Blur")} onClick={() => bg("blur")}><span className="h-5 w-5 rounded-full bg-slate-300 blur-[2px]" /></Option>
        <Option on={fx.bg === "blur-strong"} label={tr("Strong blur")} onClick={() => bg("blur-strong")}><span className="h-5 w-5 rounded-full bg-slate-300 blur-[5px]" /></Option>
        {/* Your own picture comes right after the blurs, where it is seen without scrolling. */}
        <Option on={false} label={own ? tr("Change picture") : tr("Upload")} onClick={() => file.current?.click()}>
          <span data-call-upload className="flex h-full w-full items-center justify-center border border-dashed border-slate-400/70 rounded-md"><ImagePlus size={16} /></span>
        </Option>
        {own && (
          <Option on={fx.bg === "image"} label={tr("Your picture")} onClick={() => bg("image")}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={own} alt="" className="h-full w-full object-cover" />
          </Option>
        )}
        {PHOTOS.map((id) => (
          <Option key={id} on={fx.bg === `photo:${id}`} label={photoName(id)} onClick={() => bg(`photo:${id}`)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl(id, true)} alt="" loading="lazy" className="h-full w-full object-cover" />
          </Option>
        ))}
        {SCENES.map((id) => <Option key={id} on={fx.bg === `scene:${id}`} label={sceneName(id)} onClick={() => bg(`scene:${id}`)}><SceneThumb id={id} /></Option>)}
      </div>
      {/* Not display:none: Safari on iPhone opens the photo picker more dependably for an input that is laid out. */}
      <input ref={file} type="file" accept="image/*" tabIndex={-1} aria-hidden className="pointer-events-none absolute h-px w-px opacity-0" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      {failed && <p className="pt-1 text-xs text-rose-300">{tr("Couldn't open that picture.")}</p>}
      <p className="pb-1 pt-2 text-xs font-medium text-slate-300">{tr("Mask")}</p>
      <div role="radiogroup" aria-label={tr("Mask")} className="grid grid-cols-4 gap-x-1.5 gap-y-1">
        <Option on={!fx.mask} label={tr("None")} onClick={() => setFx({ ...fx, mask: null })}><Ban size={16} /></Option>
        {MASKS.map((id) => <Option key={id} on={fx.mask === id} label={maskName(id)} onClick={() => setFx({ ...fx, mask: id })}><MaskThumb id={id} /></Option>)}
      </div>
      <p className="pt-2 text-[11px] leading-snug text-slate-400">{tr("Worked out on this device. The others see your camera with them on.")}</p>
    </div>
  );
}
