import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { db } from "@/lib/db";
import { APP_URL } from "@/lib/mail";
import { fetchPublic, readLimited } from "@/lib/safeFetch";

// Sign-in for Schema's MCP server (/api/mcp), so AI assistants such as Claude, ChatGPT, Claude Code or Cursor can use a
// person's boards. It is the OAuth 2.1 flow the MCP spec asks for:
// - the assistant finds the server's metadata (/.well-known/oauth-protected-resource, /.well-known/oauth-authorization-server),
// - registers itself (POST /api/oauth/register, dynamic client registration, public clients only), or uses the https
//   address of its client metadata document as its client_id,
// - sends the person to /oauth/authorize, where they allow it, and gets a one-time code (5 minutes, PKCE S256 required),
// - trades the code for an access token (1 hour) and a refresh token (60 days, rotated on use) at POST /api/oauth/token.
// Schema keeps only hashes of the tokens. People see and disconnect their assistants on Workspace → MCP connections.

export const ACCESS_SECONDS = 3600;
const REFRESH_DAYS = 60;
export const MCP_SCOPE = "boards";

export const mcpResource = () => `${APP_URL()}/api/mcp`;
export const resourceMetadataUrl = () => `${APP_URL()}/.well-known/oauth-protected-resource`;

/** The CORS headers browser-based MCP clients need; everything here uses bearer tokens, never cookies. */
export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id",
  "access-control-expose-headers": "www-authenticate, mcp-session-id",
};

const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const codeKey = () => new TextEncoder().encode(`schema-mcp-code:${process.env.AUTH_SECRET}`);

/** A redirect address an assistant may register: https, or http on this computer (Claude Code, Cursor and other local apps). */
export function okRedirectUri(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 500) return false;
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.username || u.password || u.hash) return false;
  if (u.protocol === "https:") return true;
  return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]");
}

/** The client, when this redirect address is one of its own. */
export async function clientFor(clientId: string, redirectUri: string) {
  if (!clientId || clientId.length > 500) return null;
  const client = clientId.startsWith("https://") ? await metadataClient(clientId) : await db.mcpClient.findUnique({ where: { id: clientId } });
  return client && client.redirectUris.includes(redirectUri) ? client : null;
}

/**
 * A client identified by the https address of its client metadata document (the MCP spec's preferred way, which Claude
 * uses by default): Schema reads the document, checks it names itself, and keeps a copy for a day.
 */
async function metadataClient(url: string) {
  const cached = await db.mcpClient.findUnique({ where: { id: url } });
  if (cached && Date.now() - cached.updatedAt.getTime() < 86400_000) return cached;
  let doc: { client_id?: unknown; client_name?: unknown; redirect_uris?: unknown; token_endpoint_auth_method?: unknown };
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.pathname === "/" || u.hash) return null;
    const { res } = await fetchPublic(u, { headers: { accept: "application/json" }, timeoutMs: 5000 });
    if (!res.ok) { res.body?.cancel().catch(() => {}); return cached; }
    doc = JSON.parse(new TextDecoder().decode(await readLimited(res, 64 * 1024)));
  } catch {
    return cached; // keep using the last good copy while the document can't be read
  }
  const uris = Array.isArray(doc.redirect_uris) ? doc.redirect_uris.filter(okRedirectUri).slice(0, 20) : [];
  if (doc.client_id !== url || !uris.length) return null;
  if (doc.token_endpoint_auth_method && doc.token_endpoint_auth_method !== "none") return null;
  const name = (typeof doc.client_name === "string" ? doc.client_name.replace(/[\u0000-\u001f]/g, "").trim() : "").slice(0, 80) || new URL(url).host;
  return db.mcpClient.upsert({ where: { id: url }, create: { id: url, name, redirectUris: uris }, update: { name, redirectUris: uris } });
}

/** The one-time code for an assistant after the person allowed it. */
export async function issueMcpCode(userId: string, clientId: string, redirectUri: string, challenge: string) {
  return new SignJWT({ sub: userId, cid: clientId, ru: redirectUri, cc: challenge })
    .setProtectedHeader({ alg: "HS256" }).setJti(randomBytes(16).toString("hex")).setIssuedAt().setExpirationTime("5m").sign(codeKey());
}

const newTokens = () => {
  const access = `sch_mcp_${randomBytes(32).toString("base64url")}`;
  const refresh = `sch_mcr_${randomBytes(32).toString("base64url")}`;
  const now = Date.now();
  return {
    access, refresh,
    data: {
      accessHash: hash(access), refreshHash: hash(refresh),
      accessExpiresAt: new Date(now + ACCESS_SECONDS * 1000), refreshExpiresAt: new Date(now + REFRESH_DAYS * 86400_000),
    },
  };
};

const answer = (t: ReturnType<typeof newTokens>) => ({
  access_token: t.access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: t.refresh, scope: MCP_SCOPE,
});

export type TokenError = { error: "invalid_grant" | "invalid_request" | "invalid_client"; error_description: string };

/** Trades a code for tokens, once, checking the client, the redirect address and the PKCE verifier. */
export async function tokensForCode(code: string, clientId: string, redirectUri: string, verifier: string): Promise<ReturnType<typeof answer> | TokenError> {
  let p: { sub?: string; cid?: string; ru?: string; cc?: string; jti?: string };
  try { p = (await jwtVerify(code, codeKey())).payload as typeof p; } catch { return { error: "invalid_grant", error_description: "The code is unknown or expired" }; }
  if (!p.sub || !p.jti || p.cid !== clientId || p.ru !== redirectUri) return { error: "invalid_grant", error_description: "The code was issued to another client or address" };
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || createHash("sha256").update(verifier).digest("base64url") !== p.cc) {
    return { error: "invalid_grant", error_description: "The code verifier doesn't match" };
  }
  if (!(await db.user.findUnique({ where: { id: p.sub }, select: { id: true } }))) return { error: "invalid_grant", error_description: "Unknown user" };
  const t = newTokens();
  try {
    await db.mcpGrant.create({ data: { userId: p.sub, clientId, codeId: p.jti, ...t.data } });
  } catch {
    return { error: "invalid_grant", error_description: "The code was used already" };
  }
  return answer(t);
}

/** New tokens for a refresh token; the old pair stops working. */
export async function tokensForRefresh(refresh: string, clientId: string): Promise<ReturnType<typeof answer> | TokenError> {
  const grant = await db.mcpGrant.findUnique({ where: { refreshHash: hash(refresh) } });
  if (!grant || grant.clientId !== clientId || grant.refreshExpiresAt < new Date()) {
    return { error: "invalid_grant", error_description: "The refresh token is unknown, expired or for another client" };
  }
  const t = newTokens();
  // Only replace the pair if nobody else did in the meantime (a refresh token works once).
  const n = await db.mcpGrant.updateMany({ where: { id: grant.id, refreshHash: grant.refreshHash }, data: t.data });
  if (!n.count) return { error: "invalid_grant", error_description: "The refresh token was used already" };
  return answer(t);
}

/** The person an assistant calls for ("Authorization: Bearer sch_mcp_…"), with the assistant's name; null without a valid token. */
export async function mcpCaller(req: Request) {
  const m = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(sch_mcp_[A-Za-z0-9_-]{20,100})$/);
  if (!m) return null;
  const g = await db.mcpGrant.findUnique({
    where: { accessHash: hash(m[1]) },
    include: { user: { select: { id: true, name: true, email: true } }, client: { select: { name: true } } },
  });
  if (!g || g.accessExpiresAt < new Date()) return null;
  if (!g.lastUsedAt || Date.now() - g.lastUsedAt.getTime() > 3600_000) {
    await db.mcpGrant.update({ where: { id: g.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  }
  return { user: g.user, client: g.client.name, grantId: g.id };
}

/** The 401 that tells an assistant where to sign in. */
export function unauthorized(message = "Sign in to Schema to use its MCP server") {
  return new Response(JSON.stringify({ error: "invalid_token", error_description: message }), {
    status: 401,
    headers: {
      ...CORS, "content-type": "application/json",
      "www-authenticate": `Bearer resource_metadata="${resourceMetadataUrl()}", scope="${MCP_SCOPE}"`,
    },
  });
}
