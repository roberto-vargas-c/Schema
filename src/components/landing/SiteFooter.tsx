import Link from "next/link";
import styles from "./landing.module.css";

/** The marketing pages' footer: wordmark, link columns, and the sheet's scale bar. */
export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.footGrid}>
        <div className={styles.footBrand}>
          <Link href="/" className={styles.mark}>schema<span>trace</span></Link>
          <p>A shared sheet of trace for studios: sketch, overlay, measure and review, together.</p>
        </div>
        <FootCol title="Product" links={[["Features", "/features"], ["Extensions", "/extensions"], ["Collaboration", "/features#together"], ["Use cases", "/#use-cases"]]} />
        <FootCol title="Account" links={[["Sign up", "/signup"], ["Log in", "/login"]]} />
        <FootCol title="Legal" links={[["Terms", "/terms"], ["Privacy", "/privacy"]]} />
      </div>
      <div className={styles.foot}>
        <span>schematrace.app</span>
        <span className={styles.scale} aria-hidden>
          <span className={styles.scaleBar}><i /><i /><i /><i /></span>
          1:100
        </span>
      </div>
    </footer>
  );
}

function FootCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div className={styles.footCol}>
      <h2>{title}</h2>
      <ul>
        {links.map(([label, href]) => <li key={href}><Link href={href}>{label}</Link></li>)}
      </ul>
    </div>
  );
}
