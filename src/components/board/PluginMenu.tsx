"use client";

import Link from "next/link";
import { Store, X } from "lucide-react";
import { PLUGINS, PLUGIN_CATEGORIES, type PluginId } from "./plugins/registry";

/** The Plug-ins menu: the workspace's plug-ins on shelves by category, and a link to its plug-in marketplace. */
export function PluginMenu({ plugin, onPlugin, plugins, browseHref, onClose }: {
  /** The open plug-in, and opening one. */
  plugin: PluginId | null; onPlugin: (id: PluginId) => void;
  /** The plug-ins the workspace has added (all when left out), and its plug-in marketplace. */
  plugins?: PluginId[]; browseHref?: string | null;
  onClose: () => void;
}) {
  const shown = PLUGINS.filter((pl) => !plugins || plugins.includes(pl.id));
  const shelves = PLUGIN_CATEGORIES.map((c) => ({ ...c, items: shown.filter((pl) => pl.category === c.id) })).filter((c) => c.items.length > 0);
  return (
    <>
      <div className="mb-1 flex items-center justify-between px-1">
        <h3 className="text-sm font-semibold">Plug-ins</h3>
        <button className="btn-ghost p-1" title="Close" onClick={onClose}><X size={14} /></button>
      </div>
      {shelves.length === 0 && (
        <p className="px-2 py-3 text-xs text-slate-500">This workspace has no plug-ins added yet.</p>
      )}
      {shelves.map((c) => (
        <div key={c.id}>
          <div className="px-2 pb-0.5 pt-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">{c.name}</div>
          <ul>
            {c.items.map((pl) => (
              <li key={pl.id}>
                <button className={`flex w-full items-start gap-3 rounded-lg p-2 text-left hover:bg-slate-100 ${plugin === pl.id ? "bg-brand-50" : ""}`}
                  onClick={() => { onPlugin(pl.id); onClose(); }}>
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><pl.icon size={17} /></span>
                  <span>
                    <span className="block text-sm font-medium text-slate-800">{pl.name}</span>
                    <span className="block text-xs text-slate-500">{pl.description}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {browseHref && (
        <Link href={browseHref} className="mt-1 flex items-center justify-center gap-1.5 rounded-lg border-t border-slate-200 p-2 text-sm text-brand-700 hover:bg-slate-100">
          <Store size={15} /> Browse all plug-ins
        </Link>
      )}
    </>
  );
}
