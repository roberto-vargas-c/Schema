import { Clip } from "./Clip";
import styles from "./landing.module.css";

export type ShotProps = {
  /** The picture, or the poster frame when there is a clip. */
  src: string;
  /** A recording of the app, without extension: `${clip}.webm` and `${clip}.mp4` sit next to each other in /public. */
  clip?: string;
  alt: string; caption?: string; tilt?: "left" | "right" | "none"; priority?: boolean;
};

/** A screenshot or short recording of the app pinned to the page like a sheet: tape on top, a caption in the corner. */
export function Shot({ src, clip, alt, caption, tilt = "left", priority }: ShotProps) {
  const tiltClass = tilt === "left" ? styles.tiltLeft : tilt === "right" ? styles.tiltRight : "";
  return (
    <figure className={`${styles.shot} ${tiltClass}`}>
      <span className={styles.tape} aria-hidden />
      {clip ? <Clip src={clip} poster={src} alt={alt} priority={priority} /> : (
        // eslint-disable-next-line @next/next/no-img-element -- static, pre-sized WebP in /public
        <img src={src} alt={alt} width={1440} height={900} loading={priority ? "eager" : "lazy"} decoding="async" />
      )}
      {caption && <figcaption className={styles.shotMeta}>{caption}</figcaption>}
    </figure>
  );
}
