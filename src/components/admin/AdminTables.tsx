"use client";
import { ago, bytes, fmt } from "@/lib/adminFormat";
import { usd } from "@/lib/storageCost";
import type { PersonRow, WorkspaceRow } from "@/lib/adminStats";
import { Avatar } from "@/components/Avatar";
import { DataTable, type Column, type Filter } from "./DataTable";

const date = (iso: string) => iso.slice(0, 10);
const time = (iso: string | null) => (iso ? new Date(iso).getTime() : null);

/** Every account (up to 5,000), most recently seen first. Click a row for the person's page. */
export function PeopleTable({ rows, from, to, }: { rows: PersonRow[]; from: string; to: string }) {
  const inRange = (iso: string | null) => !!iso && iso >= from && iso < to;
  const columns: Column<PersonRow>[] = [
    {
      key: "name", label: "Name", value: (r) => r.name,
      render: (r) => (
        <span className="flex items-center gap-2.5">
          <Avatar name={r.name} color={r.color} src={r.avatar} size={26} />
          <span className="font-medium">{r.name}</span>
          {!r.verified && <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800">unverified</span>}
        </span>
      ),
    },
    { key: "email", label: "Email", value: (r) => r.email, render: (r) => <span className="text-slate-600">{r.email}</span> },
    { key: "created", label: "Signed up", value: (r) => time(r.createdAt), render: (r) => date(r.createdAt), firstDesc: true },
    { key: "seen", label: "Last seen", value: (r) => time(r.lastSeenAt), render: (r) => <span title={r.lastSeenAt ?? undefined}>{ago(r.lastSeenAt)}</span>, firstDesc: true },
    { key: "via", label: "Via", value: (r) => r.via },
    { key: "focus", label: "Focus", value: (r) => r.focus },
    { key: "ws", label: "Workspaces", value: (r) => r.workspaces, align: "right", firstDesc: true },
    { key: "boards", label: "Boards", value: (r) => r.boards, align: "right", firstDesc: true },
    { key: "days", label: "Active days", value: (r) => r.activeDays, align: "right", firstDesc: true },
    { key: "uses", label: "Feature uses", value: (r) => r.uses + r.renders, align: "right", firstDesc: true },
    { key: "mcp", label: "AI assistants", value: (r) => r.mcp, align: "right", firstDesc: true },
    {
      key: "storage", label: "Storage", value: (r) => r.storageBytes, align: "right", firstDesc: true,
      render: (r) => <span title={`${usd(r.storageUsd)} a month`}>{r.storageBytes ? bytes(r.storageBytes) : "–"}</span>,
    },
  ];
  const filters: Filter<PersonRow>[] = [
    { key: "active", label: "Active in range", test: (r) => r.activeDays > 0 || inRange(r.lastSeenAt) },
    { key: "new", label: "New in range", test: (r) => inRange(r.createdAt) },
    { key: "dormant", label: "Not seen in 30 days", test: (r) => !r.lastSeenAt || Date.now() - new Date(r.lastSeenAt).getTime() > 30 * 86400_000 },
    { key: "unverified", label: "Unverified", test: (r) => !r.verified },
    { key: "ai", label: "Uses AI", test: (r) => r.mcp > 0 || r.renders > 0 || r.uses > 0 },
  ];
  return (
    <DataTable rows={rows} columns={columns} filters={filters} search={(r) => `${r.name} ${r.email} ${r.focus ?? ""} ${r.via}`}
        href={(r) => `/admin/people/${r.id}`} initialSort={{ key: "seen", desc: true }} csvName="schema-people" noun={["person", "people"]} />
  );
}

/** Every workspace (up to 5,000), most recently edited first. Click a row for the workspace's page. */
export function WorkspacesTable({ rows }: { rows: WorkspaceRow[] }) {
  const columns: Column<WorkspaceRow>[] = [
    { key: "name", label: "Workspace", value: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: "created", label: "Created", value: (r) => time(r.createdAt), render: (r) => date(r.createdAt), firstDesc: true },
    { key: "members", label: "Members", value: (r) => r.members, align: "right", firstDesc: true },
    { key: "active", label: "Active members", value: (r) => r.active, align: "right", firstDesc: true },
    { key: "boards", label: "Boards", value: (r) => r.boards, align: "right", firstDesc: true },
    { key: "items", label: "Items", value: (r) => r.items, render: (r) => (r.items == null ? "–" : fmt(r.items)), align: "right", firstDesc: true },
    { key: "edit", label: "Last board edit", value: (r) => time(r.lastEdit), render: (r) => ago(r.lastEdit), firstDesc: true },
    { key: "mcp", label: "MCP servers", value: (r) => r.mcp, align: "right", firstDesc: true },
    { key: "sso", label: "SSO", value: (r) => (r.sso ? "On" : null) },
  ];
  const filters: Filter<WorkspaceRow>[] = [
    { key: "active", label: "Active in range", test: (r) => r.active > 0 },
    { key: "team", label: "2+ members", test: (r) => r.members >= 2 },
    { key: "empty", label: "No boards", test: (r) => r.boards === 0 },
    { key: "mcp", label: "Has MCP", test: (r) => r.mcp > 0 },
  ];
  return (
    <DataTable rows={rows} columns={columns} filters={filters} search={(r) => r.name}
        href={(r) => `/admin/workspaces/${r.id}`} initialSort={{ key: "edit", desc: true }} csvName="schema-workspaces" noun={["workspace", "workspaces"]} />
  );
}
