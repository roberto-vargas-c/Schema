// Lowers a video's quality in the browser so it fits the board's upload limit. Uses WebCodecs through Mediabunny (Chrome, Edge,
// Firefox 130+, Safari 16.4+ including iPhone). Loaded on demand: only someone adding a heavy video pays for it.
import {
  ALL_FORMATS, BlobSource, BufferTarget, Conversion, ConversionCanceledError, Input, Mp4OutputFormat, Output, Quality, WebMOutputFormat,
  canEncodeAudio, getFirstEncodableVideoCodec,
} from "mediabunny";
import { tr } from "@/lib/i18n";

/** Seconds of video and the sizes it plays at, or why it can't be made smaller here. */
export type ShrinkPlan =
  | { ok: true; duration: number; width: number; height: number; outWidth: number; outHeight: number }
  | { ok: false; reason: string };

/** Share of the limit the encoders aim for: they overshoot a little and the container adds its own bytes. */
const AIM = 0.9;
/** Below this the picture turns to mush, so a longer video is refused instead. */
const MIN_VIDEO_BPS = 150_000;

const supported = () => typeof window !== "undefined" && "VideoEncoder" in window && "VideoDecoder" in window;

/** Audio bitrate for a given total budget: speech stays clear at 64 kbps, music wants a bit more. */
const audioBps = (total: number) => (total >= 1_500_000 ? 128_000 : total >= 600_000 ? 96_000 : 64_000);

/** The longest side for a given video bitrate (never larger than the original). */
function longSideFor(videoBps: number) {
  if (videoBps >= 4_000_000) return 1920;
  if (videoBps >= 1_800_000) return 1280;
  if (videoBps >= 800_000) return 960;
  return 640;
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

type Budget = { videoBps: number; audioBps: number; width: number; height: number; frameRate?: number };

function budgetFor(maxBytes: number, duration: number, w: number, h: number, hasAudio: boolean, fps: number | null, squeeze = 1): Budget | null {
  const total = ((maxBytes * 8 * AIM) / duration) * squeeze;
  const aBps = hasAudio ? audioBps(total) : 0;
  const vBps = total - aBps;
  if (vBps < MIN_VIDEO_BPS) return null;
  const k = Math.min(1, longSideFor(vBps) / Math.max(w, h));
  // 60 fps phone videos spend half their bits on frames nobody misses on a board.
  const frameRate = fps && fps > 31 && vBps < 6_000_000 ? 30 : undefined;
  return { videoBps: Math.round(vBps), audioBps: aBps, width: even(w * k), height: even(h * k), frameRate };
}

async function open(file: Blob) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const video = await input.getPrimaryVideoTrack();
  if (!video) { input.dispose(); return null; }
  const audio = await input.getPrimaryAudioTrack();
  const duration = await input.computeDuration();
  return { input, video, audio, duration };
}

/** Reads the video's length and size and works out what it will become, without encoding anything. */
export async function planShrink(file: Blob, maxBytes: number): Promise<ShrinkPlan> {
  if (!supported()) return { ok: false, reason: tr("this browser can't re-encode videos (try Chrome, Edge, Firefox or Safari 16.4 or later)") };
  let opened: Awaited<ReturnType<typeof open>>;
  try {
    opened = await open(file);
  } catch {
    return { ok: false, reason: tr("this video format can't be read here") };
  }
  if (!opened) return { ok: false, reason: tr("no video track found") };
  const { input, video, audio, duration } = opened;
  try {
    if (!(await video.canDecode())) return { ok: false, reason: tr("this browser can't decode this video's format") };
    if (!(duration > 0)) return { ok: false, reason: tr("couldn't read the video's length") };
    const w = video.displayWidth, h = video.displayHeight;
    const b = budgetFor(maxBytes, duration, w, h, !!audio, null);
    if (!b) {
      const maxMin = Math.floor(((maxBytes * 8 * AIM) / (MIN_VIDEO_BPS + 64_000)) / 60);
      return { ok: false, reason: tr("it's too long to fit (videos up to about {maxMin} minutes can be made smaller)", { maxMin }) };
    }
    return { ok: true, duration, width: w, height: h, outWidth: b.width, outHeight: b.height };
  } finally {
    input.dispose();
  }
}

/** Re-encodes the video to fit under `maxBytes`. Retries with less bitrate if the encoder overshoots. */
export async function shrinkVideo(file: File, maxBytes: number, onProgress: (share: number, retry: number) => void, signal?: AbortSignal): Promise<File> {
  if (!supported()) throw new Error(tr("This browser can't re-encode videos"));
  const base = file.name.replace(/\.[^.]+$/, "") || "video";
  let squeeze = 1;
  for (let attempt = 0; attempt < 3; attempt++) {
    const opened = await open(file);
    if (!opened) throw new Error(tr("No video track found"));
    const { input, video, audio, duration } = opened;
    try {
      const fps = await video.computePacketStats(120).then((s) => s.averagePacketRate).catch(() => null);
      const b = budgetFor(maxBytes, duration, video.displayWidth, video.displayHeight, !!audio, fps, squeeze);
      if (!b) throw new Error(tr("This video is too long to fit"));

      // H.264 in MP4 plays everywhere, iPhones included; WebM only where H.264 can't be encoded.
      const codec = await getFirstEncodableVideoCodec(["avc", "vp9", "vp8"], { width: b.width, height: b.height, bitrate: b.videoBps });
      if (!codec) throw new Error(tr("This browser can't encode video"));
      const mp4 = codec === "avc";
      const audioCodec = mp4 ? "aac" : "opus";
      if (audio && mp4 && !(await canEncodeAudio("aac", { bitrate: b.audioBps }))) {
        // Older Safari and Firefox have no AAC encoder: use the bundled one.
        const { registerAacEncoder } = await import("@mediabunny/aac-encoder");
        registerAacEncoder();
      }

      const target = new BufferTarget();
      const output = new Output({ format: mp4 ? new Mp4OutputFormat({ fastStart: "in-memory" }) : new WebMOutputFormat(), target });
      const conversion = await Conversion.init({
        input, output, tracks: "primary", showWarnings: false,
        video: { codec, width: b.width, height: b.height, fit: "contain", quality: new Quality({ bitrate: b.videoBps }), ...(b.frameRate && { frameRate: b.frameRate }), forceTranscode: true },
        audio: audio ? { codec: audioCodec, quality: new Quality({ bitrate: b.audioBps }), forceTranscode: true } : { discard: true },
      });
      if (!conversion.isValid) throw new Error(tr("This video can't be converted here"));
      // Sound that can't be re-encoded is dropped rather than failing the whole video.
      const leftAudio = audio && !conversion.utilizedTracks.some((t) => t.type === "audio");
      if (!conversion.utilizedTracks.some((t) => t.type === "video")) throw new Error(tr("This browser can't convert this video"));

      conversion.onProgress = (p) => onProgress(Math.min(0.99, p), attempt);
      const abort = () => void conversion.cancel();
      signal?.addEventListener("abort", abort);
      try {
        if (signal?.aborted) await conversion.cancel();
        await conversion.execute();
      } finally {
        signal?.removeEventListener("abort", abort);
      }
      const buf = target.buffer!;
      if (buf.byteLength <= maxBytes) {
        onProgress(1, attempt);
        const out = new File([buf], `${base}.${mp4 ? "mp4" : "webm"}`, { type: mp4 ? "video/mp4" : "video/webm" });
        if (leftAudio) console.warn("videoShrink: the audio track couldn't be re-encoded and was left out");
        return out;
      }
      // Overshot (some hardware encoders treat the bitrate as a hint): aim lower by how much it missed, plus a margin.
      squeeze *= (maxBytes * AIM) / buf.byteLength;
    } catch (e) {
      if (e instanceof ConversionCanceledError) throw new DOMException("Canceled", "AbortError");
      throw e;
    } finally {
      input.dispose();
    }
  }
  throw new Error(tr("Couldn't get this video under the limit"));
}
