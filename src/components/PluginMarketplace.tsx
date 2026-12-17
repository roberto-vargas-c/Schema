"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Box, Check, Clapperboard, ExternalLink, Network, Plus, Puzzle, Search, Sparkles, X, type LucideIcon } from "lucide-react";
import { type PluginCategory, type PluginId, type PluginInfo } from "@/components/board/plugins/registry";
import { localizedCategories, localizedPlugins } from "@/components/board/plugins/localized";
import { setPluginAdded } from "@/app/actions/workspace";
import { PRODUCT_NAME } from "@/lib/brand";
import { tr, trj } from "@/lib/i18n";

export type AppStatus = {
  id: "keystone" | "magnific" | "miro" | "tmdb";
  name: string;
  description: string;
  howTo: string;
  connected: boolean;
  /** The connected account, when there is one to name. */
  detail: string | null;
  /** Where this app's Connect button goes, when it connects from here by signing in (and this server is set up for it). */
  connectHref?: string;
  /** What to say when a Connect just sent the person back without a connection. */
  connectError?: string;
};

const APP_ICONS: Record<AppStatus["id"], LucideIcon> = { keystone: Box, magnific: Sparkles, miro: Network, tmdb: Clapperboard };

type Shelf = "all" | PluginCategory | "apps";

/** The plug-in marketplace: shelves by category, a search, and Add / Remove for the workspace's admins. */
export function PluginMarketplace({ wid, canManage, added: initialAdded, apps }: {
  wid: string; canManage: boolean; added: PluginId[]; apps: AppStatus[];
}) {
  const [shelf, setShelf] = useState<Shelf>("all");
  const [query, setQuery] = useState("");
  const [added, setAdded] = useState<Set<PluginId>>(() => new Set(initialAdded));
  useEffect(() => setAdded(new Set(initialAdded)), [initialAdded]);
  const [open, setOpen] = useState<PluginId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const toggle = (id: PluginId, on: boolean) => {
    setError(null);
    setAdded((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
    start(async () => {
      try { await setPluginAdded(wid, id, on); }
      catch {
        setError(tr("Couldn't save that. Try again."));
        setAdded((s) => { const n = new Set(s); if (on) n.delete(id); else n.add(id); return n; });
      }
    });
  };

  const q = query.trim().toLowerCase();
  const matches = (text: string) => !q || text.toLowerCase().includes(q);
  const plugins = localizedPlugins().filter((p) => matches([p.name, p.description, ...p.points, catName(p.category)].join(" ")));
  const shownApps = apps.filter((a) => matches(`${a.name} ${a.description} connected apps`));
  const shelves = localizedCategories().filter((c) => shelf === "all" || shelf === c.id)
    .map((c) => ({ ...c, items: plugins.filter((p) => p.category === c.id) }))
    .filter((c) => c.items.length > 0);
  const showApps = (shelf === "all" || shelf === "apps") && shownApps.length > 0;
  const openPlugin = localizedPlugins().find((p) => p.id === open) ?? null;

  const chip = (id: Shelf, label: string, count: number) => (
    <button key={id} type="button" aria-pressed={shelf === id} onClick={() => setShelf(id)}
      className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition ${shelf === id ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"}`}>
      {label} <span className={`text-xs ${shelf === id ? "text-white/80" : "text-slate-400"}`}>{count}</span>
    </button>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold"><Puzzle size={22} className="text-brand-600" />{" "}{tr("Plug-ins")}</h1>
          <p className="mt-1 max-w-xl text-sm text-slate-500">
            {tr("Tools for architects that open in a panel next to the board.")}{" "}{canManage
              ? tr("Add the ones your studio uses and they appear in the Plug-ins menu on every board in this workspace.")
              : tr("The ones marked Added are in the Plug-ins menu on every board here. An admin can add the others.")}
          </p>
        </div>
        <p className="text-sm text-slate-500">{trj("{added} of {total} added", { added: <b className="text-slate-800">{added.size}</b>, total: localizedPlugins().length })}</p>
      </div>

      <div className="space-y-3">
        <div className="relative max-w-md">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" type="search" placeholder={tr("Search plug-ins")} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={tr("Search plug-ins")} />
        </div>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" role="group" aria-label={tr("Categories")}>
          {chip("all", tr("All"), plugins.length + shownApps.length)}
          {localizedCategories().map((c) => chip(c.id, c.name, plugins.filter((p) => p.category === c.id).length))}
          {chip("apps", tr("Connected apps"), shownApps.length)}
        </div>
        {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
      </div>

      {shelves.length === 0 && !showApps && (
        <div className="card p-8 text-center text-sm text-slate-500">
          {tr("Nothing matches “{query}”", { query })}{shelf !== "all" ? " " + tr("on this shelf") : ""}.{" "}
          <button type="button" className="text-brand-700 underline" onClick={() => { setQuery(""); setShelf("all"); }}>{tr("Show all plug-ins")}</button>
        </div>
      )}

      {shelves.map((c) => (
        <section key={c.id} aria-labelledby={`cat-${c.id}`}>
          <div className="mb-2">
            <h2 id={`cat-${c.id}`} className="font-semibold">{c.name}</h2>
            <p className="text-sm text-slate-500">{c.description}</p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {c.items.map((p) => (
              <li key={p.id}>
                <PluginCard p={p} added={added.has(p.id)} canManage={canManage} pending={pending}
                  onToggle={(on) => toggle(p.id, on)} onOpen={() => setOpen(p.id)} />
              </li>
            ))}
          </ul>
        </section>
      ))}

      {showApps && (
        <section aria-labelledby="cat-apps">
          <div className="mb-2">
            <h2 id="cat-apps" className="font-semibold">{tr("Connected apps")}</h2>
            <p className="text-sm text-slate-500">{tr("Other apps the board works with. Each person connects their own account.")}</p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shownApps.map((a) => {
              const Icon = APP_ICONS[a.id];
              return (
                <li key={a.id} className="card flex h-full flex-col gap-3 p-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><Icon size={20} /></span>
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800">{a.name}</div>
                      <div className="text-xs text-slate-500">{tr("Connected app")}</div>
                    </div>
                  </div>
                  <p className="flex-1 text-sm text-slate-600">{a.description}</p>
                  <p className="text-xs text-slate-500">{a.howTo}</p>
                  <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-3 text-sm">
                    {a.connected
                      ? <span className="flex min-w-0 items-center gap-1 text-emerald-700"><Check size={15} className="shrink-0" /><span className="truncate">{tr("Connected")}{a.detail ? ` · ${a.detail}` : ""}</span></span>
                      : <span className="text-slate-500">{tr("Not connected")}</span>}
                    {!a.connected && a.connectHref
                      // a plain link: the route redirects to the app's own sign-in page and comes back here
                      ? <a href={a.connectHref} className="btn-primary shrink-0 px-2.5 py-1 text-sm">{tr("Connect to {name}", { name: a.name })}</a>
                      : <Link href={`/w/${wid}/profile`} className="shrink-0 text-xs text-brand-700 hover:underline">{tr("Your connections")}</Link>}
                  </div>
                  {!a.connected && a.connectError && <p className="text-xs text-rose-600" role="alert">{a.connectError}</p>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {openPlugin && (
        <PluginDetails p={openPlugin} added={added.has(openPlugin.id)} canManage={canManage} pending={pending}
          onToggle={(on) => toggle(openPlugin.id, on)} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}

const catName = (id: PluginCategory) => localizedCategories().find((c) => c.id === id)!.name;

function AddButton({ added, canManage, pending, onToggle, name }: {
  added: boolean; canManage: boolean; pending: boolean; onToggle: (on: boolean) => void; name: string;
}) {
  if (!canManage) {
    return added
      ? <span className="flex items-center gap-1 text-sm text-emerald-700"><Check size={15} />{" "}{tr("Added")}</span>
      : <span className="text-sm text-slate-500">{tr("Not added")}</span>;
  }
  return added ? (
    <button type="button" disabled={pending} onClick={() => onToggle(false)} aria-label={tr("Remove {name}", { name })}
      className="group/btn flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-sm text-emerald-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700">
      <Check size={15} className="group-hover/btn:hidden" /><X size={15} className="hidden group-hover/btn:block" />
      <span className="group-hover/btn:hidden">{tr("Added")}</span><span className="hidden group-hover/btn:inline">{tr("Remove")}</span>
    </button>
  ) : (
    <button type="button" disabled={pending} onClick={() => onToggle(true)} className="btn-primary px-2.5 py-1 text-sm" aria-label={tr("Add {name}", { name })}>
      <Plus size={15} />{" "}{tr("Add")}
    </button>
  );
}

function PluginCard({ p, added, canManage, pending, onToggle, onOpen }: {
  p: PluginInfo; added: boolean; canManage: boolean; pending: boolean; onToggle: (on: boolean) => void; onOpen: () => void;
}) {
  return (
    <div className={`card flex h-full flex-col gap-3 p-4 transition ${added ? "" : "opacity-90"}`}>
      <button type="button" onClick={onOpen} className="flex items-start gap-3 text-left">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${added ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-500"}`}><p.icon size={20} /></span>
        <span className="min-w-0">
          <span className="block font-medium text-slate-800 hover:underline">{p.name}</span>
          <span className="block text-xs text-slate-500">{catName(p.category)}</span>
        </span>
      </button>
      <p className="flex-1 text-sm text-slate-600">{p.description}</p>
      <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-3">
        <button type="button" onClick={onOpen} className="text-xs text-brand-700 hover:underline">{tr("Details")}</button>
        <AddButton added={added} canManage={canManage} pending={pending} onToggle={onToggle} name={p.name} />
      </div>
    </div>
  );
}

function PluginDetails({ p, added, canManage, pending, onToggle, onClose }: {
  p: PluginInfo; added: boolean; canManage: boolean; pending: boolean; onToggle: (on: boolean) => void; onClose: () => void;
}) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="m-scrim fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="plugin-title" onClick={(e) => e.stopPropagation()}
        className="card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-b-none p-6 sm:rounded-b-xl">
        <div className="flex items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-700"><p.icon size={24} /></span>
          <div className="min-w-0 flex-1">
            <h2 id="plugin-title" className="text-lg font-semibold">{p.name}</h2>
            <p className="text-xs text-slate-500">{tr("{v0} · by {PRODUCT_NAME}", { v0: catName(p.category), PRODUCT_NAME })}</p>
          </div>
          <button type="button" className="btn-ghost p-1" onClick={onClose} aria-label={tr("Close")}><X size={18} /></button>
        </div>
        <p className="mt-4 text-sm text-slate-700">{p.description}</p>
        <ul className="mt-3 space-y-1.5 text-sm text-slate-700">
          {p.points.map((pt) => <li key={pt} className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0 text-brand-600" /> {pt}</li>)}
        </ul>
        {p.needs && <p className="mt-3 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{p.needs}.</p>}
        <p className="mt-3 text-xs text-slate-500">
          {added ? trj("On any board, open {plugins} in the toolbar and pick {name}.", { plugins: <b>{tr("Plug-ins")}</b>, name: tr(p.name) }) : tr("Once it's added, it's in the Plug-ins menu in the toolbar of every board.")}
        </p>
        <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-200 pt-4">
          <a href={p.learnMore} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sm text-brand-700 hover:underline">
            {tr("See it in action")}{" "}<ExternalLink size={13} />
          </a>
          <AddButton added={added} canManage={canManage} pending={pending} onToggle={onToggle} name={p.name} />
        </div>
      </div>
    </div>
  );
}
