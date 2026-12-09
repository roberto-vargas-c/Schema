import "server-only";
// Translation for server components, server actions and route handlers.
//
// Pages and layouts call `await initI18n()` first; after that `tr` works in them and in every server
// component they render. Server actions and route handlers use `const t = await getT()`.
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { DEFAULT_LOCALE, INTL_TAG, LOCALE_COOKIE, resolveLocale, type Locale } from "./config";
import { splitRich, translate, translatePlural, type Vars } from "./core";
import type { ReactNode } from "react";

/** The visitor's language: the one they picked, else their browser's. */
export async function getLocale(): Promise<Locale> {
  const [jar, h] = await Promise.all([cookies(), headers()]);
  return resolveLocale(jar.get(LOCALE_COOKIE)?.value, h.get("accept-language"));
}

const store = cache(() => ({ locale: null as Locale | null }));

/** Reads the language for this request so `tr` can be used while rendering it. */
export async function initI18n(): Promise<Locale> {
  const s = store();
  s.locale ??= await getLocale();
  return s.locale;
}

const locale = () => store().locale ?? DEFAULT_LOCALE;

/** A message in the request's language (after `initI18n`). */
export const tr = (en: string, vars?: Vars) => translate(locale(), en, vars);
export const trn = (n: number, one: string, other: string, vars?: Vars) => translatePlural(locale(), n, one, other, vars);
export const trj = (en: string, vars: Record<string, ReactNode>): ReactNode => splitRich(translate(locale(), en), vars);
export const intlTag = () => INTL_TAG[locale()];

/** A translator bound to the request's language, for server actions and route handlers. */
export async function getT() {
  const l = await getLocale();
  const t = (en: string, vars?: Vars) => translate(l, en, vars);
  t.n = (n: number, one: string, other: string, vars?: Vars) => translatePlural(l, n, one, other, vars);
  t.locale = l;
  return t;
}
