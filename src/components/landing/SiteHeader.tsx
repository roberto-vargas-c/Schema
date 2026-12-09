import Link from "next/link";
import styles from "./landing.module.css";
import { tr } from "@/lib/i18n/server";

/** The marketing pages' top bar: wordmark, Features / Extensions / Use cases, Log in and Sign up. */
export function SiteHeader({ active }: { active?: "features" | "extensions" }) {
  return (
    <header className={styles.bar}>
      <Link href="/" className={styles.mark} aria-label={tr("Schematrace home")}>schema<span>trace</span></Link>
      <nav className={styles.nav} aria-label={tr("Main")}>
        <Link className={styles.link} href="/features" aria-current={active === "features" ? "page" : undefined}>{tr("Features")}</Link>
        <Link className={styles.link} href="/extensions" aria-current={active === "extensions" ? "page" : undefined}>{tr("Extensions")}</Link>
        <Link className={`${styles.link} ${styles.hideMd}`} href="/#use-cases">{tr("Use cases")}</Link>
        <Link className={styles.link} href="/login">{tr("Log in")}</Link>
        <Link className={`${styles.ctaSm} ${styles.hideSm}`} href="/signup">{tr("Sign up")}</Link>
      </nav>
    </header>
  );
}
