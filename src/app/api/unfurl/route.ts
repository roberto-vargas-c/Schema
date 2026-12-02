import { NextResponse } from "next/server";
import { fetchPublic, readLimited } from "@/lib/safeFetch";
import { currentUser } from "@/lib/session";
import { fromOembed, hostLabel, oembedEndpoint, parsePreview, type LinkPreview } from "@/lib/linkPreview";

// Fetches a page's title, description and preview picture for link cards. Guards against server-side request forgery:
// only http(s), only public IPs, a few redirects at most, small and slow responses cut off.
// YouTube and Vimeo are asked through oEmbed: their pages often answer servers with a consent or bot-check page instead.

const UA = "Mozilla/5.0 (compatible; SchemaLinkPreview/1.0)";

async function viaOembed(endpoint: string, page: URL): Promise<LinkPreview | null> {
  try {
    const { res } = await fetchPublic(new URL(endpoint), { headers: { "user-agent": UA, accept: "application/json" } });
    if (!res.ok) return null;
    return fromOembed(JSON.parse(new TextDecoder().decode(await readLimited(res, 64 * 1024))), page);
  } catch { return null; }
}

async function viaPage(start: URL): Promise<LinkPreview> {
  let url = start;
  try {
    const got = await fetchPublic(url, { headers: { "user-agent": UA, accept: "text/html" } });
    const res = got.res;
    url = got.url;
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("text/html")) {
      res.body?.cancel().catch(() => {});
      return { title: null, description: null, site: hostLabel(url), image: null };
    }
    // Read at most 512 KB: the tags we want are in <head>.
    const reader = res.body!.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (size < 512 * 1024) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
    }
    reader.cancel().catch(() => {});
    return parsePreview(new TextDecoder().decode(Buffer.concat(chunks)), url);
  } catch {
    return { title: null, description: null, site: hostLabel(url), image: null };
  }
}

export async function GET(req: Request) {
  if (!(await currentUser())) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  const raw = new URL(req.url).searchParams.get("url") ?? "";
  let url: URL;
  try { url = new URL(raw); } catch { return NextResponse.json({ error: "Invalid URL" }, { status: 400 }); }
  if (url.protocol !== "https:" && url.protocol !== "http:") return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
  const endpoint = oembedEndpoint(url);
  const preview = (endpoint && (await viaOembed(endpoint, url))) || (await viaPage(url));
  return NextResponse.json(preview);
}
