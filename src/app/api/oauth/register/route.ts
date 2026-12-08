import { db } from "@/lib/db";
import { CORS, okRedirectUri } from "@/lib/mcpServer/oauth";

const err = (description: string, error = "invalid_client_metadata") =>
  Response.json({ error, error_description: description }, { status: 400, headers: CORS });

/**
 * Dynamic client registration (RFC 7591) for AI assistants connecting to the MCP server. Public clients only: no secret,
 * PKCE instead. Anyone can register; nothing works until a person allows the assistant on /oauth/authorize.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return err("Send the client's metadata as JSON");
  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every(okRedirectUri)) {
    return err("redirect_uris must be 1 to 10 https addresses (or http on localhost)", "invalid_redirect_uri");
  }
  if (body.token_endpoint_auth_method && body.token_endpoint_auth_method !== "none") return err("Only public clients (token_endpoint_auth_method \"none\") are supported");
  const raw = typeof body.client_name === "string" ? body.client_name.replace(/[\u0000-\u001f]/g, "").trim() : "";
  const name = (raw || "An AI assistant").slice(0, 80);
  const client = await db.mcpClient.create({ data: { name, redirectUris: uris as string[] } });
  return Response.json({
    client_id: client.id,
    client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
    client_name: client.name,
    redirect_uris: client.redirectUris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  }, { status: 201, headers: { ...CORS, "cache-control": "no-store" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
