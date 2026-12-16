import { NextResponse } from "next/server";
import { currentUser } from "@/lib/session";
import { listBoardsToOpen } from "@/lib/boardsToOpen";

/**
 * The workspace's boards the person asking can open, for the board tabs' "Open a board" list and "Link another board":
 * the most recently changed first, or those whose title contains `q`. A plain request and not a server action, so a board
 * left open while a new version of the app goes out can still ask.
 */
export async function GET(req: Request, { params }: { params: Promise<{ wid: string }> }) {
  const { wid } = await params;
  const headers = { "cache-control": "private, no-store" };
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in" }, { status: 401, headers });
  const boards = await listBoardsToOpen(user.id, wid, new URL(req.url).searchParams.get("q") ?? "");
  if (!boards) return NextResponse.json({ error: "Not allowed" }, { status: 403, headers });
  return NextResponse.json({ boards }, { headers });
}
