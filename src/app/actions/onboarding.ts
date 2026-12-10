"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { stateFromElements } from "@/lib/board/doc";
import { PRODUCT_NAME } from "@/lib/brand";
import { onboardingCopy, fill } from "@/lib/onboarding/copy";
import { ownWorkspace } from "@/lib/onboarding/server";
import { isFocus, welcomeBoardElements } from "@/lib/onboarding/welcomeBoard";
import { randomBytes } from "node:crypto";

const workspaceName = z.string().trim().min(1).max(100);

/**
 * The welcome page's answer: names the person's own workspace, saves what they design, and (unless they unticked it)
 * makes the sample first board and opens it, where the board tips take over.
 */
export async function completeWelcome(form: FormData) {
  const user = await requireUser("/welcome");
  const focus = isFocus(form.get("focus")) ? (form.get("focus") as string) : "other";
  const sample = form.get("sample") === "on";
  const ws = await ownWorkspace(user.id);

  const name = workspaceName.safeParse(form.get("workspace"));
  if (ws && name.success && name.data !== ws.name) {
    await db.workspace.update({ where: { id: ws.id }, data: { name: name.data } });
    await audit(ws.id, user, "workspace.renamed", { type: "workspace", id: ws.id, name: name.data }, { from: ws.name });
  }
  await db.user.update({ where: { id: user.id }, data: { designFocus: focus, onboarding: "tips" }, select: { id: true } });

  // Their own workspace, or else the one /w would open.
  const wid = ws?.id ?? (await db.workspaceMember.findFirst({ where: { userId: user.id }, orderBy: { id: "asc" }, select: { workspaceId: true } }))?.workspaceId;
  if (!wid) redirect("/w/new");
  if (!sample) {
    revalidatePath(`/w/${wid}`, "layout");
    redirect(`/w/${wid}`);
  }
  const copy = onboardingCopy();
  const els = welcomeBoardElements(isFocus(focus) ? focus : "other", copy, PRODUCT_NAME);
  const board = await db.board.create({
    data: {
      workspaceId: wid,
      title: fill(copy.board.title, { product: PRODUCT_NAME }).slice(0, 120),
      createdById: user.id,
      visibility: "WORKSPACE",
      shareToken: randomBytes(18).toString("base64url"),
      content: Buffer.from(stateFromElements(els)),
    },
  });
  await audit(wid, user, "board.created", { type: "board", id: board.id, name: board.title }, { template: "welcome", focus });
  redirect(`/board/${board.id}`);
}

/** "Skip for now" on the welcome page: no questions, no sample board. The board tips still show once. */
export async function skipWelcome() {
  const user = await requireUser("/welcome");
  await db.user.update({ where: { id: user.id }, data: { onboarding: "tips" }, select: { id: true } });
  redirect("/w");
}

/** The board tips were finished or skipped: they don't show again (the board menu can still replay them). */
export async function finishTips() {
  const user = await requireUser();
  await db.user.updateMany({ where: { id: user.id, onboarding: { not: "done" } }, data: { onboarding: "done" } });
}
