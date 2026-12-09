"use client";
import { Languages } from "lucide-react";
import { LOCALES, LOCALE_NAMES, chooseLocale, currentLocale, tr, type Locale } from "@/lib/i18n";

/** Language menu. Picking one saves it on this device and reloads the page in it. */
export function LanguagePicker({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  const locale = currentLocale();
  return (
    <label className={`flex items-center gap-2 text-sm ${className}`} title={tr("Language")}>
      <Languages size={16} className="shrink-0 text-slate-500" aria-hidden />
      {!compact && <span className="flex-1">{tr("Language")}</span>}
      <select aria-label={tr("Language")} className="rounded-md border border-slate-200 bg-transparent px-1.5 py-1 text-sm" value={locale}
        onChange={(e) => chooseLocale(e.target.value as Locale)}>
        {LOCALES.map((l) => <option key={l} value={l}>{LOCALE_NAMES[l]}</option>)}
      </select>
    </label>
  );
}
