"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { WorkspaceRole, TeamRole, BoardVisibility, LinkAccess } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { deleteBoardsWithMedia } from "@/lib/mediaCleanup";
import { requireUser } from "@/lib/session";
import { atLeast, boardAccessForUser, memberScope, ROLE_RANK, visibleBoardsWhere, workspaceRole } from "@/lib/permissions";
import { initialBoardState, stateFromElements } from "@/lib/board/doc";
import type { BoardElement } from "@/lib/board/types";
import { audit } from "@/lib/audit";
import { sendMail, APP_URL } from "@/lib/mail";
import { PRODUCT_NAME } from "@/lib/brand";
import { TEMPLATES, templateElements, type TemplateId } from "@/lib/board/templates";
import { localizeElements } from "@/lib/i18n/content";
import { getT } from "@/lib/i18n/server";
import { PLUGINS, isPluginId } from "@/components/board/plugins/registry";
import { INVITE_LINK_DAYS, INVITE_LINK_ROLES, type InviteLinkInfo } from "@/lib/inviteLink";

export type ActionResult = { error?: string; ok?: boolean; link?: string } | undefined;

async function requireRole(workspaceId: string, min: WorkspaceRole) {
  const user = await requireUser();
  const role = await workspaceRole(user.id, workspaceId);
  if (!atLeast(role, min)) throw new Error("You don't have permission to do that");
  return { user, role: role! };
}

const token = () => randomBytes(18).toString("base64url");
const name = z.string().trim().min(1, "Name is required").max(100);

// ── Workspaces ──────────────────────────────────────────────────────────────

export async function createWorkspace(form: FormData) {
  const user = await requireUser();
  const n = name.parse(form.get("name"));
  const ws = await db.workspace.create({ data: { name: n, members: { create: { userId: user.id, role: "OWNER" } } } });
  await audit(ws.id, user, "workspace.created", { type: "workspace", id: ws.id, name: n });
  redirect(`/w/${ws.id}`);
}

export async function renameWorkspace(workspaceId: string, form: FormData) {
  const { user } = await requireRole(workspaceId, "ADMIN");
  const before = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { name: true } });
  const n = name.parse(form.get("name"));
  await db.workspace.update({ where: { id: workspaceId }, data: { name: n } });
  await audit(workspaceId, user, "workspace.renamed", { type: "workspace", id: workspaceId, name: n }, { from: before.name });
  revalidatePath(`/w/${workspaceId}`, "layout");
}

/** Adds a plug-in to the workspace's Plug-ins menu, or takes it out. Admins only. */
export async function setPluginAdded(workspaceId: string, pluginId: string, added: boolean) {
  const { user } = await requireRole(workspaceId, "ADMIN");
  if (!isPluginId(pluginId)) throw new Error("Unknown plug-in");
  const ws = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { removedPlugins: true } });
  if (ws.removedPlugins.includes(pluginId) === !added) return;
  const removed = ws.removedPlugins.filter((id) => id !== pluginId && isPluginId(id));
  if (!added) removed.push(pluginId);
  await db.workspace.update({ where: { id: workspaceId }, data: { removedPlugins: removed } });
  const name = PLUGINS.find((p) => p.id === pluginId)!.name;
  await audit(workspaceId, user, added ? "workspace.plugin_added" : "workspace.plugin_removed", { type: "plugin", id: pluginId, name });
  revalidatePath(`/w/${workspaceId}/plugins`);
}

export async function deleteWorkspace(workspaceId: string) {
  await requireRole(workspaceId, "OWNER");
  await deleteBoardsWithMedia({ workspaceId });
  await db.workspace.delete({ where: { id: workspaceId } });
  redirect("/w");
}

// ── Members & invites ───────────────────────────────────────────────────────

export async function inviteMember(workspaceId: string, _: ActionResult, form: FormData): Promise<ActionResult> {
  const { user, role } = await requireRole(workspaceId, "ADMIN");
  const email = z.string().trim().toLowerCase().email().safeParse(form.get("email"));
  if (!email.success) return { error: "Enter a valid email" };
  const newRole = z.nativeEnum(WorkspaceRole).parse(form.get("role") ?? "MEMBER");
  if (ROLE_RANK[newRole] > ROLE_RANK[role]) return { error: "You can't invite someone with a higher role than yours" };
  const existing = await db.workspaceMember.findFirst({ where: { workspaceId, user: { email: email.data } } });
  if (existing) return { error: "That person is already a member" };
  const inv = await db.invite.create({
    data: {
      workspaceId,
      email: email.data,
      role: newRole,
      token: token(),
      invitedById: user.id,
      expiresAt: new Date(Date.now() + 14 * 24 * 3600 * 1000),
    },
  });
  revalidatePath(`/w/${workspaceId}/members`);
  const link = `${APP_URL()}/invite/${inv.token}`;
  const ws = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { name: true } });
  await sendMail({
    to: email.data,
    subject: `${user.name} invited you to ${ws.name} on ${PRODUCT_NAME}`,
    text: `${user.name} invited you to join the “${ws.name}” workspace on ${PRODUCT_NAME} as ${newRole.toLowerCase()}.\n\nAccept the invite:\n${link}\n\nThe link works for 14 days.`,
  });
  await audit(workspaceId, user, "member.invited", { type: "invite", id: inv.id, name: email.data }, { role: newRole });
  return { ok: true, link };
}

export async function revokeInvite(inviteId: string) {
  const inv = await db.invite.findUniqueOrThrow({ where: { id: inviteId } });
  const { user } = await requireRole(inv.workspaceId, "ADMIN");
  await db.invite.delete({ where: { id: inviteId } });
  await audit(inv.workspaceId, user, "invite.revoked", { type: "invite", id: inv.id, name: inv.email ?? "Invite link" });
  revalidatePath(`/w/${inv.workspaceId}/members`);
}

// ── Open invite link ────────────────────────────────────────────────────────
// One link per workspace that anyone can open, sign in or sign up, and join with its role. Creating a new link
// replaces the old one (so a leaked link can be reset), and it can be turned off or left to expire.

export type InviteLinkResult = { error?: string; link?: InviteLinkInfo | null } | undefined;

export async function createInviteLink(workspaceId: string, _: InviteLinkResult, form: FormData): Promise<InviteLinkResult> {
  const { user, role } = await requireRole(workspaceId, "ADMIN");
  const newRole = z.enum(INVITE_LINK_ROLES).safeParse(form.get("role") ?? "MEMBER");
  if (!newRole.success) return { error: "Pick admin, member or viewer for a link" };
  if (ROLE_RANK[newRole.data] > ROLE_RANK[role]) return { error: "You can't create a link with a higher role than yours" };
  const days = Number(form.get("days") ?? 7);
  if (!(INVITE_LINK_DAYS as readonly number[]).includes(days)) return { error: "Pick how long the link works" };
  const [, inv] = await db.$transaction([
    db.invite.deleteMany({ where: { workspaceId, reusable: true } }),
    db.invite.create({
      data: {
        workspaceId,
        role: newRole.data,
        token: token(),
        invitedById: user.id,
        reusable: true,
        expiresAt: new Date(Date.now() + days * 24 * 3600 * 1000),
      },
    }),
  ]);
  await audit(workspaceId, user, "member.invite_link_created", { type: "invite", id: inv.id, name: "Invite link" }, { role: newRole.data, days });
  revalidatePath(`/w/${workspaceId}/members`);
  return { link: { url: `${APP_URL()}/invite/${inv.token}`, role: inv.role, expiresAt: inv.expiresAt.toISOString(), uses: 0 } };
}

export async function turnOffInviteLink(workspaceId: string): Promise<InviteLinkResult> {
  const { user } = await requireRole(workspaceId, "ADMIN");
  const { count } = await db.invite.deleteMany({ where: { workspaceId, reusable: true } });
  if (count) await audit(workspaceId, user, "member.invite_link_turned_off", { type: "invite", name: "Invite link" });
  revalidatePath(`/w/${workspaceId}/members`);
  return { link: null };
}

export async function acceptInvite(inviteToken: string) {
  const user = await requireUser(`/invite/${inviteToken}`);
  const inv = await db.invite.findUnique({ where: { token: inviteToken } });
  if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) throw new Error("This invite is no longer valid");
  const already = await db.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: inv.workspaceId, userId: user.id } } });
  // Someone who is already in the workspace keeps their role; a link never changes it.
  if (already && inv.reusable) redirect(`/w/${inv.workspaceId}`);
  await db.$transaction([
    db.workspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId: inv.workspaceId, userId: user.id } },
      create: { workspaceId: inv.workspaceId, userId: user.id, role: inv.role },
      update: {},
    }),
    inv.reusable
      ? db.invite.update({ where: { id: inv.id }, data: { uses: { increment: 1 } } })
      : db.invite.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } }),
  ]);
  await audit(
    inv.workspaceId, user, inv.reusable ? "member.joined_link" : "member.joined", { type: "user", id: user.id, name: user.name },
    { role: inv.role, invite: inv.email ?? "link" },
  );
  redirect(`/w/${inv.workspaceId}`);
}

export async function changeMemberRole(memberId: string, form: FormData) {
  const m = await db.workspaceMember.findUniqueOrThrow({ where: { id: memberId } });
  const { role, user } = await requireRole(m.workspaceId, "ADMIN");
  const newRole = z.nativeEnum(WorkspaceRole).parse(form.get("role"));
  if ((m.role === "OWNER" || newRole === "OWNER") && role !== "OWNER") throw new Error("Only owners can change ownership");
  if (m.role === "OWNER" && newRole !== "OWNER") {
    const owners = await db.workspaceMember.count({ where: { workspaceId: m.workspaceId, role: "OWNER" } });
    if (owners <= 1) throw new Error("A workspace needs at least one owner");
  }
  await db.workspaceMember.update({ where: { id: memberId }, data: { role: newRole } });
  const target = await db.user.findUnique({ where: { id: m.userId }, select: { name: true } });
  await audit(m.workspaceId, user, "member.role_changed", { type: "user", id: m.userId, name: target?.name }, { from: m.role, to: newRole });
  revalidatePath(`/w/${m.workspaceId}/members`);
}

const MemberAccess = z.object({
  restricted: z.boolean(),
  folderIds: z.array(z.string().min(1).max(60)).max(1000),
  boardIds: z.array(z.string().min(1).max(60)).max(5000),
});

/**
 * Sets the folders and boards picked for a member on the Members page, and whether they open only those (plus their
 * team boards and their own) or every board shared with the workspace too. Admins only; admins and owners always
 * see everything, so it's for members and viewers.
 */
export async function setMemberAccess(memberId: string, input: z.input<typeof MemberAccess>): Promise<ActionResult> {
  const m = await db.workspaceMember.findUniqueOrThrow({
    where: { id: memberId },
    include: { folderAccess: { select: { folderId: true } }, boardAccess: { select: { boardId: true } } },
  });
  const { user } = await requireRole(m.workspaceId, "ADMIN");
  if (atLeast(m.role, "ADMIN")) return { error: "Admins and owners already open every folder and board" };
  const parsed = MemberAccess.safeParse(input);
  if (!parsed.success) return { error: "That list of folders and boards didn't look right" };
  const [folders, boards] = await Promise.all([
    db.folder.findMany({ where: { workspaceId: m.workspaceId, id: { in: [...new Set(parsed.data.folderIds)] } }, select: { id: true } }),
    db.board.findMany({ where: { workspaceId: m.workspaceId, id: { in: [...new Set(parsed.data.boardIds)] } }, select: { id: true } }),
  ]);
  const folderIds = folders.map((f) => f.id);
  const boardIds = boards.map((b) => b.id);
  await db.$transaction([
    db.workspaceMember.update({ where: { id: memberId }, data: { restricted: parsed.data.restricted } }),
    db.memberFolderAccess.deleteMany({ where: { memberId, folderId: { notIn: folderIds } } }),
    db.memberBoardAccess.deleteMany({ where: { memberId, boardId: { notIn: boardIds } } }),
    db.memberFolderAccess.createMany({ data: folderIds.map((folderId) => ({ memberId, folderId })), skipDuplicates: true }),
    db.memberBoardAccess.createMany({ data: boardIds.map((boardId) => ({ memberId, boardId })), skipDuplicates: true }),
  ]);
  const before = { folders: new Set(m.folderAccess.map((f) => f.folderId)), boards: new Set(m.boardAccess.map((b) => b.boardId)) };
  const target = await db.user.findUnique({ where: { id: m.userId }, select: { name: true } });
  await audit(m.workspaceId, user, "member.access_changed", { type: "user", id: m.userId, name: target?.name }, {
    onlyPicked: parsed.data.restricted,
    ...(m.restricted !== parsed.data.restricted ? { wasOnlyPicked: m.restricted } : {}),
    foldersAdded: folderIds.filter((id) => !before.folders.has(id)),
    foldersRemoved: [...before.folders].filter((id) => !folderIds.includes(id)),
    boardsAdded: boardIds.filter((id) => !before.boards.has(id)),
    boardsRemoved: [...before.boards].filter((id) => !boardIds.includes(id)),
  });
  revalidatePath(`/w/${m.workspaceId}`, "layout");
  return { ok: true };
}

export async function removeMember(memberId: string) {
  const user = await requireUser();
  const m = await db.workspaceMember.findUniqueOrThrow({ where: { id: memberId } });
  const self = m.userId === user.id;
  const myRole = await workspaceRole(user.id, m.workspaceId);
  if (!self && !atLeast(myRole, "ADMIN")) throw new Error("You don't have permission to do that");
  if (m.role === "OWNER") {
    if (!self && myRole !== "OWNER") throw new Error("Only owners can remove owners");
    const owners = await db.workspaceMember.count({ where: { workspaceId: m.workspaceId, role: "OWNER" } });
    if (owners <= 1) throw new Error("A workspace needs at least one owner");
  }
  await db.$transaction([
    db.teamMember.deleteMany({ where: { userId: m.userId, team: { workspaceId: m.workspaceId } } }),
    db.workspaceMember.delete({ where: { id: memberId } }),
  ]);
  const target = self ? user : await db.user.findUnique({ where: { id: m.userId }, select: { name: true } });
  await audit(m.workspaceId, user, "member.removed", { type: "user", id: m.userId, name: target?.name }, { role: m.role, left: self });
  if (self) redirect("/w");
  revalidatePath(`/w/${m.workspaceId}/members`);
}

// ── Teams ───────────────────────────────────────────────────────────────────

export async function createTeam(workspaceId: string, form: FormData) {
  const { user } = await requireRole(workspaceId, "ADMIN");
  const team = await db.team.create({
    data: {
      workspaceId,
      name: name.parse(form.get("name")),
      description: String(form.get("description") ?? "").slice(0, 300),
      members: { create: { userId: user.id, role: "LEAD" } },
    },
  });
  await audit(workspaceId, user, "team.created", { type: "team", id: team.id, name: team.name });
  revalidatePath(`/w/${workspaceId}/teams`);
}

async function requireTeamManager(teamId: string) {
  const team = await db.team.findUniqueOrThrow({ where: { id: teamId } });
  const user = await requireUser();
  const role = await workspaceRole(user.id, team.workspaceId);
  if (!atLeast(role, "ADMIN")) {
    const tm = await db.teamMember.findUnique({ where: { teamId_userId: { teamId, userId: user.id } } });
    if (tm?.role !== "LEAD") throw new Error("Only team leads and workspace admins can manage this team");
  }
  return team;
}

export async function deleteTeam(teamId: string) {
  const team = await db.team.findUniqueOrThrow({ where: { id: teamId } });
  const { user } = await requireRole(team.workspaceId, "ADMIN");
  await db.team.delete({ where: { id: teamId } });
  await audit(team.workspaceId, user, "team.deleted", { type: "team", id: team.id, name: team.name });
  revalidatePath(`/w/${team.workspaceId}/teams`);
}

export async function addTeamMember(teamId: string, form: FormData) {
  const team = await requireTeamManager(teamId);
  const userId = String(form.get("userId"));
  if (!(await workspaceRole(userId, team.workspaceId))) throw new Error("Not a workspace member");
  const role = z.nativeEnum(TeamRole).parse(form.get("role") ?? "MEMBER");
  await db.teamMember.upsert({
    where: { teamId_userId: { teamId, userId } },
    create: { teamId, userId, role },
    update: { role },
  });
  const [actor, added] = await Promise.all([requireUser(), db.user.findUnique({ where: { id: userId }, select: { name: true } })]);
  await audit(team.workspaceId, actor, "team.member_added", { type: "team", id: team.id, name: team.name }, { user: added?.name, role });
  revalidatePath(`/w/${team.workspaceId}/teams`);
}

export async function removeTeamMember(teamMemberId: string) {
  const tm = await db.teamMember.findUniqueOrThrow({ where: { id: teamMemberId } });
  const team = await requireTeamManager(tm.teamId);
  await db.teamMember.delete({ where: { id: teamMemberId } });
  const [actor, removed] = await Promise.all([requireUser(), db.user.findUnique({ where: { id: tm.userId }, select: { name: true } })]);
  await audit(team.workspaceId, actor, "team.member_removed", { type: "team", id: team.id, name: team.name }, { user: removed?.name });
  revalidatePath(`/w/${team.workspaceId}/teams`);
}

// ── Boards ──────────────────────────────────────────────────────────────────

export async function createBoard(workspaceId: string, form: FormData) {
  const { user } = await requireRole(workspaceId, "MEMBER");
  const template = String(form.get("template") ?? "blank");
  let content: Uint8Array;
  let defaultTitle: string;
  if (template.startsWith("custom:")) {
    const t = await db.boardTemplate.findFirst({ where: { id: template.slice(7), workspaceId }, omit: { elements: false } });
    if (!t) throw new Error("Unknown template");
    content = stateFromElements(t.elements as unknown as BoardElement[]);
    defaultTitle = t.name;
  } else {
    const builtIn = TEMPLATES.find((t) => t.id === template);
    if (!builtIn) throw new Error("Unknown template");
    const t = await getT();
    content = stateFromElements(localizeElements(templateElements(template as TemplateId), t));
    defaultTitle = t(builtIn.name);
  }
  const teamId = String(form.get("teamId") ?? "") || null;
  if (teamId) {
    const team = await db.team.findFirst({ where: { id: teamId, workspaceId } });
    if (!team) throw new Error("Unknown team");
  }
  const folderId = String(form.get("folderId") ?? "") || null;
  if (folderId && !(await db.folder.findFirst({ where: { id: folderId, workspaceId } }))) throw new Error("Unknown folder");
  const title = String(form.get("title") ?? "").trim() || defaultTitle;
  const board = await db.board.create({
    data: {
      workspaceId,
      teamId,
      folderId,
      title: title.slice(0, 120),
      createdById: user.id,
      visibility: teamId ? "TEAM" : "WORKSPACE",
      shareToken: token(),
      content: Buffer.from(content),
    },
  });
  await audit(workspaceId, user, "board.created", { type: "board", id: board.id, name: board.title }, { template, team: teamId, folder: folderId });
  redirect(`/board/${board.id}`);
}

/** Copies a board (its saved contents, folder, team and visibility) and opens the copy. */
export async function duplicateBoard(boardId: string) {
  const user = await requireUser();
  const board = await db.board.findUniqueOrThrow({ where: { id: boardId }, omit: { content: false } });
  const access = await boardAccessForUser(user.id, board);
  if (!access.canView || !atLeast(await workspaceRole(user.id, board.workspaceId), "MEMBER")) throw new Error("You don't have permission to do that");
  const copy = await db.board.create({
    data: {
      workspaceId: board.workspaceId,
      teamId: board.teamId,
      folderId: board.folderId,
      title: `${board.title} (copy)`.slice(0, 120),
      createdById: user.id,
      visibility: board.visibility,
      shareToken: token(),
      content: board.content ?? Buffer.from(initialBoardState("blank")),
    },
  });
  await audit(board.workspaceId, user, "board.created", { type: "board", id: copy.id, name: copy.title }, { duplicatedFrom: board.id });
  redirect(`/board/${copy.id}`);
}

// ── Folders ─────────────────────────────────────────────────────────────────

export async function createFolder(workspaceId: string, form: FormData) {
  const { user } = await requireRole(workspaceId, "MEMBER");
  const f = await db.folder.create({ data: { workspaceId, name: name.parse(form.get("name")) } });
  await audit(workspaceId, user, "folder.created", { type: "folder", id: f.id, name: f.name });
  redirect(`/w/${workspaceId}?folder=${f.id}`);
}

export async function renameFolder(folderId: string, form: FormData) {
  const folder = await db.folder.findUniqueOrThrow({ where: { id: folderId } });
  const { user } = await requireRole(folder.workspaceId, "MEMBER");
  const n = name.parse(form.get("name"));
  await db.folder.update({ where: { id: folderId }, data: { name: n } });
  await audit(folder.workspaceId, user, "folder.renamed", { type: "folder", id: folderId, name: n }, { from: folder.name });
  revalidatePath(`/w/${folder.workspaceId}`);
}

/** Deleting a folder keeps its boards; they move back to "no folder". */
export async function deleteFolder(folderId: string) {
  const folder = await db.folder.findUniqueOrThrow({ where: { id: folderId } });
  const { user } = await requireRole(folder.workspaceId, "ADMIN");
  await db.folder.delete({ where: { id: folderId } });
  await audit(folder.workspaceId, user, "folder.deleted", { type: "folder", id: folderId, name: folder.name });
  redirect(`/w/${folder.workspaceId}`);
}

export async function moveBoardToFolder(boardId: string, form: FormData) {
  const { board, user } = await requireBoardManager(boardId);
  const folderId = String(form.get("folderId") ?? "") || null;
  if (folderId && !(await db.folder.findFirst({ where: { id: folderId, workspaceId: board.workspaceId } }))) throw new Error("Unknown folder");
  await db.board.update({ where: { id: boardId }, data: { folderId }, select: { id: true } });
  await audit(board.workspaceId, user, "board.moved", { type: "board", id: board.id, name: board.title }, { folder: folderId });
  revalidatePath(`/w/${board.workspaceId}`);
}

// ── Custom templates ────────────────────────────────────────────────────────

const MAX_TEMPLATE_BYTES = 5 * 1024 * 1024;

/** Save a board's current elements (sent by the editor, which has the latest state) as a workspace template. */
export async function saveBoardAsTemplate(boardId: string, input: { name: string; description: string; elements: string }): Promise<ActionResult> {
  const user = await requireUser();
  const board = await db.board.findUniqueOrThrow({ where: { id: boardId } });
  if (!(await boardAccessForUser(user.id, board)).canEdit) return { error: "You need edit access to this board" };
  if (!atLeast(await workspaceRole(user.id, board.workspaceId), "MEMBER")) return { error: "Only workspace members can add templates" };
  const n = name.safeParse(input.name);
  if (!n.success) return { error: "Give the template a name" };
  if (input.elements.length > MAX_TEMPLATE_BYTES) return { error: "This board is too large to save as a template" };
  let elements: BoardElement[];
  try {
    const parsed = JSON.parse(input.elements);
    if (!Array.isArray(parsed) || !parsed.every((e) => e && typeof e.id === "string" && typeof e.type === "string")) throw new Error();
    elements = parsed;
  } catch {
    return { error: "Couldn't read the board" };
  }
  // Private notes and votes are personal; don't carry them into a template.
  elements = elements.filter((e) => !e.privateOwner);
  const tpl = await db.boardTemplate.create({
    data: {
      workspaceId: board.workspaceId, name: n.data, description: input.description.trim().slice(0, 200),
      elements: elements as unknown as object, createdById: user.id,
    },
  });
  await audit(board.workspaceId, user, "template.created", { type: "template", id: tpl.id, name: tpl.name }, { fromBoard: board.title });
  revalidatePath(`/w/${board.workspaceId}`);
  return { ok: true };
}

export async function deleteTemplate(templateId: string) {
  const user = await requireUser();
  const t = await db.boardTemplate.findUniqueOrThrow({ where: { id: templateId } });
  const role = await workspaceRole(user.id, t.workspaceId);
  if (t.createdById !== user.id && !atLeast(role, "ADMIN")) throw new Error("Only the author or an admin can delete a template");
  await db.boardTemplate.delete({ where: { id: templateId } });
  await audit(t.workspaceId, user, "template.deleted", { type: "template", id: t.id, name: t.name });
  revalidatePath(`/w/${t.workspaceId}`);
}

async function requireBoardManager(boardId: string) {
  const user = await requireUser();
  const board = await db.board.findUniqueOrThrow({ where: { id: boardId } });
  const access = await boardAccessForUser(user.id, board);
  if (!access.canManage) throw new Error("Only the board owner or a workspace admin can do that");
  return { user, board };
}

export async function renameBoard(boardId: string, title: string) {
  const user = await requireUser();
  const board = await db.board.findUniqueOrThrow({ where: { id: boardId } });
  if (!(await boardAccessForUser(user.id, board)).canEdit) throw new Error("No edit access");
  await db.board.update({ where: { id: boardId }, data: { title: name.parse(title) }, select: { id: true } });
  revalidatePath(`/w/${board.workspaceId}`);
}

export async function deleteBoard(boardId: string) {
  const { board, user } = await requireBoardManager(boardId);
  await deleteBoardsWithMedia({ id: boardId });
  await audit(board.workspaceId, user, "board.deleted", { type: "board", id: board.id, name: board.title });
  revalidatePath(`/w/${board.workspaceId}`);
}

export async function toggleStar(boardId: string) {
  const user = await requireUser();
  const b = await db.board.findUnique({ where: { id: boardId }, select: { id: true, workspaceId: true, teamId: true, visibility: true, createdById: true } });
  if (!b || !(await boardAccessForUser(user.id, b)).canView) return;
  const key = { userId_boardId: { userId: user.id, boardId } };
  const existing = await db.boardStar.findUnique({ where: key });
  if (existing) await db.boardStar.delete({ where: key });
  else await db.boardStar.create({ data: { userId: user.id, boardId } });
  // The sidebar lists starred boards on every workspace page and inside boards.
  revalidatePath(`/w/${b.workspaceId}`, "layout");
  revalidatePath(`/board/${boardId}`);
}

/** Star or unstar a folder (project) for the current user. */
export async function toggleFolderStar(folderId: string) {
  const user = await requireUser();
  const f = await db.folder.findUnique({ where: { id: folderId }, select: { workspaceId: true } });
  if (!f || !(await workspaceRole(user.id, f.workspaceId))) return;
  const key = { userId_folderId: { userId: user.id, folderId } };
  const existing = await db.folderStar.findUnique({ where: key });
  if (existing) await db.folderStar.delete({ where: key });
  else await db.folderStar.create({ data: { userId: user.id, folderId } });
  revalidatePath(`/w/${f.workspaceId}`, "layout");
  revalidatePath("/board/[id]", "page");
}

export async function updateBoardSharing(
  boardId: string,
  data: { linkAccess?: LinkAccess; visibility?: BoardVisibility; teamId?: string | null; resetLink?: boolean },
) {
  const { board, user } = await requireBoardManager(boardId);
  if (data.teamId) {
    const team = await db.team.findFirst({ where: { id: data.teamId, workspaceId: board.workspaceId } });
    if (!team) throw new Error("Unknown team");
  }
  const updated = await db.board.update({
    where: { id: boardId },
    data: {
      linkAccess: data.linkAccess ? z.nativeEnum(LinkAccess).parse(data.linkAccess) : undefined,
      visibility: data.visibility ? z.nativeEnum(BoardVisibility).parse(data.visibility) : undefined,
      teamId: data.teamId === undefined ? undefined : data.teamId,
      shareToken: data.resetLink ? token() : undefined,
    },
    select: { linkAccess: true, visibility: true, teamId: true, shareToken: true },
  });
  await audit(board.workspaceId, user, "board.sharing_changed", { type: "board", id: board.id, name: board.title }, {
    ...(data.linkAccess ? { linkAccess: { from: board.linkAccess, to: updated.linkAccess } } : {}),
    ...(data.visibility ? { visibility: { from: board.visibility, to: updated.visibility } } : {}),
    ...(data.teamId !== undefined ? { team: updated.teamId } : {}),
    ...(data.resetLink ? { linkReset: true } : {}),
  });
  return updated;
}

/**
 * Boards the person can open in a workspace, for the board tabs' "Open a board" list: the most recently changed first, or
 * those whose title contains `query`.
 */
export async function boardsToOpen(workspaceId: string, query: string): Promise<{ id: string; title: string; folder: string | null }[]> {
  const user = await requireUser();
  const scope = await memberScope(user.id, workspaceId);
  if (!scope) return [];
  const q = query.trim().slice(0, 100);
  const boards = await db.board.findMany({
    where: { workspaceId, ...visibleBoardsWhere(scope), ...(q ? { title: { contains: q, mode: "insensitive" as const } } : {}) },
    orderBy: { updatedAt: "desc" },
    take: 30,
    select: { id: true, title: true, folder: { select: { name: true } } },
  });
  return boards.map((b) => ({ id: b.id, title: b.title, folder: b.folder?.name ?? null }));
}
