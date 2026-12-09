import { Fragment, createElement, type ReactNode } from "react";
import { DEFAULT_LOCALE, type Locale } from "./config";
import { MESSAGES } from "./messages";

export type Vars = Record<string, string | number | null | undefined>;

const fill = (text: string, vars?: Vars) =>
  vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k] ?? "") : m)) : text;

/** The message in a language, with {name} placeholders filled in. Unknown messages stay in English. */
export function translate(locale: Locale, en: string, vars?: Vars): string {
  if (locale === DEFAULT_LOCALE) return fill(en, vars);
  const row = MESSAGES[en];
  const text = row ? row[locale === "de" ? 0 : 1] : undefined;
  return fill(text || en, vars);
}

/** Singular or plural message for a count; {n} in either is filled with the count. */
export function translatePlural(locale: Locale, n: number, one: string, other: string, vars?: Vars): string {
  return translate(locale, n === 1 ? one : other, { n, ...vars });
}

/** Whether a message has a translation (used by the template and catalog helpers). */
export const hasMessage = (en: string) => en in MESSAGES;

/** Splits a translated message at {name} placeholders and puts the given nodes in their places. */
export function splitRich(text: string, vars: Record<string, ReactNode>): ReactNode {
  const parts = text.split(/\{(\w+)\}/);
  return createElement(Fragment, null, ...parts.map((p, i) =>
    i % 2 ? createElement(Fragment, { key: i }, p in vars ? vars[p] : `{${p}}`) : p));
}
