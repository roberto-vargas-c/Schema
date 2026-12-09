"use client";

import { useActionState, useState, useTransition } from "react";
import { Copy, Check, Link2 } from "lucide-react";
import { createInviteLink, turnOffInviteLink, type InviteLinkResult } from "@/app/actions/workspace";
import { INVITE_LINK_DAYS, type InviteLinkInfo } from "@/lib/inviteLink";
import { tr, trj } from "@/lib/i18n";

const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** The workspace's open invite link: anyone who opens it signs in (or signs up) and joins with its role. */
export function InviteLinkPanel({ workspaceId, current }: { workspaceId: string; current: InviteLinkInfo | null }) {
  const [state, create, creating] = useActionState<InviteLinkResult, FormData>(createInviteLink.bind(null, workspaceId), undefined);
  const [turningOff, startTurnOff] = useTransition();
  // Set to the form's answer at the moment the link was turned off, so a later new link shows again.
  const [offAt, setOffAt] = useState<{ state: InviteLinkResult } | null>(null);
  const [copied, setCopied] = useState(false);
  const link = offAt && offAt.state === state ? null : state?.link !== undefined ? state.link : current;

  return (
    <div className="space-y-3">
      <form
        action={(fd) => { setCopied(false); create(fd); }}
        onSubmit={(e) => { if (link && !window.confirm(tr("Make a new link? The current link will stop working."))) e.preventDefault(); }}
        className="flex flex-wrap items-center gap-2"
      >
        <select name="role" defaultValue={link?.role ?? "MEMBER"} className="input w-auto" aria-label={tr("Role for people who join")}>
          <option value="ADMIN">{tr("Admin")}</option>
          <option value="MEMBER">{tr("Member")}</option>
          <option value="VIEWER">{tr("Viewer")}</option>
        </select>
        <select name="days" defaultValue="7" className="input w-auto" aria-label={tr("How long the link works")}>
          {INVITE_LINK_DAYS.map((d) => <option key={d} value={d}>{d === 1 ? tr("1 day") : tr("{d} days", { d })}</option>)}
        </select>
        <button className={link ? "btn-outline" : "btn-primary"} disabled={creating}>
          <Link2 size={14} /> {link ? tr("New link") : tr("Create link")}
        </button>
      </form>
      {state?.error && <p className="text-sm text-rose-600">{state.error}</p>}
      {link && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 rounded-lg bg-brand-50 p-2 text-sm">
            <code className="min-w-0 flex-1 truncate">{link.url}</code>
            <button type="button" className="btn-outline py-1" onClick={() => { navigator.clipboard.writeText(link.url); setCopied(true); }}>
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? tr("Copied") : tr("Copy link")}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>
              {trj("Joins as {role} · works until {date} ·", { role: <b className="font-medium">{tr(link.role.toLowerCase())}</b>, date: fmt(link.expiresAt) })}{" "}
              {link.uses === 1 ? tr("1 person joined") : tr("{uses} people joined", { uses: link.uses })}
            </span>
            <button
              type="button"
              className="font-medium text-rose-600 hover:underline disabled:opacity-50"
              disabled={turningOff}
              onClick={() => {
                if (!window.confirm(tr("Turn off the invite link? Nobody new can join with it."))) return;
                startTurnOff(async () => { await turnOffInviteLink(workspaceId); setOffAt({ state }); });
              }}
            >
              {tr("Turn off")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
