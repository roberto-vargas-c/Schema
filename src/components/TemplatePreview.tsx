"use client";

import { memo } from "react";
import { templateElements, type TemplateId } from "@/lib/board/templates";
import { localizeElements } from "@/lib/i18n/content";
import { tr } from "@/lib/i18n";
import { useDarkMode } from "@/components/ThemeToggle";
import { BoardDrawing } from "@/components/BoardDrawing";
import type { BoardElement } from "@/lib/board/types";

const cache = new Map<string, BoardElement[]>();
/** A template's elements, built once per page for previews. */
function previewElements(id: TemplateId) {
  let els = cache.get(id);
  if (!els) { els = localizeElements(templateElements(id), tr).sort((a, b) => a.z - b.z); cache.set(id, els); }
  return els;
}

/** A drawing of a built-in template's board, for the gallery. */
export const TemplatePreview = memo(function TemplatePreview({ id, className }: { id: TemplateId; className?: string }) {
  // Drawn the way the board will show it, so in dark mode the preview is dark too.
  const dark = useDarkMode();
  return <BoardDrawing elements={previewElements(id)} dark={dark} className={className} />;
});
