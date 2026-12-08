import { CORS, tokensForCode, tokensForRefresh } from "@/lib/mcpServer/oauth";

const out = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { ...CORS, "cache-control": "no-store", pragma: "no-cache" } });

/** The token endpoint for AI assistants: a code (with its PKCE verifier) or a refresh token for new tokens. */
export async function POST(req: Request) {
  let p: URLSearchParams;
  const type = req.headers.get("content-type") ?? "";
  try {
    p = type.includes("application/json")
      ? new URLSearchParams(Object.entries((await req.json()) as Record<string, string>).map(([k, v]) => [k, String(v)]))
      : new URLSearchParams(await req.text());
  } catch {
    return out({ error: "invalid_request", error_description: "Send a form" }, 400);
  }
  const clientId = p.get("client_id") ?? "";
  if (!clientId) return out({ error: "invalid_client", error_description: "client_id is missing" }, 401);
  const grant = p.get("grant_type");
  const r = grant === "authorization_code"
    ? await tokensForCode(p.get("code") ?? "", clientId, p.get("redirect_uri") ?? "", p.get("code_verifier") ?? "")
    : grant === "refresh_token"
      ? await tokensForRefresh(p.get("refresh_token") ?? "", clientId)
      : { error: "unsupported_grant_type" as const, error_description: "Use authorization_code or refresh_token" };
  return "error" in r ? out(r, 400) : out(r);
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
