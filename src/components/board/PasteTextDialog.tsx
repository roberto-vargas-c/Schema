"use client";
// Asks what pasted text should become: a sticky note, a note per line, plain text, a document, a table or task cards.
import { useEffect, useState } from "react";
import { FileText, LayoutList, StickyNote, Table2, Type, X } from "lucide-react";
import { tr, trn } from "@/lib/i18n";
import type { PasteKind, PastedText } from "@/lib/board/pasteText";

const ICONS: Record<PasteKind, React.ReactNode> = {
  sticky: <StickyNote size={20} />, stickies: <StickyNote size={20} />, text: <Type size={20} />,
  doc: <FileText size={20} />, table: <Table2 size={20} />, cards: <LayoutList size={20} />,
};

function label(kind: PasteKind, p: PastedText): { name: string; desc: string } {
  const n = p.parts.length;
  switch (kind) {
    case "sticky": return { name: tr("Sticky note"), desc: n > 1 ? tr("All of it on one note") : tr("The text on a note") };
    case "stickies": return { name: tr("Sticky notes"), desc: trn(n, "{n} note, one per line or paragraph", "{n} notes, one per line or paragraph") };
    case "text": return { name: tr("Text"), desc: tr("Plain text on the board") };
    case "doc": return { name: tr("Document"), desc: tr("A document you can open and keep writing in") };
    case "table": {
      const rows = p.cells?.length ?? 1, cols = p.cells?.[0]?.length ?? 1;
      return { name: tr("Table"), desc: p.tabular ? tr("{rows} rows by {cols} columns", { rows, cols }) : trn(rows, "{n} row, one per line", "{n} rows, one per line") };
    }
    case "cards": return { name: tr("Task cards"), desc: trn(n, "{n} task, one per line or paragraph", "{n} tasks, one per line or paragraph") };
  }
}

export function PasteTextDialog({ pasted, onPick, onClose }: { pasted: PastedText; onPick: (kind: PasteKind) => void; onClose: () => void }) {
  const [at, setAt] = useState(() => Math.max(0, pasted.kinds.indexOf(pasted.suggested)));
  const kinds = pasted.kinds;

  // Arrows move, Enter picks, a number picks that one, Escape closes. Caught first, so the board's shortcuts stay out of it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const n = Number(e.key);
      if (e.key === "Escape") onClose();
      else if (e.key === "Enter") onPick(kinds[at]);
      else if (n >= 1 && n <= kinds.length) onPick(kinds[n - 1]);
      else if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "Tab" && !e.shiftKey) setAt((at + 1) % kinds.length);
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "Tab") setAt((at + kinds.length - 1) % kinds.length);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [at, kinds, onPick, onClose]);

  return (
    <div className="m-scrim fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="paste-as-title" data-testid="paste-as"
        className="card max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 id="paste-as-title" className="text-lg font-semibold">{tr("Paste this text as…")}</h2>
          <button type="button" className="btn-ghost p-1" aria-label={tr("Cancel")} onClick={onClose}><X size={18} /></button>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <p className="line-clamp-3 whitespace-pre-wrap break-words">{pasted.text.slice(0, 400)}</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {kinds.map((k, i) => {
            const l = label(k, pasted);
            return (
              <button key={k} type="button" data-kind={k} aria-pressed={i === at} onClick={() => onPick(k)} onMouseEnter={() => setAt(i)}
                className={`flex items-start gap-3 rounded-lg border p-3 text-left text-sm ${i === at ? "border-brand-500 bg-brand-50 ring-2 ring-brand-100" : "border-slate-200"}`}>
                <span className="mt-0.5 text-slate-500">{ICONS[k]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{l.name}</span>
                  <span className="block text-xs text-slate-500">{l.desc}</span>
                </span>
                <kbd className="rounded border border-slate-200 px-1.5 text-xs text-slate-400">{i + 1}</kbd>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-slate-500">{tr("Press a number, or Enter for the highlighted one.")}</p>
      </div>
    </div>
  );
}
