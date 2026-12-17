"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { ChevronsUpDown, Plus, Check, Pencil } from "lucide-react";
import { renameWorkspace } from "@/app/actions/workspace";
import { tr } from "@/lib/i18n";

type W = { id: string; name: string };

export function WorkspaceSwitcher({ current, all, canRename = false }: { current: W; all: W[]; canRename?: boolean }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const cancelled = useRef(false);

  const save = (form: FormData) => {
    if (cancelled.current) return;
    const next = String(form.get("name") ?? "").trim();
    if (!next || next === current.name) { setEditing(false); return; }
    setError(null);
    startTransition(async () => {
      try {
        await renameWorkspace(current.id, form);
        setEditing(false);
      } catch {
        setError(tr("Couldn’t rename the workspace."));
      }
    });
  };

  if (editing) {
    return (
      <form action={save} className="space-y-1">
        <input
          name="name"
          className="input w-full"
          defaultValue={current.name}
          maxLength={100}
          autoFocus
          disabled={pending}
          aria-label={tr("Workspace name")}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => { if (e.key === "Escape") { cancelled.current = true; setEditing(false); setError(null); } }}
          onBlur={(e) => e.currentTarget.form?.requestSubmit()}
        />
        {error && <p className="text-xs text-rose-600">{error}</p>}
      </form>
    );
  }

  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} className="btn-outline w-full justify-between">
        <span className="truncate">{current.name}</span>
        <ChevronsUpDown size={14} />
      </button>
      {open && (
        <div className="card m-pop absolute z-20 mt-1 w-full p-1" onMouseLeave={() => setOpen(false)}>
          {all.map((w) => (
            <Link key={w.id} href={`/w/${w.id}`} className="btn-ghost w-full justify-between" onClick={() => setOpen(false)}>
              <span className="truncate">{w.name}</span>
              {w.id === current.id && <Check size={14} />}
            </Link>
          ))}
          {canRename && (
            <button type="button" className="btn-ghost w-full justify-start" onClick={() => { cancelled.current = false; setOpen(false); setEditing(true); }}>
              <Pencil size={14} /> <span className="truncate">{tr("Rename “{name}”", { name: current.name })}</span>
            </button>
          )}
          <Link href="/w/new" className="btn-ghost w-full justify-start text-brand-700"><Plus size={14} />{" "}{tr("New workspace")}</Link>
        </div>
      )}
    </div>
  );
}
