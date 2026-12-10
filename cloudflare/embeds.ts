/**
 * HTML embeds on Cloudflare: pages people put on boards, answered straight from the R2 bucket with the headers that
 * shut them in (src/lib/board/htmlEmbed.ts). No database and no Next.js on the way, so showing an embed costs one
 * bucket read, and on a custom domain not even that once the edge has cached it.
 */
import { EMBED_PREVIEW_KEY, embedHeaders, embedKeyOf, onEmbedHost, previewShell } from "../src/lib/board/htmlEmbed";

export type EmbedEnv = { APP_URL?: string; EMBED_ORIGIN?: string; MEDIA?: R2Bucket };

const notFound = () => new Response("Not found", { status: 404 });

/** Whether this host is only there to serve embeds (a domain of its own, not the app's and not workers.dev). */
function embedOnlyHost(host: string, env: EmbedEnv): boolean {
  if (!env.EMBED_ORIGIN || host.endsWith(".workers.dev")) return false;
  try {
    return new URL(env.EMBED_ORIGIN).host === host && (!env.APP_URL || new URL(env.APP_URL).host !== host);
  } catch {
    return false;
  }
}

/**
 * Answers a request for an embed, or returns null when the request is for something else. `next` hands the request to
 * the app, which reads embeds kept in the database (deployments without a bucket).
 */
export async function serveEmbed(req: Request, env: EmbedEnv, ctx: ExecutionContext, next: () => Promise<Response>): Promise<Response | null> {
  const url = new URL(req.url);
  const key = embedKeyOf(url.pathname);
  if (key === null) {
    // The embed domain serves embeds and nothing else: no sign-in page, no API.
    return url.pathname.startsWith("/embed-html/") || embedOnlyHost(url.host, env) ? notFound() : null;
  }
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  if (!onEmbedHost(url.host, env.EMBED_ORIGIN)) return notFound();
  const apps = [env.APP_URL];
  if (key === EMBED_PREVIEW_KEY) return new Response(previewShell(apps), { headers: embedHeaders(apps, false) });

  // The edge cache works on custom domains only; on workers.dev these calls do nothing.
  const cache = (caches as unknown as { default: Cache }).default;
  const cacheKey = new Request(`${url.origin}${url.pathname}`);
  const hit = await cache.match(cacheKey).catch(() => undefined);
  if (hit) return hit;

  let res: Response;
  const obj = await env.MEDIA?.get(`embed/${key}`);
  if (obj) res = new Response(obj.body, { headers: embedHeaders(apps) });
  else {
    res = await next();
    if (!res.ok) return res;
  }
  if (req.method === "GET") ctx.waitUntil(cache.put(cacheKey, res.clone()).catch(() => {}));
  return res;
}
