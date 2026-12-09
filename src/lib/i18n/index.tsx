"use client";
// Translation for client components. `tr("Add a note")` returns the message in the page's language.
//
// The language is fixed for the life of a page: changing it saves a cookie and reloads. In the browser
// it is read once from <html lang>, which the root layout sets, so `tr` also works in event handlers,
// effects and plain helpers. While a page renders on the server it comes from LocaleProvider.
import { createContext, use } from "react";
import { DEFAULT_LOCALE, INTL_TAG, LOCALE_COOKIE, isLocale, type Locale } from "./config";
import { splitRich, translate, translatePlural, type Vars } from "./core";

export { LOCALES, LOCALE_NAMES, type Locale } from "./config";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

let pageLocale: Locale | null = null;

/** The page's language. */
export function currentLocale(): Locale {
  if (typeof window === "undefined") {
    try { return use(LocaleContext); } catch { return DEFAULT_LOCALE; }
  }
  if (!pageLocale) {
    const lang = document.documentElement.lang;
    pageLocale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  }
  return pageLocale;
}

/** A message in the page's language. Write it in English; {name} placeholders take `vars`. */
export const tr = (en: string, vars?: Vars) => translate(currentLocale(), en, vars);

/** Like `tr`, for messages with links or bold words inside: placeholders may take React nodes. */
export function trj(en: string, vars: Record<string, React.ReactNode>): React.ReactNode {
  const text = translate(currentLocale(), en);
  return splitRich(text, vars);
}

/** `one` or `other` by count, translated; {n} is the count. */
export const trn = (n: number, one: string, other: string, vars?: Vars) => translatePlural(currentLocale(), n, one, other, vars);

/** Locale tag for toLocaleString and Intl formatters ("de-DE"). */
export const intlTag = () => INTL_TAG[currentLocale()];

/** Saves the language and reloads so every part of the page, server-rendered ones too, uses it. */
export function chooseLocale(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${60 * 60 * 24 * 400}; samesite=lax`;
  location.reload();
}
