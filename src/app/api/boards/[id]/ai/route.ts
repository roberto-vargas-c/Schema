import { NextResponse } from "next/server";
import { z } from "zod";
import { boardAndAccess } from "@/lib/boardAccess";
import { AiError, aiEnabled, askWithConnections, chatWithConnections, clusterItems, convertToBoard, generateDeck, generateDiagram, generateIdeas, generateDeckFromDocument, generateWidget, summarizeDocument, summarizeItems } from "@/lib/ai";
import { db } from "@/lib/db";
import { open } from "@/lib/auth/secretBox";
import { connectorName } from "@/lib/mcp";
import { recordUse } from "@/lib/usage";
import { PER_HOUR, allowAi } from "@/lib/aiLimit";
import { boardTools } from "@/lib/boardChatTools";
import { boardAccessForUser } from "@/lib/permissions";
import { CONVERT, type ChatLine } from "@/lib/board/chatTools";
import { DEFAULT_ROLE, ROLE_IDS } from "@/lib/board/aiRoles";
import { PDF_AI_MAX_PICTURES, PDF_AI_PAGE_CHARS } from "@/lib/board/pdfText";

const item = z.object({ id: z.string().max(64), text: z.string().max(4000) });
/** A PDF from the board, read in the browser: its text page by page, or pictures of its first pages when it has no text. */
const pdf = z.object({
  name: z.string().max(300),
  totalPages: z.number().int().min(1).max(100_000),
  pages: z.array(z.object({ page: z.number().int().min(1).max(100_000), text: z.string().max(PDF_AI_PAGE_CHARS) })).max(400),
  pictures: z.array(z.object({ page: z.number().int().min(1).max(100_000), data: z.string().min(100).max(1_400_000).regex(/^[A-Za-z0-9+/]+=*$/) })).max(PDF_AI_MAX_PICTURES),
});
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("pdf-summary"), pdf }),
  z.object({ action: z.literal("pdf-deck"), pdf, slides: z.number().int().min(3).max(15), brief: z.string().trim().max(1000) }),
  z.object({ action: z.literal("cluster"), items: z.array(item).min(2).max(300) }),
  z.object({ action: z.literal("summarize"), items: z.array(item).min(1).max(300) }),
  z.object({ action: z.literal("ideas"), topic: z.string().trim().min(1).max(2000), items: z.array(item).max(300) }),
  z.object({ action: z.literal("diagram"), description: z.string().trim().min(3).max(8000), kind: z.enum(["flowchart", "mindmap"]) }),
  z.object({
    action: z.literal("deck"), items: z.array(item.extend({ frame: z.string().max(200).optional() })).min(1).max(300),
    slides: z.number().int().min(3).max(15), brief: z.string().trim().max(1000),
  }),
  z.object({ action: z.literal("widget"), prompt: z.string().trim().min(3).max(4000), html: z.string().max(300_000).optional() }),
  z.object({ action: z.literal("ask"), question: z.string().trim().min(3).max(2000), items: z.array(item).max(300) }),
  z.object({
    action: z.literal("chat"),
    turns: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(8000) })).min(1).max(40),
    items: z.array(item.extend({ type: z.string().max(20).optional(), color: z.string().max(20).optional() })).max(300),
    scope: z.enum(["selection", "board"]),
    // The role picked in the chat; a role this server doesn't know (an older or newer tab) chats as the general assistant.
    role: z.enum(ROLE_IDS).catch(DEFAULT_ROLE).default(DEFAULT_ROLE),
  }),
  z.object({ action: z.literal("convert"), text: z.string().trim().min(1).max(8000), to: z.enum(["table", "notes"]) }),
]);

const MAX_CHARS = 100_000;
/** The workspace's MCP servers that are on and passed their last check, ready for the MCP connector. */
async function askServers(workspaceId: string) {
  const rows = await db.mcpServer.findMany({ where: { workspaceId, enabled: true, lastError: null, checkedAt: { not: null } }, orderBy: { createdAt: "asc" } });
  return rows.flatMap((r, i) => {
    let token: string | null = null;
    try { token = r.tokenEnc ? open(r.tokenEnc) : null; } catch { return []; }
    return [{ name: connectorName(r.name, i), label: r.name, url: r.url, token }];
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!aiEnabled()) return NextResponse.json({ error: "AI isn't set up on this server. An admin needs to add ANTHROPIC_API_KEY." }, { status: 503 });
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ error: "Sign in with edit access to use AI on this board." }, { status: 403 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const tooMany = parsed.error.issues.some((i) => i.code === "too_big");
    return NextResponse.json({ error: tooMany ? "That's too much for one request. Select fewer items (up to 300) or shorten the text." : "Invalid request" }, { status: tooMany ? 413 : 400 });
  }
  const b = parsed.data;
  const items = "items" in b ? b.items.filter((i) => i.text.trim()) : [];
  if (items.reduce((n, i) => n + i.text.length, 0) > MAX_CHARS) {
    return NextResponse.json({ error: "The selected items have too much text for one request. Select fewer." }, { status: 413 });
  }
  if (b.action === "pdf-summary" || b.action === "pdf-deck") {
    b.pdf.pages = b.pdf.pages.filter((p) => p.text.trim());
    // Text when there is any; pictures only stand in for a PDF without text.
    if (b.pdf.pages.length) b.pdf.pictures = [];
    if (!b.pdf.pages.length && !b.pdf.pictures.length) return NextResponse.json({ error: "This PDF has nothing to read." }, { status: 400 });
    if (b.pdf.pages.reduce((n, p) => n + p.text.length, 0) > MAX_CHARS) {
      return NextResponse.json({ error: "This PDF has too much text for one request." }, { status: 413 });
    }
  }
  if (b.action === "chat") {
    const t = b.turns;
    const alternating = t.every((x, i) => x.role === (i % 2 === 0 ? "user" : "assistant"));
    if (!alternating || t[t.length - 1].role !== "user") return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    if (t.reduce((n, x) => n + x.text.length, 0) > MAX_CHARS) {
      return NextResponse.json({ error: "This chat is too long to carry on. Start a new chat." }, { status: 413 });
    }
  }
  if (b.action === "deck" && !items.length) return NextResponse.json({ error: "There is no text to make a presentation from. Add notes or text to the board first." }, { status: 400 });
  if ((b.action === "cluster" && items.length < 2) || (b.action === "summarize" && !items.length)) {
    return NextResponse.json({ error: b.action === "cluster" ? "Select at least two notes with text." : "Select items with text to summarize." }, { status: 400 });
  }
  // The board tools act as a member of the workspace; someone editing through a share link alone chats without them.
  const member = (b.action === "chat" || b.action === "convert") && (await boardAccessForUser(r.user.id, r.board)).canEdit;
  if (b.action === "convert" && !member) return NextResponse.json({ error: "Only members of this workspace can do that. Use Add to board instead." }, { status: 403 });
  if (!allowAi(r.user.id)) return NextResponse.json({ error: `You've used AI ${PER_HOUR} times in the last hour. Try again later.` }, { status: 429 });
  await recordUse(`ai.${b.action}`, r.user.id);

  try {
    switch (b.action) {
      case "cluster": return NextResponse.json(await clusterItems(items));
      case "summarize": return NextResponse.json(await summarizeItems(items));
      case "ideas": return NextResponse.json(await generateIdeas(b.topic, items));
      case "diagram": return NextResponse.json(await generateDiagram(b.description, b.kind));
      case "deck": return NextResponse.json(await generateDeck(items, { slides: b.slides, brief: b.brief, boardTitle: r.board.title }));
      case "pdf-summary": return NextResponse.json(await summarizeDocument(b.pdf));
      case "pdf-deck": return NextResponse.json(await generateDeckFromDocument(b.pdf, { slides: b.slides, brief: b.brief }));
      case "widget": return NextResponse.json(await generateWidget(b.prompt, b.html));
      case "ask": return NextResponse.json(await askWithConnections(b.question, items, await askServers(r.board.workspaceId)));
      case "chat": {
        // A chat reply can take a minute or more when Claude works on the board, so it is streamed: a line for each step
        // it starts, then the reply. The steady trickle also keeps proxies from closing a quiet connection.
        const servers = await askServers(r.board.workspaceId);
        const tools = member ? boardTools(r.board.id, r.user) : undefined;
        const { turns, scope, role } = b;
        const enc = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            let open = true;
            const send = (line: ChatLine) => { if (open) try { controller.enqueue(enc.encode(JSON.stringify(line) + "\n")); } catch { open = false; } };
            const ping = setInterval(() => send({ ping: 1 }), 10_000);
            try {
              send({ done: await chatWithConnections(turns, items, scope, servers, tools, role, (step) => send({ step: step.tool })) });
            } catch (e) {
              if (!(e instanceof AiError)) console.error("[ai]", e);
              send({ error: e instanceof AiError ? e.message : "Something went wrong." });
            } finally {
              clearInterval(ping);
              open = false;
              try { controller.close(); } catch {}
            }
          },
        });
        return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" } });
      }
      case "convert": return NextResponse.json(await convertToBoard(b.text, b.to, boardTools(r.board.id, r.user, [CONVERT[b.to].tool])));
    }
  } catch (e) {
    if (e instanceof AiError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[ai]", e);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
