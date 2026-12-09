// Languages Schema speaks. English is the source: every message is written in English in the code, and
// messages/*.ts give its German and Spanish wording. A message missing there shows in English.

export const LOCALES = ["en", "de", "es"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** Names shown in the language picker, each in its own language. */
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", de: "Deutsch", es: "Español" };

/** Cookie holding the language someone picked. Without it the browser's language decides. */
export const LOCALE_COOKIE = "schema.lang";

export const isLocale = (v: unknown): v is Locale => typeof v === "string" && (LOCALES as readonly string[]).includes(v);

/** The best language for an Accept-Language header ("de-DE,de;q=0.9,en;q=0.8"), English when none fits. */
export function pickLocale(acceptLanguage: string | null | undefined): Locale {
  if (!acceptLanguage) return DEFAULT_LOCALE;
  const ranked = acceptLanguage.split(",").map((part, i) => {
    const [tag, ...params] = part.trim().split(";");
    const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    return { base: tag.trim().toLowerCase().split("-")[0], q: q ? Number(q.slice(2)) || 0 : 1, i };
  }).filter((r) => r.base && r.q > 0).sort((a, b) => b.q - a.q || a.i - b.i);
  return ranked.find((r) => isLocale(r.base))?.base as Locale | undefined ?? DEFAULT_LOCALE;
}

/** The language to use: the picked one when set and known, else the browser's. */
export const resolveLocale = (cookie: string | null | undefined, acceptLanguage: string | null | undefined): Locale =>
  isLocale(cookie) ? cookie : pickLocale(acceptLanguage);

/** BCP 47 tag for dates and numbers in a language. */
export const INTL_TAG: Record<Locale, string> = { en: "en-GB", de: "de-DE", es: "es-ES" };
