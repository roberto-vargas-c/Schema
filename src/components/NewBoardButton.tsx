"use client";

import { useState, useTransition } from "react";
import { LayoutTemplate, Plus, Trash2, X } from "lucide-react";
import { createBoard, deleteTemplate } from "@/app/actions/workspace";
import { TEMPLATES, templateInfo, type TemplateId } from "@/lib/board/templates";
import { TemplateGallery } from "./TemplateGallery";
import { TemplatePreview } from "./TemplatePreview";
import { tr } from "@/lib/i18n";

/** Built-in templates offered right in the new board dialog; the rest are in the gallery. */
const QUICK = TEMPLATES.filter((t) => t.id === "blank" || (t.featured && t.featured <= 5)).sort((a, b) => (a.featured ?? 0) - (b.featured ?? 0));

export type CustomTemplate = { id: string; name: string; description: string; by: string; canDelete: boolean };

export function NewBoardButton({
  workspaceId, teams, folders = [], folderId = "", customTemplates = [],
}: {
  workspaceId: string; teams: { id: string; name: string }[];
  folders?: { id: string; name: string }[]; folderId?: string; customTemplates?: CustomTemplate[];
}) {
  const [open, setOpen] = useState(false);
  const [template, setTemplate] = useState("blank");
  const [gallery, setGallery] = useState(false);
  const [pending, start] = useTransition();
  const picked = templateInfo(template);
  // a template picked in the gallery shows as a tile too
  const tiles = picked && !QUICK.includes(picked) ? [...QUICK.slice(0, -1), picked] : QUICK;
  const tile = (selected: boolean) =>
    `rounded-lg border p-3 text-left text-sm transition ${selected ? "border-brand-500 bg-brand-50 ring-2 ring-brand-100" : "border-slate-200 hover:border-slate-300"}`;
  return (
    <>
      <button className="btn-outline" onClick={() => setGallery(true)}><LayoutTemplate size={16} />{" "}{tr("Templates")}</button>
      <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16} />{" "}{tr("New board")}</button>
      {open && (
        <div className="m-scrim fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setOpen(false)}>
          <form action={createBoard.bind(null, workspaceId)} className="card max-h-full w-full max-w-2xl space-y-5 overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{tr("New board")}</h2>
              <button type="button" className="btn-ghost p-1" onClick={() => setOpen(false)}><X size={18} /></button>
            </div>
            <div>
              <label className="label" htmlFor="title">{tr("Title")}</label>
              <input className="input" id="title" name="title" placeholder={picked && picked.id !== "blank" ? tr(picked.name) : tr("Untitled board")} autoFocus />
            </div>
            <div>
              <span className="label">{tr("Start from")}</span>
              <input type="hidden" name="template" value={template} />
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {tiles.map((t) => (
                  <button type="button" key={t.id} onClick={() => setTemplate(t.id)} title={tr(t.description)} className={`${tile(template === t.id)} !p-1.5`}>
                    <div className="flex aspect-[4/3] items-center justify-center rounded-md p-2" style={{ background: t.color }}>
                      {t.id === "blank"
                        ? <div className="h-full w-full rounded bg-white/90" />
                        : <TemplatePreview id={t.id as TemplateId} className="max-h-full max-w-full rounded bg-white shadow" />}
                    </div>
                    <div className="truncate px-1 pt-1.5 font-medium">{tr(t.name)}</div>
                  </button>
                ))}
                <button type="button" onClick={() => setGallery(true)}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 p-3 text-sm font-medium text-slate-600 hover:border-brand-500 hover:text-brand-700">
                  <LayoutTemplate size={20} />{" "}{tr("More templates")}
                </button>
              </div>
              {customTemplates.length > 0 && (
                <>
                  <div className="mb-1 mt-3 text-xs font-medium uppercase tracking-wide text-slate-400">{tr("Your workspace's templates")}</div>
                  <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-3">
                    {customTemplates.map((t) => (
                      <div key={t.id} role="button" tabIndex={0} onClick={() => setTemplate(`custom:${t.id}`)}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setTemplate(`custom:${t.id}`); }}
                        className={`relative cursor-pointer ${tile(template === `custom:${t.id}`)}`}>
                        <div className="truncate pr-5 font-medium">{t.name}</div>
                        <div className="line-clamp-2 text-xs text-slate-500">{t.description || tr("By {by}", { by: t.by })}</div>
                        {t.canDelete && (
                          <button type="button" title={tr("Delete template")} disabled={pending}
                            className="absolute right-1.5 top-1.5 rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!window.confirm(tr("Delete the template “{name}”? Boards made from it stay as they are.", { name: t.name }))) return;
                              if (template === `custom:${t.id}`) setTemplate("blank");
                              start(() => deleteTemplate(t.id));
                            }}>
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
            <div>
              <label className="label" htmlFor="teamId">{tr("Team")}</label>
              <select className="input" id="teamId" name="teamId" defaultValue="">
                <option value="">{tr("Whole workspace (everyone can see it)")}</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{tr("{name} (team members only)", { name: t.name })}</option>)}
              </select>
            </div>
            {folders.length > 0 && (
              <div>
                <label className="label" htmlFor="folderId">{tr("Folder")}</label>
                <select className="input" id="folderId" name="folderId" defaultValue={folderId}>
                  <option value="">{tr("No folder")}</option>
                  {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>{tr("Cancel")}</button>
              <button className="btn-primary">{tr("Create board")}</button>
            </div>
          </form>
        </div>
      )}
      {gallery && (
        <TemplateGallery onClose={() => setGallery(false)}
          onCreate={(t) => { setTemplate(t.id); setGallery(false); setOpen(true); }} />
      )}
    </>
  );
}
