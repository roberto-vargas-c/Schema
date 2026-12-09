// Translating text that ends up on a board: built-in templates and the default text of new items.
// Safe to import anywhere: it has no React and no server-only code.
import { DEFAULT_LOCALE, isLocale, type Locale } from "./config";
import { hasMessage, translate } from "./core";
import type { BoardElement } from "@/lib/board/types";

/** The page's language in the browser (<html lang>); English on the server. */
export function browserLocale(): Locale {
  // Written without the DOM types so that worker code (no DOM) can import this file.
  const lang = (globalThis as { document?: { documentElement: { lang: string } } }).document?.documentElement.lang;
  return isLocale(lang) ? lang : DEFAULT_LOCALE;
}

/** A message in the page's language when running in the browser, else in English. For code outside React. */
export const trBrowser = (en: string) => translate(browserLocale(), en);

/** Copies of the elements with every known message in their text, titles and table cells translated. */
export function localizeElements<T extends BoardElement>(els: T[], t: (en: string) => string): T[] {
  // A whole known message, or else line by line, so "Reading room\n180 m²" keeps its area line.
  const tx = (s: unknown) => {
    if (typeof s !== "string" || !s) return s;
    if (hasMessage(s)) return t(s);
    return s.includes("\n") ? s.split("\n").map((l) => (hasMessage(l) ? t(l) : l)).join("\n") : s;
  };
  return els.map((e) => {
    const o = { ...e } as Record<string, unknown>;
    if ("text" in o) o.text = tx(o.text);
    if ("title" in o) o.title = tx(o.title);
    if (Array.isArray(o.cells)) o.cells = (o.cells as string[][]).map((row) => row.map((c) => tx(c) as string));
    return o as T;
  });
}
