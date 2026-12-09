import Link from "next/link";
import styles from "./landing.module.css";
import { tr } from "@/lib/i18n/server";
import { LanguagePicker } from "@/components/LanguagePicker";

/** The marketing pages' footer: wordmark, link columns, and the sheet's scale bar. */
export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.footGrid}>
        <div className={styles.footBrand}>
          <Link href="/" className={styles.mark}>schema<span>trace</span></Link>
          <p>{tr("A shared sheet of trace for studios: sketch, overlay, measure and review, together.")}</p>
          <LanguagePicker compact className={styles.footLang} />
        </div>
        <FootCol title={tr("Product")} links={[[tr("Features"), "/features"], [tr("Extensions"), "/extensions"], [tr("Collaboration"), "/features#together"], [tr("Use cases"), "/#use-cases"]]} />
        <FootCol title={tr("Account")} links={[[tr("Sign up"), "/signup"], [tr("Log in"), "/login"]]} />
        <FootCol title={tr("Legal")} links={[[tr("Terms"), "/terms"], [tr("Privacy"), "/privacy"]]} />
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
