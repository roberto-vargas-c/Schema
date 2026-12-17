// Research in the chat of the AI panel: Claude can search the web and read pages while it answers, and its reply comes
// with the pages it used. Both tools run on Anthropic's side (web search and web fetch server tools): this server never
// opens a page itself. Web fetch only opens addresses that are already in the conversation (typed by the person, on the
// board, or found by a search), so a page can't send Claude to an address of its own making.

/** A page a reply drew on. */
export type WebSource = { title: string; url: string };

/** The most searches and pages for one reply, and the most of a page that is read (in tokens). */
export const MAX_SEARCHES = 5, MAX_PAGES = 5, PAGE_TOKENS = 20_000;
/** The most sources listed under a reply. */
export const MAX_SOURCES = 12;

/** The web tools as the Messages API takes them. */
export const WEB_TOOLS = [
  { type: "web_search_20260318", name: "web_search", max_uses: MAX_SEARCHES },
  { type: "web_fetch_20260318", name: "web_fetch", max_uses: MAX_PAGES, max_content_tokens: PAGE_TOKENS, citations: { enabled: true } },
] as const;

/** Research is on unless the server turns it off with AI_WEB_RESEARCH=off (for an Anthropic organization without web search, or to keep the chat to the board). */
export const webResearchOn = (env: Record<string, string | undefined> = process.env) => !/^(off|false|0|no)$/i.test((env.AI_WEB_RESEARCH ?? "").trim());

/** An address as a link people can safely click: http or https only, without a fragment's worth of tracking. */
export function cleanUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password) return null;
  return u.toString();
}

/** A site's name for a link: its host without "www.". */
export function siteOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/**
 * The pages one response of the API drew on: those its text cites from a search, and those it read in full. A page a
 * search merely listed is left out. Read by field, so a block type added later is skipped rather than failing.
 */
export function sourcesIn(content: Iterable<unknown>): WebSource[] {
  const out: WebSource[] = [];
  const add = (url: unknown, title: unknown) => {
    const clean = cleanUrl(url);
    if (!clean) return;
    const t = typeof title === "string" ? title.replace(/\s+/g, " ").trim().slice(0, 160) : "";
    out.push({ url: clean, title: t || siteOf(clean) });
  };
  for (const block of content) {
    const b = obj(block);
    if (!b) continue;
    if (b.type === "text" && Array.isArray(b.citations)) {
      for (const c of b.citations) {
        const cite = obj(c);
        if (cite?.type === "web_search_result_location") add(cite.url, cite.title);
      }
    } else if (b.type === "web_fetch_tool_result") {
      const r = obj(b.content);
      if (r?.type === "web_fetch_result") add(r.url, obj(r.content)?.title);
    }
  }
  return out;
}

/** Sources in the order they were used, each page once, at most MAX_SOURCES. A page's first real title wins over its host name. */
export function mergeSources(list: readonly WebSource[]): WebSource[] {
  const byUrl = new Map<string, WebSource>();
  for (const s of list) {
    const had = byUrl.get(s.url);
    if (!had) byUrl.set(s.url, { ...s });
    else if (had.title === siteOf(had.url) && s.title !== siteOf(s.url)) had.title = s.title;
  }
  return [...byUrl.values()].slice(0, MAX_SOURCES);
}

/** The sources as lines of plain text, for a reply that is put on the board: "- Title (site): address". */
export function sourceLines(sources: readonly WebSource[]): string {
  return sources.map((s) => {
    const site = siteOf(s.url);
    return `- ${s.title === site ? site : `${s.title} (${site})`}: ${s.url}`;
  }).join("\n");
}

/** What a list of sources may be after it has been through the browser's storage or the reply stream: checked again before it is shown as links. */
export function cleanSources(raw: unknown): WebSource[] {
  if (!Array.isArray(raw)) return [];
  return mergeSources(raw.flatMap((x) => {
    const s = obj(x), url = cleanUrl(s?.url);
    if (!url) return [];
    const title = typeof s?.title === "string" ? s.title.slice(0, 160) : "";
    return [{ url, title: title || siteOf(url) }];
  }));
}

/** True for a block that is a tool call or a tool's result, whoever runs the tool (this server, an MCP server, Anthropic). */
export const isToolBlock = (b: { type: string }) => /tool_use$|tool_result$/.test(b.type);
