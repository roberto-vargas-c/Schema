"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import type { VideoElement } from "@/lib/board/types";
import { formatTime } from "./CropDialog";
import { trimRange } from "./VideoTrim";
import { tr } from "@/lib/i18n";

/** The opened video. A cropped or trimmed one plays only its kept part, with its own controls (the browser's would be
 *  cut off by the crop and would run past the trim); "Show whole video" switches to the original with the browser's controls. */
export function VideoPlayer({ el, canEdit }: { el: VideoElement; canEdit: boolean }) {
  const [whole, setWhole] = useState(false);
  const c = el.crop ?? (el.trim ? { x: 0, y: 0, width: 1, height: 1 } : undefined);
  const noSave = canEdit ? undefined : (e: React.MouseEvent) => e.preventDefault();
  if (!c || whole) {
    return (
      <div className="space-y-2">
        <video src={el.src} controls autoPlay playsInline className="max-h-[80vh] w-full rounded-lg bg-black"
          controlsList={canEdit ? undefined : "nodownload"} onContextMenu={noSave} />
        {c && <button className="text-sm text-white/80 underline hover:text-white" onClick={() => setWhole(false)}>{el.crop ? tr("Show cropped") : tr("Show trimmed")}</button>}
      </div>
    );
  }
  return <CroppedVideo el={el} crop={c} onWhole={() => setWhole(true)} onContextMenu={noSave} />;
}

/** Plays only the kept part of a video: the crop box (the whole frame when it is only trimmed) between the trim times. */
function CroppedVideo({ el, crop, onWhole, onContextMenu }: {
  el: VideoElement; crop: NonNullable<VideoElement["crop"]>; onWhole: () => void; onContextMenu?: (e: React.MouseEvent) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);

  const { start, end } = trimRange(el, duration);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (el.trim) v.currentTime = el.trim.start;
    // Start playing like the uncropped player does; iPhone may refuse sound without a tap, so fall back to muted.
    v.play().catch(() => { v.muted = true; setMuted(true); v.play().catch(() => {}); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) {
      if (v.currentTime < start || v.currentTime >= end - 0.05) v.currentTime = start;
      v.play().catch(() => {});
    } else v.pause();
  };
  // Shown part's shape in pixels; the box keeps it and the video inside is scaled up and shifted so only that part shows.
  const aspect = nat ? (crop.width * nat.w) / (crop.height * nat.h) : el.width / el.height;

  return (
    <div className="space-y-2">
      <div className="mx-auto overflow-hidden rounded-lg bg-black" style={{ aspectRatio: String(aspect), maxHeight: "74vh", maxWidth: "100%", width: `min(100%, calc(74vh * ${aspect}))` }}>
        <div className="relative h-full w-full" onClick={toggle} onContextMenu={onContextMenu}>
          <video ref={ref} src={el.src} playsInline muted={muted} preload="auto" className="absolute max-w-none"
            style={{ width: `${100 / crop.width}%`, height: `${100 / crop.height}%`, left: `${(-crop.x / crop.width) * 100}%`, top: `${(-crop.y / crop.height) * 100}%`, objectFit: "fill" }}
            onLoadedMetadata={(e) => { const v = e.currentTarget; setNat({ w: v.videoWidth, h: v.videoHeight }); setDuration(Number.isFinite(v.duration) ? v.duration : 0); }}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (!v.paused && v.currentTime >= end) { v.pause(); v.currentTime = end; }
              setTime(v.currentTime);
            }}
            onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
        </div>
      </div>
      <div className="flex items-center gap-3 text-white">
        <button className="rounded-md p-1.5 hover:bg-white/10" aria-label={playing ? tr("Pause") : tr("Play")} title={playing ? tr("Pause") : tr("Play")} onClick={toggle}>
          {playing ? <Pause size={18} /> : <Play size={18} />}
        </button>
        <input type="range" min={0} max={Math.max(0, (Number.isFinite(end) ? end : 0) - start)} step={0.05} value={Math.max(0, time - start)} aria-label={tr("Position")} className="min-w-0 flex-1 accent-brand-500"
          onChange={(e) => { const t = start + Number(e.target.value); setTime(t); if (ref.current) ref.current.currentTime = t; }} />
        <span className="text-sm tabular-nums">{formatTime(time - start)} / {formatTime(Number.isFinite(end) ? end - start : 0)}</span>
        <button className="rounded-md p-1.5 hover:bg-white/10" aria-label={muted ? tr("Unmute") : tr("Mute")} title={muted ? tr("Unmute") : tr("Mute")} onClick={() => setMuted((m) => !m)}>
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
        <button className="whitespace-nowrap text-sm text-white/80 underline hover:text-white" onClick={onWhole}>{tr("Show whole video")}</button>
      </div>
    </div>
  );
}
