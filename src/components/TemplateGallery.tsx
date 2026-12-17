"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, Building2, ChartNoAxesGantt, Compass, GraduationCap, Heart, Lightbulb, ListOrdered, Network, Presentation, Repeat,
  Search, Sparkles, Star, Target, Telescope, UserRound, Users, Workflow, X, type LucideIcon, LayoutTemplate, PenTool, Rocket, TrendingUp,
} from "lucide-react";
import { TEMPLATES, templateMatches, type TemplateCategory, type TemplateId, type TemplateInfo } from "@/lib/board/templates";
import { TemplatePreview } from "./TemplatePreview";
import { localizeTemplate, localizedGroups } from "@/lib/board/templatesLocalized";
import { tr } from "@/lib/i18n";

const ICONS: Record<TemplateCategory, LucideIcon> = {
  strategize: Compass, plan: ChartNoAxesGantt, research: Telescope, brainstorm: Lightbulb, prioritize: ListOrdered, diagram: Network,
  present: Presentation, reflect: Repeat, connect: Heart, architecture: Building2, startup: TrendingUp,
  agile: Rocket, "design-thinking": Target, workshops: Users, studio: PenTool,
  architects: Building2, product: Workflow, facilitators: Sparkles, educators: GraduationCap,
};

/** Made for start-ups (not the general ones also tagged for them, like SWOT, which stay under "Everything else"). */
const isStartup = (t: TemplateInfo) => t.categories[0] === "startup";

type View = "for-you" | "starred" | TemplateCategory;

const STARS_KEY = "templates:starred";
const RECENT_KEY = "templates:recent";
const readList = (k: string): string[] => { try { const v = JSON.parse(localStorage.getItem(k) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const writeList = (k: string, v: string[]) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

/** Remembers a template as recently used (shown first under "For you"). */
export function rememberTemplate(id: string) {
  writeList(RECENT_KEY, [id, ...readList(RECENT_KEY).filter((x) => x !== id)].slice(0, 6));
}

/**
 * The templates gallery: search, categories on the left (a row of chips on a phone), and a grid of cards with a drawing of each
 * board. Picking a card shows it larger with what it can do: add it to the open board, or start a new board from it.
 */
export function TemplateGallery({ onClose, onInsert, onCreate }: {
  onClose: () => void;
  /** Adds the template to the open board; the button is hidden without it. */
  onInsert?: (t: TemplateInfo) => void;
  /** Starts a new board from the template; the button is hidden without it. */
  onCreate?: (t: TemplateInfo) => void;
}) {
  const [view, setView] = useState<View>("for-you");
  const [query, setQuery] = useState("");
  const [stars, setStars] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [open, setOpen] = useState<TemplateInfo | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setStars(readList(STARS_KEY)); setRecent(readList(RECENT_KEY)); }, []);
  useEffect(() => {
    if (window.matchMedia("(min-width: 640px)").matches) searchRef.current?.focus();
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen((o) => { if (!o) onClose(); return null; });
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [onClose]);

  const all = useMemo(() => TEMPLATES.filter((t) => t.id !== "blank").map(localizeTemplate), []);
  const toggleStar = (id: string) => setStars((s) => {
    const next = s.includes(id) ? s.filter((x) => x !== id) : [...s, id];
    writeList(STARS_KEY, next);
    return next;
  });

  const sections: { title: string; items: TemplateInfo[]; empty?: string }[] = useMemo(() => {
    if (query.trim()) {
      const hits = all.filter((t) => templateMatches(t, query));
      return [{ title: tr("Results for “{v0}”", { v0: query.trim() }), items: hits, empty: tr("No templates match. Try another word, like plan, vote or site.") }];
    }
    if (view === "for-you") {
      const recents = recent.map((id) => all.find((t) => t.id === id)).filter(Boolean) as TemplateInfo[];
      const featured = all.filter((t) => t.featured).sort((a, b) => a.featured! - b.featured!);
      return [
        ...(recents.length ? [{ title: tr("Recently used"), items: recents }] : []),
        { title: tr("Popular to start with"), items: featured },
        { title: tr("For architecture studios"), items: all.filter((t) => t.categories.includes("architecture") && !t.featured) },
        { title: tr("For start-ups"), items: all.filter((t) => isStartup(t) && !t.featured) },
        { title: tr("Everything else"), items: all.filter((t) => !t.featured && !t.categories.includes("architecture") && !isStartup(t)) },
      ];
    }
    if (view === "starred") {
      return [{ title: tr("Starred"), items: all.filter((t) => stars.includes(t.id)), empty: tr("Star a template to keep it here.") }];
    }
    const cat = localizedGroups().flatMap((g) => g.items).find((c) => c.id === view)!;
    const items = all.filter((t) => t.categories.includes(view));
    // The ones made for start-ups first, then the general ones that also help (SWOT, assumptions, journey).
    return [{ title: cat.name, items: view === "startup" ? [...items.filter(isStartup), ...items.filter((t) => !isStartup(t))] : items }];
  }, [all, query, view, stars, recent]);

  const pick = (v: View) => { setView(v); setQuery(""); setOpen(null); gridRef.current?.scrollTo({ top: 0 }); };
  const navItem = (id: View, name: string, Icon: LucideIcon) => (
    <button key={id} onClick={() => pick(id)} aria-current={view === id && !query ? "page" : undefined}
      className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium transition sm:w-full sm:rounded-lg sm:px-2.5 ${
        view === id && !query ? "bg-ink text-white" : "text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100 sm:ring-0"}`}>
      <Icon size={16} className="shrink-0" /><span className="truncate">{name}</span>
    </button>
  );
  const use = (t: TemplateInfo, how: "insert" | "create") => {
    rememberTemplate(t.id);
    if (how === "insert") onInsert?.(t); else onCreate?.(t);
  };

  return (
    <div className="m-scrim fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/40 sm:p-6" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={tr("Templates")}
        className="flex h-full w-full max-w-6xl flex-col overflow-hidden bg-white shadow-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:gap-6 sm:px-6 sm:py-4">
          <h2 className="hidden shrink-0 text-xl font-semibold sm:block sm:w-48">{tr("Templates")}</h2>
          <label className="relative flex-1">
            <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input ref={searchRef} className="input py-2.5 pl-10" placeholder={tr("Find a template")} value={query} type="search"
              onChange={(e) => { setQuery(e.target.value); setOpen(null); }} aria-label={tr("Find a template")} />
          </label>
          <button className="btn-ghost p-2" onClick={onClose} title={tr("Close (Esc)")} aria-label={tr("Close")}><X size={20} /></button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav aria-label={tr("Template categories")}
            className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-slate-100 px-4 py-2.5 [scrollbar-width:none] sm:w-60 sm:flex-col sm:gap-0.5 sm:overflow-y-auto sm:overflow-x-hidden sm:border-b-0 sm:border-r sm:px-3 sm:py-4">
            {navItem("for-you", tr("For you"), UserRound)}
            {navItem("starred", tr("Starred"), Star)}
            {localizedGroups().map((g) => (
              <div key={g.title} className="contents">
                <div className="hidden px-2.5 pb-1 pt-4 text-xs font-medium uppercase tracking-wide text-slate-400 sm:block">{g.title}</div>
                <span className="my-1 w-px shrink-0 bg-slate-200 sm:hidden" />
                {g.items.map((c) => navItem(c.id, c.name, ICONS[c.id]))}
              </div>
            ))}
          </nav>

          <div ref={gridRef} className="relative min-h-0 flex-1 overflow-y-auto bg-slate-50 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:px-6">
            {open ? (
              <Detail t={open} starred={stars.includes(open.id)} onStar={() => toggleStar(open.id)} onBack={() => setOpen(null)}
                onInsert={onInsert ? () => use(open, "insert") : undefined} onCreate={onCreate ? () => use(open, "create") : undefined} />
            ) : sections.map((s) => (
              <section key={s.title} className="mb-8">
                <h3 className="mb-3 text-base font-semibold text-slate-800">{s.title}</h3>
                {s.items.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{s.empty}</p>}
                <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
                  {s.items.map((t) => (
                    <Card key={t.id} t={t} starred={stars.includes(t.id)} onStar={() => toggleStar(t.id)} onOpen={() => { setOpen(t); gridRef.current?.scrollTo({ top: 0 }); }} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function StarButton({ on, onClick, className = "" }: { on: boolean; onClick: () => void; className?: string }) {
  return (
    <button type="button" title={on ? tr("Unstar") : tr("Star")} aria-label={on ? tr("Unstar") : tr("Star")} aria-pressed={on}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`rounded-lg p-1.5 transition ${on ? "text-amber-500" : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"} ${className}`}>
      <Star size={18} className={on ? "fill-amber-400" : ""} />
    </button>
  );
}

function Paper({ t, big }: { t: TemplateInfo; big?: boolean }) {
  return (
    <div className={`flex items-center justify-center ${big ? "aspect-[16/9] p-6 sm:p-10" : "aspect-[4/3] p-4 sm:p-6"}`} style={{ background: t.color }}>
      <div className="flex h-full w-full items-center justify-center">
        <TemplatePreview id={t.id as TemplateId} className="max-h-full max-w-full rounded-md bg-white shadow-[0_6px_20px_rgba(15,23,42,0.25)] ring-1 ring-black/5" />
      </div>
    </div>
  );
}

function Card({ t, starred, onStar, onOpen }: { t: TemplateInfo; starred: boolean; onStar: () => void; onOpen: () => void }) {
  return (
    <div role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}
      className="group cursor-pointer overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-brand-500">
      <div className="overflow-hidden"><div className="transition-transform duration-300 group-hover:scale-[1.03]"><Paper t={t} /></div></div>
      <div className="flex items-start gap-1 px-3 py-2.5 sm:px-4 sm:py-3">
        <div className="min-w-0 flex-1 text-sm font-semibold leading-snug text-slate-800 sm:text-base">{t.name}</div>
        <StarButton on={starred} onClick={onStar} className="-mr-1.5 -mt-1" />
      </div>
    </div>
  );
}

function Detail({ t, starred, onStar, onBack, onInsert, onCreate }: {
  t: TemplateInfo; starred: boolean; onStar: () => void; onBack: () => void; onInsert?: () => void; onCreate?: () => void;
}) {
  const cats = localizedGroups().flatMap((g) => g.items).filter((c) => t.categories.includes(c.id));
  return (
    <div className="mx-auto max-w-4xl pb-6">
      <button className="btn-ghost -ml-2 mb-3 px-2" onClick={onBack}><ArrowLeft size={16} />{" "}{tr("All templates")}</button>
      <div className="overflow-hidden rounded-2xl shadow-sm ring-1 ring-slate-200"><Paper t={t} big /></div>
      <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <h3 className="text-xl font-semibold">{t.name}</h3>
            <StarButton on={starred} onClick={onStar} />
          </div>
          <p className="mt-1 text-sm text-slate-600">{t.description}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {cats.map((c) => <span key={c.id} className="rounded-full bg-white px-2.5 py-0.5 text-xs text-slate-600 ring-1 ring-slate-200">{c.name}</span>)}
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:w-56">
          {onInsert && <button className="btn-primary py-2.5" onClick={onInsert}><LayoutTemplate size={16} />{" "}{tr("Add to this board")}</button>}
          {onCreate && <button className={onInsert ? "btn-outline py-2.5" : "btn-primary py-2.5"} onClick={onCreate}>{tr("Use in a new board")}</button>}
          {!onInsert && !onCreate && <p className="text-sm text-slate-500">{tr("You can look, but you can't edit this board.")}</p>}
        </div>
      </div>
      <p className="mt-6 text-xs text-slate-400">{tr("Everything it adds is ordinary board items: edit, move or delete them freely.")}</p>
    </div>
  );
}
