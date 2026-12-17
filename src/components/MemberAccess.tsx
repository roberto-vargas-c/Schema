"use client";

import { createContext, useContext, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Folder, FolderLock, LayoutGrid, Search, Users, X } from "lucide-react";
import { setMemberAccess } from "@/app/actions/workspace";
import { tr } from "@/lib/i18n";

export type AccessCatalog = {
  folders: { id: string; name: string }[];
  /** Every board an admin could pick: not private ones, which stay with their owner. */
  boards: { id: string; title: string; folderId: string | null; team: string | null }[];
};

export type MemberAccessValue = { restricted: boolean; folderIds: string[]; boardIds: string[] };

const Catalog = createContext<AccessCatalog>({ folders: [], boards: [] });

/** Gives every member row on the page the workspace's folders and boards once, instead of once per row. */
export function AccessCatalogProvider({ catalog, children }: { catalog: AccessCatalog; children: React.ReactNode }) {
  return <Catalog.Provider value={catalog}>{children}</Catalog.Provider>;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function accessSummary(v: MemberAccessValue) {
  const picked = [
    v.folderIds.length ? plural(v.folderIds.length, "folder", "folders") : "",
    v.boardIds.length ? plural(v.boardIds.length, "board", "boards") : "",
  ].filter(Boolean).join(", ");
  if (v.restricted) return picked ? tr("Only {picked}", { picked }) : tr("Only their own and team boards");
  return picked ? tr("All boards + {picked}", { picked }) : tr("All workspace boards");
}

/** The access button on a member's row; opens the picker of folders and boards. */
export function MemberAccessButton({ memberId, name, initial, editable }: {
  memberId: string; name: string; initial: MemberAccessValue; editable: boolean;
}) {
  const [open, setOpen] = useState(false);
  const label = accessSummary(initial);
  const Icon = initial.restricted ? FolderLock : LayoutGrid;
  if (!editable) {
    return (
      <span className="flex items-center gap-1 text-xs text-slate-500" title={tr("Which folders and boards they can open")}>
        <Icon size={12} /> {label}
      </span>
    );
  }
  return (
    <>
      <button type="button" className={`btn-ghost py-1 text-xs ${initial.restricted ? "text-brand-700" : "text-slate-600"}`}
        title={tr("Choose which folders and boards they can open")} onClick={() => setOpen(true)}>
        <Icon size={14} /> {label}
      </button>
      {open && <MemberAccessDialog memberId={memberId} name={name} initial={initial} onClose={() => setOpen(false)} />}
    </>
  );
}

function MemberAccessDialog({ memberId, name, initial, onClose }: {
  memberId: string; name: string; initial: MemberAccessValue; onClose: () => void;
}) {
  const { folders, boards } = useContext(Catalog);
  const router = useRouter();
  const [restricted, setRestricted] = useState(initial.restricted);
  const [folderIds, setFolderIds] = useState(() => new Set(initial.folderIds));
  const [boardIds, setBoardIds] = useState(() => new Set(initial.boardIds));
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const query = q.trim().toLowerCase();
  const groups = useMemo(() => {
    const match = (s: string) => !query || s.toLowerCase().includes(query);
    const byFolder = new Map<string | null, AccessCatalog["boards"]>();
    for (const b of boards) {
      const folder = b.folderId ? folders.find((f) => f.id === b.folderId) : undefined;
      if (!match(b.title) && !(folder && match(folder.name))) continue;
      const key = folder ? folder.id : null;
      byFolder.set(key, [...(byFolder.get(key) ?? []), b]);
    }
    const list = folders
      .filter((f) => match(f.name) || byFolder.has(f.id))
      .map((f) => ({ folder: f as { id: string; name: string } | null, boards: byFolder.get(f.id) ?? [] }));
    if (byFolder.has(null)) list.push({ folder: null, boards: byFolder.get(null)! });
    return list;
  }, [boards, folders, query]);

  const toggle = (set: Set<string>, id: string, update: (s: Set<string>) => void) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id); else next.add(id);
    update(next);
  };

  const save = () => start(async () => {
    setError(null);
    const r = await setMemberAccess(memberId, { restricted, folderIds: [...folderIds], boardIds: [...boardIds] });
    if (r?.error) { setError(tr(r.error)); return; }
    router.refresh();
    onClose();
  });

  return (
    <div className="m-scrim fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose}>
      <div className="card flex max-h-[90vh] w-full max-w-xl flex-col p-0" onClick={(e) => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label={tr("Folders and boards {name} can open", { name })}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">{tr("What {name} can open", { name })}</h2>
            <p className="text-sm text-slate-500">{tr("Pick folders and boards for them, no team needed.")}</p>
          </div>
          <button type="button" className="btn-ghost p-1" onClick={onClose} aria-label={tr("Close")}><X size={18} /></button>
        </div>

        <div className="space-y-2 border-b border-slate-100 p-5">
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input type="radio" name="scope" className="mt-1" checked={!restricted} onChange={() => setRestricted(false)} />
            <span><b className="font-medium">{tr("Every board shared with the workspace")}</b>{tr(", plus the ones picked below")}</span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input type="radio" name="scope" className="mt-1" checked={restricted} onChange={() => setRestricted(true)} />
            <span><b className="font-medium">{tr("Only the folders and boards picked below")}</b>{tr(", plus boards they made and their teams' boards")}</span>
          </label>
        </div>

        <div className="flex items-center gap-2 px-5 pt-4">
          <div className="relative flex-1">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search folders and boards")} className="input py-1.5 pl-8" />
          </div>
          <span className="shrink-0 text-xs text-slate-500">
            {plural(folderIds.size, "folder", "folders")} · {plural(boardIds.size, "board", "boards")}
          </span>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {groups.length === 0 && (
            <p className="py-6 text-center text-sm text-slate-500">{query ? tr("Nothing matches that search.") : tr("No folders or boards yet.")}</p>
          )}
          <ul className="space-y-3">
            {groups.map(({ folder, boards: list }) => {
              const folderOn = !!folder && folderIds.has(folder.id);
              return (
                <li key={folder?.id ?? "none"}>
                  {folder ? (
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1 text-sm font-medium hover:bg-slate-50">
                      <input type="checkbox" checked={folderOn} onChange={() => toggle(folderIds, folder.id, setFolderIds)} />
                      <Folder size={15} className="text-brand-600" />
                      <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                      <span className="text-xs font-normal text-slate-400">{folderOn ? tr("whole folder") : plural(boards.filter((b) => b.folderId === folder.id).length, "board", "boards")}</span>
                    </label>
                  ) : (
                    <div className="px-1 py-1 text-xs font-medium uppercase tracking-wide text-slate-400">{tr("Not in a folder")}</div>
                  )}
                  {list.length > 0 && (
                    <ul className={folder ? "ml-6 border-l border-slate-100 pl-2" : ""}>
                      {list.map((b) => (
                        <li key={b.id}>
                          <label className={`flex items-center gap-2 rounded-lg px-1 py-1 text-sm ${folderOn ? "text-slate-400" : "cursor-pointer hover:bg-slate-50"}`}>
                            <input type="checkbox" disabled={folderOn} checked={folderOn || boardIds.has(b.id)}
                              onChange={() => toggle(boardIds, b.id, setBoardIds)} />
                            <span className="min-w-0 flex-1 truncate">{b.title}</span>
                            {b.team && <span className="flex shrink-0 items-center gap-1 text-xs text-slate-400"><Users size={11} /> {b.team}</span>}
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 p-4">
          <p className="min-w-0 flex-1 text-xs text-slate-500">
            {error ? <span className="text-rose-600">{error}</span>
              : tr("A folder includes the boards added to it later. Private boards stay with their owner. Their role still decides if they can edit.")}
          </p>
          <button type="button" className="btn-ghost" onClick={onClose}>{tr("Cancel")}</button>
          <button type="button" className="btn-primary" disabled={pending} onClick={save}>{pending ? tr("Saving…") : tr("Save")}</button>
        </div>
      </div>
    </div>
  );
}
