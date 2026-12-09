import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { signSession, verifySession } from "./token";
import { touchSeen } from "./activity";

export const SESSION_COOKIE = "mr_session";

export async function createSession(user: { id: string; name: string; email: string; sessionVersion: number }) {
  const token = await signSession({ sub: user.id, name: user.name, email: user.email, sv: user.sessionVersion });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

/**
 * Keeps an active person signed in: a sign-in older than a day is reissued for another 30 days. Call it only
 * where cookies can be set (route handlers and server actions), with the user currentUser() just returned.
 */
export async function renewSession(user: { id: string; name: string; email: string; sessionVersion: number }) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const claims = token ? await verifySession(token) : null;
  if (!claims || claims.sub !== user.id || !claims.iat) return;
  if (Date.now() / 1000 - claims.iat < 60 * 60 * 24) return;
  await createSession(user);
}

export async function destroySession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function currentUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const claims = await verifySession(token);
  if (!claims) return null;
  const user = await db.user.findUnique({
    where: { id: claims.sub },
    select: { id: true, name: true, email: true, color: true, emailVerifiedAt: true, sessionVersion: true, avatarVersion: true, lastSeenAt: true },
  });
  // Sessions issued before a password reset (or "sign out everywhere") are no longer valid.
  if (!user || user.sessionVersion !== claims.sv) return null;
  await touchSeen(user);
  const { lastSeenAt: _seen, ...rest } = user;
  return rest;
}

export async function requireUser(next?: string) {
  const user = await currentUser();
  if (!user) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  return user;
}
