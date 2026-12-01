import styles from "./landing.module.css";

/** A screenshot of the app pinned to the page like a sheet: tape on top, a caption in the corner. */
export function Shot({ src, alt, caption, tilt = "left", priority }: {
  src: string; alt: string; caption?: string; tilt?: "left" | "right" | "none"; priority?: boolean;
}) {
  const tiltClass = tilt === "left" ? styles.tiltLeft : tilt === "right" ? styles.tiltRight : "";
  return (
    <figure className={`${styles.shot} ${tiltClass}`}>
      <span className={styles.tape} aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element -- static, pre-sized WebP in /public */}
      <img src={src} alt={alt} width={1440} height={900} loading={priority ? "eager" : "lazy"} decoding="async" />
      {caption && <figcaption className={styles.shotMeta}>{caption}</figcaption>}
    </figure>
  );
}
