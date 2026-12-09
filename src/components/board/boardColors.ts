"use client";

import { useEffect, useMemo, useState } from "react";
import { boardColors, pushRecent } from "@/lib/board/palette";
import type { BoardElement } from "@/lib/board/types";

// Colors picked lately (with an eyedropper or from a picture's palette), kept in this browser so every board's color pickers
// offer them next to the board's own swatches.
const KEY = "schema:recent-colors";
const EVENT = "schema:recent-colors";

export function recentColors(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((c): c is string => typeof c === "string") : [];
  } catch { return []; }
}

/** Remembers picked colors, the last one first. */
export function rememberColors(...hexes: string[]) {
  let list = recentColors();
  for (const h of [...hexes].reverse()) list = pushRecent(list, h);
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private mode */ }
  window.dispatchEvent(new Event(EVENT));
}

export function useRecentColors() {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    const upd = () => setList(recentColors());
    upd();
    const onStorage = (e: StorageEvent) => { if (e.key === KEY) upd(); };
    window.addEventListener(EVENT, upd);
    window.addEventListener("storage", onStorage);
    return () => { window.removeEventListener(EVENT, upd); window.removeEventListener("storage", onStorage); };
  }, []);
  return list;
}

/** The colors the board's color pickers offer as "Board colors": its swatches, then colors picked lately. */
export function useBoardColors(elements: BoardElement[]) {
  const recent = useRecentColors();
  return useMemo(() => boardColors(elements, recent), [elements, recent]);
}

/** Copies text to the clipboard; false when the browser refuses. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    // older Safari and pages without clipboard permission
    const t = document.createElement("textarea");
    t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { /* refused */ }
    t.remove();
    return ok;
  }
}
