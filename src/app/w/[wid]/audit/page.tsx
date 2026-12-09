import Link from "next/link";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { db } from "@/lib/db";
import { atLeast } from "@/lib/permissions";
import { loadWorkspace } from "@/lib/workspace";
import { AUDIT_LABELS } from "@/lib/audit";
import { auditWhere, describeDetails, type AuditFilters } from "@/lib/auditQuery";
import { initI18n, tr } from "@/lib/i18n/server";

const PAGE = 50;
const GROUPS = (): [string, string][] => [
  ["member.", tr("Members & invites")], ["team.", tr("Teams")], ["board.", tr("Boards")], ["folder.", tr("Folders")],
  ["template.", tr("Templates")], ["domain.", tr("Domains")], ["sso.", tr("Single sign-on")], ["mcp.", tr("MCP connections")], ["workspace.", tr("Workspace")],
];

export default async function AuditPage({ params, searchParams }: {
  params: Promise<{ wid: string }>;
  searchParams: Promise<AuditFilters & { page?: string }>;
}) {
  const locale = await initI18n();
  const { wid } = await params;
  const sp = await searchParams;
  const { role } = await loadWorkspace(wid);
  if (!atLeast(role, "ADMIN")) notFound();
  const page = Math.max(1, Number(sp.page) || 1);
  const where = auditWhere(wid, sp);
  const [events, total, members] = await Promise.all([
    db.auditEvent.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE }),
    db.auditEvent.count({ where }),
    db.workspaceMember.findMany({ where: { workspaceId: wid }, include: { user: { select: { id: true, name: true } } } }),
  ]);
  const qs = (extra: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ action: sp.action, actor: sp.actor, q: sp.q, from: sp.from, to: sp.to, ...extra })) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{tr("Audit log")}</h1>
          <p className="text-sm text-slate-500">{tr("Who changed what in this workspace. Only admins and owners can see this.")}</p>
        </div>
        <a className="btn-outline" href={`/api/workspaces/${wid}/audit${qs({})}`}><Download size={16} />{" "}{tr("Export CSV")}</a>
      </div>

      <form className="card flex flex-wrap items-end gap-2 p-3 text-sm">
        <div>
          <label className="label" htmlFor="action">{tr("Activity")}</label>
          <select id="action" name="action" defaultValue={sp.action ?? ""} className="input w-auto py-1.5">
            <option value="">{tr("All activity")}</option>
            {GROUPS().map(([prefix, label]) => (
              <optgroup key={prefix} label={label}>
                <option value={prefix}>{tr("All {v0}", { v0: locale === "en" ? label.toLowerCase() : label })}</option>
                {Object.entries(AUDIT_LABELS).filter(([k]) => k.startsWith(prefix)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="actor">{tr("Person")}</label>
          <select id="actor" name="actor" defaultValue={sp.actor ?? ""} className="input w-auto py-1.5">
            <option value="">{tr("Anyone")}</option>
            {members.map((m) => <option key={m.userId} value={m.userId}>{m.user.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="from">{tr("From")}</label>
          <input id="from" name="from" type="date" defaultValue={sp.from} className="input w-auto py-1" />
        </div>
        <div>
          <label className="label" htmlFor="to">{tr("To")}</label>
          <input id="to" name="to" type="date" defaultValue={sp.to} className="input w-auto py-1" />
        </div>
        <div className="min-w-[10rem] flex-1">
          <label className="label" htmlFor="q">{tr("Search")}</label>
          <input id="q" name="q" defaultValue={sp.q} placeholder={tr("Board, person, domain…")} className="input py-1.5" />
        </div>
        <button className="btn-primary py-1.5">{tr("Filter")}</button>
        {(sp.action || sp.actor || sp.q || sp.from || sp.to) && <Link href={`/w/${wid}/audit`} className="btn-ghost py-1.5">{tr("Clear")}</Link>}
      </form>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400">
            <tr><th className="p-3 font-medium">{tr("When")}</th><th className="p-3 font-medium">{tr("Who")}</th><th className="p-3 font-medium">{tr("What")}</th><th className="p-3 font-medium">{tr("Details")}</th></tr>
          </thead>
          <tbody>
            {events.length === 0 && <tr><td colSpan={4} className="p-8 text-center text-slate-500">{tr("Nothing recorded yet.")}</td></tr>}
            {events.map((e) => (
              <tr key={e.id} className="border-b border-slate-50 align-top last:border-0">
                <td className="whitespace-nowrap p-3 text-slate-500" title={e.createdAt.toISOString()}>
                  {e.createdAt.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC
                </td>
                <td className="p-3">{e.actorName}{e.ip && <div className="text-xs text-slate-400">{e.ip}</div>}</td>
                <td className="p-3">
                  {AUDIT_LABELS[e.action] ?? e.action}
                  {e.targetName && <span className="text-slate-500">: <b className="font-medium text-slate-700">{e.targetName}</b></span>}
                </td>
                <td className="max-w-xs break-words p-3 text-xs text-slate-500">{describeDetails(e.details)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between text-sm text-slate-500">
          <span>{tr("{total} events · page {page} of {pages}", { total, page, pages })}</span>
          <div className="flex gap-2">
            {page > 1 && <Link className="btn-outline py-1" href={`/w/${wid}/audit${qs({ page: page - 1 })}`}>{tr("Newer")}</Link>}
            {page < pages && <Link className="btn-outline py-1" href={`/w/${wid}/audit${qs({ page: page + 1 })}`}>{tr("Older")}</Link>}
          </div>
        </div>
      )}
    </div>
  );
}
