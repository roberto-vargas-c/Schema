import { appOrigins, loadEmbed } from "@/lib/embedStore";
import { EMBED_PREVIEW_KEY, embedHeaders, isEmbedKey, onEmbedHost, previewShell } from "@/lib/board/htmlEmbed";

// Serves an HTML embed: somebody's page, with headers that shut it in (see htmlEmbed.ts). On Cloudflare the Worker
// answers these from object storage before the request gets here (cloudflare/worker.ts); this route covers Node hosts
// and deployments without a bucket. With EMBED_ORIGIN set it answers only on that host.
export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  if (!onEmbedHost(host, process.env.EMBED_ORIGIN)) return new Response("Not found", { status: 404 });
  const apps = appOrigins(req);
  if (key === EMBED_PREVIEW_KEY) return new Response(previewShell(apps), { headers: embedHeaders(apps, false) });
  if (!isEmbedKey(key)) return new Response("Not found", { status: 404 });
  const body = await loadEmbed(key);
  if (!body) return new Response("Not found", { status: 404 });
  return new Response(body, { headers: embedHeaders(apps) });
}
