"use client";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { tr } from "@/lib/i18n";

const KEY = "schema.theme";

/** Runs before the page paints so a dark-mode user never sees a light flash. */
export const THEME_SCRIPT = `try{if(localStorage.getItem("${KEY}")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

/** True while dark mode is on; follows changes made anywhere on the page. */
export function useDarkMode() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement;
    const upd = () => setDark(el.classList.contains("dark"));
    upd();
    const mo = new MutationObserver(upd);
    mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

export function setDarkMode(on: boolean) {
  document.documentElement.classList.toggle("dark", on);
  try { localStorage.setItem(KEY, on ? "dark" : "light"); } catch { /* private mode */ }
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const dark = useDarkMode();
  return (
    <button type="button" className={`btn-ghost justify-start whitespace-nowrap ${className}`} onClick={() => setDarkMode(!dark)}
      title={dark ? tr("Switch to light mode") : tr("Switch to dark mode")}>
      <span key={dark ? "sun" : "moon"} className="m-turn inline-flex">{dark ? <Sun size={16} /> : <Moon size={16} />}</span> {dark ? tr("Light mode") : tr("Dark mode")}
    </button>
  );
}
