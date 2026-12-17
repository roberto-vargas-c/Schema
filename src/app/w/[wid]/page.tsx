import Link from "next/link";
import { Star, Users, Lock, Folder, FolderPlus, Cable } from "lucide-react";
import { db } from "@/lib/db";
import { atLeast, memberScope, visibleBoardsWhere, visibleFoldersWhere } from "@/lib/permissions";
import { loadWorkspace } from "@/lib/workspace";
import { toggleStar, toggleFolderStar, deleteBoard, createFolder, renameFolder, deleteFolder, moveBoardToFolder } from "@/app/actions/workspace";
import { AutoSubmitSelect } from "@/components/AutoSubmitSelect";
import { NewBoardButton } from "@/components/NewBoardButton";
import { MigrateFromMiro } from "@/components/MigrateFromMiro";
import { ConfirmButton } from "@/components/ConfirmButton";
import { BoardThumb } from "@/components/BoardThumb";
import { BoardCoverButton } from "@/components/BoardCover";
import { initI18n, tr } from "@/lib/i18n/server";

export default async function BoardsPage({
  params,
  searchParams,
}: {
  params: Promise<{ wid: string }>;
  searchParams: Promise<{ team?: string; starred?: string; q?: string; folder?: string }>;
}) {
  await initI18n();
  const { wid } = await params;
  const { team, starred, q, folder } = await searchParams;
  const { user, role, workspace } = await loadWorkspace(wid);
  const isAdmin = atLeast(role, "ADMIN");
  const scope = (await memberScope(user.id, wid))!;
  /** Members edit every board they can open here (lib/permissions), so they can set its cover. */
  const canEditBoards = atLeast(role, "MEMBER");
  const teams = await db.team.findMany({ where: { workspaceId: wid }, orderBy: { name: "asc" } });
  const folders = await db.folder.findMany({ where: { workspaceId: wid, ...visibleFoldersWhere(scope) }, orderBy: { name: "asc" } });
  const currentFolder = folder ? folders.find((f) => f.id === folder) : undefined;
  const starredFolderIds = new Set((await db.folderStar.findMany({ where: { userId: user.id, folder: { workspaceId: wid } }, select: { folderId: true } })).map((s) => s.folderId));
  const templates = await db.boardTemplate.findMany({
    where: { workspaceId: wid }, orderBy: { createdAt: "desc" },
    select: { id: true, name: true, description: true, createdById: true },
  });
  const templateAuthors = new Map((await db.user.findMany({
    where: { id: { in: templates.map((t) => t.createdById) } }, select: { id: true, name: true },
  })).map((u) => [u.id, u.name]));

  const boards = await db.board.findMany({
    where: {
      workspaceId: wid,
      ...visibleBoardsWhere(scope),
      ...(team ? { teamId: team } : {}),
      ...(currentFolder ? { folderId: currentFolder.id } : {}),
      ...(starred ? { stars: { some: { userId: user.id } } } : {}),
      ...(q ? { title: { contains: q, mode: "insensitive" as const } } : {}),
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true, title: true, updatedAt: true, visibility: true, createdById: true, folderId: true, cover: true,
      team: { select: { name: true } },
      createdBy: { select: { name: true } },
      stars: { where: { userId: user.id }, select: { userId: true } },
    },
  });

  const tab = (label: string, href: string, active: boolean) => (
    <Link href={href} className={`rounded-full px-3 py-1 text-sm ${active ? "bg-ink text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"}`}>
      {label}
    </Link>
  );

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{workspace.name}</h1>
          <p className="text-sm text-slate-500">{tr("Boards you can open in this workspace")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/w/${wid}/mcp`} className="btn-outline" title={tr("Connect Claude, ChatGPT, Cursor and other AI tools to your boards (MCP)")}>
            <Cable size={16} />{" "}{tr("Connect AI tools")}
          </Link>
          {atLeast(role, "MEMBER") && (<>
            <MigrateFromMiro workspaceId={wid} folderId={currentFolder?.id ?? ""} />
            <NewBoardButton
              workspaceId={wid}
              teams={teams.map((t) => ({ id: t.id, name: t.name }))}
              folders={folders.map((f) => ({ id: f.id, name: f.name }))}
              folderId={currentFolder?.id ?? ""}
              customTemplates={templates.map((t) => ({
                id: t.id, name: t.name, description: t.description, by: templateAuthors.get(t.createdById) ?? "someone",
                canDelete: isAdmin || t.createdById === user.id,
              }))}
            />
          </>)}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {tab(tr("All boards"), `/w/${wid}`, !team && !starred && !currentFolder)}
        {tab(tr("Starred"), `/w/${wid}?starred=1`, !!starred)}
        {teams.map((t) => tab(t.name, `/w/${wid}?team=${t.id}`, team === t.id))}
        <form className="ml-auto">
          <input name="q" defaultValue={q} placeholder={tr("Search boards")} className="input w-56" />
        </form>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {folders.map((f) => (
          <Link key={f.id} href={`/w/${wid}?folder=${f.id}`}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ring-1 ${currentFolder?.id === f.id ? "bg-brand-50 text-brand-700 ring-brand-300" : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50"}`}>
            <Folder size={14} /> {f.name}
          </Link>
        ))}
        {atLeast(role, "MEMBER") && (
          <details className="relative">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-slate-500 hover:bg-white hover:text-slate-700">
              <FolderPlus size={14} />{" "}{tr("New folder")}
            </summary>
            <form action={createFolder.bind(null, wid)} className="card m-pop absolute left-0 top-10 z-20 flex w-72 gap-2 p-2">
              <input name="name" className="input py-1" placeholder={tr("Folder name, e.g. Casa Lomas")} required autoFocus />
              <button className="btn-primary py-1">{tr("Add")}</button>
            </form>
          </details>
        )}
      </div>

      {starred && starredFolderIds.size > 0 && (
        <div className="mt-6">
          <h2 className="text-sm font-medium text-slate-500">{tr("Starred projects")}</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {folders.filter((f) => starredFolderIds.has(f.id)).map((f) => (
              <li key={f.id}>
                <Link href={`/w/${wid}?folder=${f.id}`} className="card flex items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50">
                  <Folder size={16} className="text-brand-600" /> {f.name}
                  <Star size={14} className="text-amber-500" fill="currentColor" />
                </Link>
              </li>
            ))}
          </ul>
          <h2 className="mt-6 text-sm font-medium text-slate-500">{tr("Starred boards")}</h2>
        </div>
      )}

      {currentFolder && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Folder size={18} className="text-brand-600" />
          {atLeast(role, "MEMBER") ? (
            <form action={renameFolder.bind(null, currentFolder.id)} className="flex items-center gap-2">
              <input name="name" defaultValue={currentFolder.name} className="rounded-md border border-transparent bg-transparent px-1 py-0.5 text-lg font-semibold hover:border-slate-200 focus:border-brand-500 focus:outline-none" aria-label={tr("Folder name")} />
            </form>
          ) : <h2 className="text-lg font-semibold">{currentFolder.name}</h2>}
          <form action={toggleFolderStar.bind(null, currentFolder.id)}>
            {starredFolderIds.has(currentFolder.id) ? (
              <button title={tr("Unstar this project")} className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-amber-600 hover:bg-amber-50">
                <Star size={16} fill="currentColor" />{" "}{tr("Starred")}
              </button>
            ) : (
              <button title={tr("Star this project")} className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100 hover:text-amber-600">
                <Star size={16} />{" "}{tr("Star")}
              </button>
            )}
          </form>
          {isAdmin && (
            <ConfirmButton action={deleteFolder.bind(null, currentFolder.id)} message={tr("Delete the folder “{name}”? Its boards are kept and move out of the folder.", { name: currentFolder.name })}
              className="ml-auto text-xs text-slate-400 hover:text-rose-600">
              {tr("Delete folder")}
            </ConfirmButton>
          )}
        </div>
      )}

      {boards.length === 0 ? (
        <div className="card mt-8 p-12 text-center text-slate-500">{starred ? tr("No starred boards yet. Use the star on a board to keep it here and in the sidebar.") : currentFolder ? tr("This folder is empty. Create a board here, or move one in from All boards.") : tr("No boards yet. Create one to get started.")}</div>
      ) : (
        <ul className="m-stagger mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {boards.map((b) => {
            const canManage = isAdmin || b.createdById === user.id;
            const isStarred = b.stars.length > 0;
            return (
              <li key={b.id} className="card m-lift group overflow-hidden">
                <div className="relative">
                  <Link href={`/board/${b.id}`} className="block">
                    <BoardThumb boardId={b.id} version={b.updatedAt.getTime()} cover={b.cover} className="aspect-[2/1] border-b border-slate-100" />
                  </Link>
                  {canEditBoards && <BoardCoverButton boardId={b.id} title={b.title} hasCover={!!b.cover} />}
                </div>
                <div className="flex items-start gap-2 p-4">
                  <Link href={`/board/${b.id}`} className="min-w-0 flex-1">
                    <div className="truncate font-medium">{b.title}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                      {b.visibility === "TEAM" && <Users size={12} />}
                      {b.visibility === "PRIVATE" && <Lock size={12} />}
                      {b.team?.name ?? tr("Workspace")} · {b.createdBy.name} · {b.updatedAt.toLocaleDateString()}
                    </div>
                  </Link>
                  <form action={toggleStar.bind(null, b.id)}>
                    <button title={isStarred ? tr("Unstar") : tr("Star")} className="p-1 text-slate-400 hover:text-amber-500">
                      <Star size={16} fill={isStarred ? "#f59e0b" : "none"} color={isStarred ? "#f59e0b" : "currentColor"} />
                    </button>
                  </form>
                  {canManage && (
                    <ConfirmButton action={deleteBoard.bind(null, b.id)} message={tr("Delete “{title}”? This can't be undone.", { title: b.title })}
                      className="p-1 text-xs text-slate-400 opacity-0 hover:text-rose-600 group-hover:opacity-100">
                      {tr("Delete")}
                    </ConfirmButton>
                  )}
                </div>
                {canManage && folders.length > 0 && (
                  <div className="-mt-2 flex items-center gap-1.5 px-4 pb-3 text-xs text-slate-500">
                    <Folder size={12} />
                    <AutoSubmitSelect action={moveBoardToFolder.bind(null, b.id)} name="folderId" defaultValue={b.folderId ?? ""} label={tr("Move to folder")}
                      className="min-w-0 max-w-full cursor-pointer rounded border-0 bg-transparent py-0 pl-0 pr-6 text-xs text-slate-500 hover:text-slate-800 focus:ring-1 focus:ring-brand-300"
                      options={[{ value: "", label: tr("No folder") }, ...folders.map((f) => ({ value: f.id, label: f.name }))]} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
