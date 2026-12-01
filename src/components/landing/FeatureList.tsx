import type { ReactNode } from "react";
import styles from "./landing.module.css";

export type FeatureItem = { icon: ReactNode; title: string; text: string };

/** A grid of small features, each an icon, a name and one line. */
export function FeatureList({ items }: { items: FeatureItem[] }) {
  return (
    <ul className={styles.featGrid}>
      {items.map((f) => (
        <li key={f.title} className={styles.feat}>
          <span className={styles.cardIcon} aria-hidden>{f.icon}</span>
          <h3>{f.title}</h3>
          <p>{f.text}</p>
        </li>
      ))}
    </ul>
  );
}
