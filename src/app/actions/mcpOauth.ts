"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { APP_URL } from "@/lib/mail";
import { clientFor, issueMcpCode } from "@/lib/mcpServer/oauth";

const back = (redirectUri: string, params: Record<string, string>) => {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  u.searchParams.set("iss", APP_URL());
  return u.toString();
};

/** The person allows the AI assistant: back to it with a one-time code. */
export async function allowMcpClient(clientId: string, redirectUri: string, state: string, challenge: string) {
  const client = await clientFor(clientId, redirectUri);
  if (!client || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) throw new Error("Unknown assistant");
  const user = await requireUser();
  redirect(back(redirectUri, { code: await issueMcpCode(user.id, client.id, redirectUri, challenge), state: state.slice(0, 500) }));
}

/** The person says no: back to the assistant, which shows that. */
export async function denyMcpClient(clientId: string, redirectUri: string, state: string) {
  if (!(await clientFor(clientId, redirectUri))) throw new Error("Unknown assistant");
  redirect(back(redirectUri, { error: "access_denied", state: state.slice(0, 500) }));
}

/** Disconnects an AI assistant from the person's account: its tokens stop working. */
export async function disconnectMcpGrant(grantId: string) {
  const user = await requireUser();
  await db.mcpGrant.deleteMany({ where: { id: grantId, userId: user.id } });
  revalidatePath("/w", "layout");
}
