import { CORS, MCP_SCOPE } from "@/lib/mcpServer/oauth";
import { APP_URL } from "@/lib/mail";

/** OAuth authorization server metadata (RFC 8414) for AI assistants signing in to the MCP server. */
export function GET() {
  const base = APP_URL();
  return Response.json({
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/api/oauth/token`,
    registration_endpoint: `${base}/api/oauth/register`,
    scopes_supported: [MCP_SCOPE],
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
  }, { headers: { ...CORS, "cache-control": "public, max-age=3600" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
