"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./landing.module.css";
import { tr } from "@/lib/i18n";

/**
 * A short, muted screen recording of the app that loops while it is on screen. Nothing downloads until it scrolls
 * into view (the poster shows until then), it pauses off screen, and with reduced motion or Data Saver on it stays
 * on the poster with a play button instead of starting by itself.
 */
export function Clip({ src, poster, alt, priority }: { src: string; poster: string; alt: string; priority?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [still, setStill] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || conn?.saveData) { setStill(true); return; }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) v.play().catch(() => setStill(true));
      else v.pause();
    }, { threshold: 0.35 });
    io.observe(v);
    return () => io.disconnect();
  }, []);

  const toggle = () => { const v = ref.current; if (!v) return; if (v.paused) v.play().catch(() => {}); else v.pause(); };

  return (
    <div className={styles.clip}>
      <video ref={ref} poster={poster} width={1024} height={640} muted loop playsInline disablePictureInPicture
        preload={priority ? "metadata" : "none"} aria-label={alt}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}>
        <source src={`${src}.webm`} type="video/webm" />
        <source src={`${src}.mp4`} type="video/mp4" />
      </video>
      {still && (
        <button type="button" className={styles.clipPlay} onClick={toggle} aria-label={playing ? tr("Pause the demo") : tr("Play the demo")}>
          <span aria-hidden>{playing ? "❚❚" : "▶"}</span>
        </button>
      )}
    </div>
  );
}
