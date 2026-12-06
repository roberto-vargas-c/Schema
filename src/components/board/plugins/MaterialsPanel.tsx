"use client";

import { useMemo, useRef, useState } from "react";
import { ImagePlus, Palette, RefreshCw, Search, Tag } from "lucide-react";
import { makeElement, newId, textureThumbUrl, textureUrl, type BoardElement, type ImageElement, type Material } from "@/lib/board/types";
import { MATERIAL_CATEGORIES, MATERIAL_LIBRARY, type LibraryMaterial } from "@/lib/board/materialLibrary";
import { PluginPanel, Section, boxOf, upsertTable, type PluginContext } from "./shared";

const nextCode = (els: BoardElement[]) => {
  const used = new Set(els.map((e) => e.meta?.material?.code));
  for (let i = 1; ; i++) { const c = `M${String(i).padStart(2, "0")}`; if (!used.has(c)) return c; }
};
const costText = (m: Material) => (m.cost ? `${m.cost.toLocaleString()} /m²` : "");

/** Rows of the finishes schedule: every material on the board and how many tags place it. */
export function finishesSchedule(elements: BoardElement[]) {
  const mats = elements.filter((e) => e.meta?.material).map((e) => e.meta!.material!).sort((a, b) => a.code.localeCompare(b.code));
  const uses = (code: string) => elements.filter((e) => e.meta?.materialTag === code).length;
  return [["Code", "Material", "Finish", "Supplier", "Cost", "Tags"], ...mats.map((m) => [m.code, m.name, m.finish ?? "", m.supplier ?? "", costText(m), String(uses(m.code))])];
}

/**
 * Material boards plug-in: swatches (a color or a photo) that carry a material's finish, supplier and cost; tags that place a
 * material on a plan or render; and a finishes schedule listing every material with how often it is used.
 */
const fromLibrary = ({ category: _, ...m }: LibraryMaterial): Omit<Material, "code"> => m;
const words = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function MaterialsPanel({ ctx, onClose }: { ctx: PluginContext; onClose: () => void }) {
  const [m, setM] = useState<Omit<Material, "code">>(() => fromLibrary(MATERIAL_LIBRARY[0]));
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const shown = useMemo(() => {
    const q = words(query).split(/\s+/).filter(Boolean);
    return MATERIAL_LIBRARY.filter((x) => (!category || x.category === category)
      && q.every((w) => words(`${x.name} ${x.finish} ${x.category}`).includes(w)));
  }, [query, category]);
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const mats = ctx.elements.filter((e) => e.meta?.material).map((e) => e.meta!.material!);
  const [tagCode, setTagCode] = useState("");
  const targets = ctx.selected.filter((e) => !e.meta?.material && !e.meta?.materialTag);

  // The swatch and its caption follow the pointer as a ghost until a click puts them down.
  const addSwatch = async () => {
    setBusy(true);
    try {
      const mat: Material = { ...m, code: nextCode(ctx.elements), name: m.name.trim() || "Material" };
      const groupId = newId();
      // swatches keep to the size of the first one, so a material board stays even; the first is sized to the zoom
      const others = ctx.elements.filter((e) => e.meta?.material);
      const S = others.length ? others[0].width : 220;
      const k = S / 220;
      let swatch: BoardElement;
      const src = photo ? await ctx.upload(photo, photo.name) : mat.texture ? textureUrl(mat.texture) : "";
      if (photo) delete mat.texture; // the photo is the sample now
      if (src) {
        swatch = makeElement("image", 0, 0, { width: S, height: S, fill: "transparent", stroke: "transparent", groupId, meta: { material: mat } });
        (swatch as ImageElement).src = src;
      } else {
        swatch = makeElement("rect", 0, 0, { width: S, height: S, fill: mat.color, stroke: "#cbd5e1", text: "", groupId, meta: { material: mat } });
      }
      const lines = [`${mat.code} · ${mat.name}`, mat.finish, mat.supplier, costText(mat)].filter(Boolean) as string[];
      const caption = makeElement("text", 0, S + 12 * k, {
        width: S, height: lines.length * 22 * k + 8, fontSize: Math.round(15 * k), groupId, text: lines.join("\n"),
      });
      setPhoto(null);
      ctx.place([swatch, caption], {
        keepSize: others.length > 0,
        onPlaced: () => {
          setTagCode(mat.code);
          ctx.toast(`${mat.code} ${mat.name} added. Select parts of a plan or render and tag them with it.`);
        },
      });
    } catch (e) {
      ctx.toast(e instanceof Error ? e.message : "Couldn't add the swatch");
    } finally { setBusy(false); }
  };

  const tag = () => {
    const mat = mats.find((x) => x.code === tagCode);
    if (!mat || !targets.length) return;
    const z = Date.now();
    const k = Math.max(1, (ctx.elements.find((e) => e.meta?.material)?.width ?? 220) / 220);
    const tags = targets.map((t, i) => makeElement("rect", t.x + t.width / 2 - 34 * k, t.y + t.height / 2 - 17 * k, {
      width: 68 * k, height: 34 * k, fill: mat.color, stroke: "#0f172a", text: mat.code, fontSize: Math.round(15 * k), z: z + i, meta: { materialTag: mat.code },
    }));
    ctx.api.add(tags);
    ctx.toast(`Tagged ${tags.length} with ${mat.code} ${mat.name}.`);
  };

  const schedule = () => {
    const sw = ctx.elements.filter((e) => e.meta?.material);
    const groups = new Set(sw.map((e) => e.groupId).filter(Boolean));
    const board = ctx.elements.filter((e) => sw.includes(e) || (e.groupId && groups.has(e.groupId))); // swatches and their captions
    const id = upsertTable(ctx, "finishes", finishesSchedule(ctx.elements), 760, boxOf(board), Math.max(1, (sw[0]?.width ?? 220) / 220));
    ctx.select([id]);
    ctx.toast("Finishes schedule updated.");
  };

  const field = (k: "name" | "finish" | "supplier", label: string) => (
    <input className="input py-1.5" placeholder={label} aria-label={label} value={m[k] ?? ""} onChange={(e) => setM({ ...m, [k]: e.target.value })} />
  );
  return (
    <PluginPanel icon={Palette} title="Material board" onClose={onClose}>
      <Section title="New swatch" hint={`Start from the library of ${MATERIAL_LIBRARY.length} textured materials, or type your own and add a color or a photo of the sample.`}>
        <div className="flex gap-1">
          <label className="relative min-w-0 flex-1">
            <Search size={14} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="input py-1.5 pl-7" type="search" placeholder="Search materials" aria-label="Search materials"
              value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <select className="input w-28 shrink-0 py-1.5" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
            <option value="">All</option>
            {MATERIAL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="grid max-h-52 grid-cols-5 gap-1 overflow-y-auto rounded-lg border border-slate-100 p-1" role="listbox" aria-label="Material library">
          {shown.map((x) => {
            const on = m.texture === x.texture && m.name === x.name && m.finish === x.finish;
            return (
              <button key={x.texture} title={`${x.name}, ${x.finish}`} role="option" aria-selected={on} onClick={() => setM(fromLibrary(x))}
                className={`group relative aspect-square overflow-hidden rounded-md ring-offset-1 ${on ? "ring-2 ring-slate-900" : "hover:ring-2 hover:ring-slate-300"}`}
                style={{ backgroundColor: x.color }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={textureThumbUrl(x.texture!)} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
            );
          })}
          {!shown.length && <p className="col-span-5 p-2 text-center text-xs text-slate-500">No material matches. Type its name below to make your own.</p>}
        </div>
        {field("name", "Material")}
        {field("finish", "Finish")}
        {field("supplier", "Supplier and product")}
        <div className="flex items-center gap-2">
          <input className="input py-1.5" type="number" min={0} step="any" placeholder="Cost per m²" aria-label="Cost per m²"
            value={m.cost ?? ""} onChange={(e) => setM({ ...m, cost: e.target.value ? Number(e.target.value) : undefined })} />
          <input type="color" className="h-9 w-10 shrink-0 cursor-pointer rounded border border-slate-200" value={m.color} aria-label="Color"
            onChange={(e) => setM({ ...m, color: e.target.value })} />
          <button className={`btn-outline h-9 shrink-0 px-2 ${photo ? "border-rose-400" : ""}`} title={photo ? `Photo: ${photo.name}` : "Use a photo of the sample"}
            onClick={() => fileRef.current?.click()}><ImagePlus size={15} /></button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { setPhoto(e.target.files?.[0] ?? null); e.target.value = ""; }} />
        </div>
        {photo ? <p className="truncate text-[11px] text-slate-500">Photo: {photo.name} <button className="underline" onClick={() => setPhoto(null)}>remove</button></p>
          : m.texture && (
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <span className="h-8 w-8 shrink-0 rounded border border-slate-200 bg-cover bg-center" style={{ backgroundImage: `url(${textureUrl(m.texture)})` }} />
              <span className="min-w-0 flex-1">The swatch shows this texture. <button className="underline" onClick={() => setM({ ...m, texture: undefined })}>Use the color instead</button></span>
            </div>
          )}
        <button className="btn-primary w-full" disabled={busy || !m.name.trim()} onClick={addSwatch}>{busy ? "Uploading…" : "Place swatch"}</button>
      </Section>

      <Section title="Place on a plan" divided hint={mats.length ? (targets.length ? `${targets.length} item${targets.length > 1 ? "s" : ""} selected.` : "Select rooms, areas or parts of a render to tag.") : "Add a swatch first."}>
        <div className="flex gap-1">
          <select className="input py-1.5" value={tagCode} onChange={(e) => setTagCode(e.target.value)} disabled={!mats.length} aria-label="Material">
            <option value="">Material…</option>
            {mats.map((x) => <option key={x.code} value={x.code}>{x.code} · {x.name}</option>)}
          </select>
          <button className="btn-primary px-3" disabled={!tagCode || !targets.length} onClick={tag} title="Tag the selection"><Tag size={15} /></button>
        </div>
      </Section>

      <Section title="Finishes schedule" divided hint={`${mats.length} material${mats.length === 1 ? "" : "s"} on this board.`}>
        <button className="btn-outline w-full" disabled={!mats.length} onClick={schedule}><RefreshCw size={15} /> Update finishes schedule</button>
      </Section>
    </PluginPanel>
  );
}
