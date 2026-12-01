import Link from "next/link";
import styles from "./landing.module.css";

/** The marketing pages' top bar: wordmark, Features / Extensions / Use cases, Log in and Sign up. */
export function SiteHeader({ active }: { active?: "features" | "extensions" }) {
  return (
    <header className={styles.bar}>
      <Link href="/" className={styles.mark} aria-label="Schematrace home">schema<span>trace</span></Link>
      <nav className={styles.nav} aria-label="Main">
        <Link className={styles.link} href="/features" aria-current={active === "features" ? "page" : undefined}>Features</Link>
        <Link className={styles.link} href="/extensions" aria-current={active === "extensions" ? "page" : undefined}>Extensions</Link>
        <Link className={`${styles.link} ${styles.hideMd}`} href="/#use-cases">Use cases</Link>
        <Link className={styles.link} href="/login">Log in</Link>
        <Link className={`${styles.ctaSm} ${styles.hideSm}`} href="/signup">Sign up</Link>
      </nav>
    </header>
  );
}
