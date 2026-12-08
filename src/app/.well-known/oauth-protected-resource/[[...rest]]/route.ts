import { CORS, MCP_SCOPE, mcpResource } from "@/lib/mcpServer/oauth";
import { APP_URL } from "@/lib/mail";
import { PRODUCT_NAME } from "@/lib/brand";

/** OAuth protected resource metadata for the MCP server (RFC 9728); also answered at …/oauth-protected-resource/api/mcp. */
export function GET() {
  return Response.json({
    resource: mcpResource(),
    authorization_servers: [APP_URL()],
    scopes_supported: [MCP_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: `${PRODUCT_NAME} boards`,
  }, { headers: { ...CORS, "cache-control": "public, max-age=3600" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
