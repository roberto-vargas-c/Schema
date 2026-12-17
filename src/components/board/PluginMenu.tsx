"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Box, Check, Pin, PinOff, Store, X, Cable } from "lucide-react";
import { openKeystoneConnect } from "./keystoneConnect";
import { type PluginId } from "./plugins/registry";
import { localizedCategories, localizedPlugins } from "./plugins/localized";
import { tr } from "@/lib/i18n";

/**
 * The Plug-ins menu: the person's pinned plug-ins first, then the workspace's other plug-ins on shelves by category, and a link
 * to its plug-in marketplace. Each plug-in has a pin button that adds it to the toolbar or takes it off.
 */
export function PluginMenu({ plugin, onPlugin, plugins, browseHref, onClose, pinned, onPin }: {
  /** The open plug-in, and opening one. */
  plugin: PluginId | null; onPlugin: (id: PluginId) => void;
  /** The plug-ins the workspace has added (all when left out), and its plug-in marketplace. */
  plugins?: PluginId[]; browseHref?: string | null;
  onClose: () => void;
  /** The person's pinned plug-ins (null when they can't pin), and pinning or unpinning one. */
  pinned?: PluginId[] | null; onPin?: (id: PluginId, pin: boolean) => void;
}) {
  const shown = localizedPlugins().filter((pl) => !plugins || plugins.includes(pl.id));
  const pins = pinned ?? [];
  const pinnedItems = pins.map((id) => shown.find((pl) => pl.id === id)).filter((pl) => !!pl);
  const shelves = [
    ...(pinnedItems.length ? [{ id: "pinned", name: tr("Pinned"), items: pinnedItems }] : []),
    ...localizedCategories().map((c) => ({ ...c, items: shown.filter((pl) => pl.category === c.id && !pins.includes(pl.id)) })),
  ].filter((c) => c.items.length > 0);
  return (
    <>
      <div className="mb-1 flex items-center justify-between px-1">
        <h3 className="text-sm font-semibold">{tr("Plug-ins")}</h3>
        <button className="btn-ghost p-1" title={tr("Close")} onClick={onClose}><X size={14} /></button>
      </div>
      {shelves.length === 0 && (
        <p className="px-2 py-3 text-xs text-slate-500">{tr("This workspace has no plug-ins added yet.")}</p>
      )}
      {shelves.map((c) => (
        <div key={c.id}>
          <div className="px-2 pb-0.5 pt-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">{c.name}</div>
          <ul>
            {c.items.map((pl) => (
              <li key={pl.id} className={`group flex items-start rounded-lg hover:bg-slate-100 ${plugin === pl.id ? "bg-brand-50" : ""}`}>
                <button className="flex min-w-0 flex-1 items-start gap-3 p-2 text-left"
                  onClick={() => { onPlugin(pl.id); onClose(); }}>
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><pl.icon size={17} /></span>
                  <span>
                    <span className="block text-sm font-medium text-slate-800">{pl.name}</span>
                    <span className="block text-xs text-slate-500">{pl.description}</span>
                  </span>
                </button>
                {onPin && pinned && (() => {
                  const on = pins.includes(pl.id);
                  return (
                    // Always shown on touch screens; with a mouse it shows on hover, and stays once pinned.
                    <button className={`mr-1 mt-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition hover:bg-white ${on ? "text-brand-700" : "text-slate-400 hover:text-slate-700 [@media(pointer:fine)]:opacity-0 [@media(pointer:fine)]:focus-visible:opacity-100 [@media(pointer:fine)]:group-hover:opacity-100"}`}
                      title={on ? tr("Unpin {name} from the toolbar", { name: pl.name }) : tr("Pin {name} to the toolbar", { name: pl.name })}
                      aria-label={on ? tr("Unpin {name}", { name: pl.name }) : tr("Pin {name}", { name: pl.name })} aria-pressed={on} onClick={() => onPin(pl.id, !on)}>
                      {on ? <PinOff size={15} /> : <Pin size={15} />}
                    </button>
                  );
                })()}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {browseHref && (
        <Link href={browseHref} className="mt-1 flex items-center justify-center gap-1.5 rounded-lg border-t border-slate-200 p-2 text-sm text-brand-700 hover:bg-slate-100">
          <Store size={15} />{" "}{tr("Browse all plug-ins")}
        </Link>
      )}
      {browseHref && (
        <Link href={browseHref.replace(/\/plugins$/, "/mcp")} className="flex items-center justify-center gap-1.5 rounded-lg p-2 text-sm text-brand-700 hover:bg-slate-100">
          <Cable size={15} />{" "}{tr("Connect AI tools (MCP)")}
        </Link>
      )}
      <KeystoneConnectRow />
    </>
  );
}

type KeystoneStatus = { configured: boolean; connected: boolean; account?: { name: string | null } };

/**
 * Connect to Keystone, from the Plug-ins menu: the Bubble diagram plug-in sends to it and Embed shows its 3D models. Shows the
 * connected account once there is one, and nothing on a server without Keystone (KEYSTONE_URL).
 */
function KeystoneConnectRow() {
  const [s, setS] = useState<KeystoneStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/keystone/projects?status=1", { cache: "no-store" });
      if (r.ok) setS((await r.json()) as KeystoneStatus);
    } catch { /* the row stays away */ }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (!s?.configured) return null;
  if (s.connected) {
    return (
      <div className="flex items-center justify-center gap-1.5 p-2 text-sm text-emerald-700">
        <Check size={15} className="shrink-0" />
        <span className="truncate">{s.account?.name ? tr("Keystone connected · {name}", { name: s.account.name }) : tr("Keystone connected")}</span>
      </div>
    );
  }
  return (
    <div>
      <button type="button" disabled={busy} className="flex w-full items-center justify-center gap-1.5 rounded-lg p-2 text-sm text-brand-700 hover:bg-slate-100"
        onClick={() => {
          setError(null);
          if (openKeystoneConnect((err) => { setBusy(false); if (err) setError(tr(err)); void load(); })) setBusy(true);
        }}>
        <Box size={15} />{" "}{busy ? tr("Connecting…") : tr("Connect to {name}", { name: "Keystone" })}
      </button>
      {error && <p className="px-2 pb-1 text-center text-xs text-rose-600" role="alert">{error}</p>}
    </div>
  );
}
