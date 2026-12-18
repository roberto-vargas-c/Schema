import { NextResponse } from "next/server";
import { currentUser } from "@/lib/session";
import { KeystoneError, keystoneFetch } from "@/lib/keystoneAuth";

type Table = { id: string; title: string; columns: string[]; rows: string[][] };
const text = (v: unknown, max: number) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "").slice(0, max);

/**
 * The tables of a Keystone project that can go on a board (its room program, its areas by group), as Keystone gives them:
 * { name, tables: [{ id, title, columns, rows }] }. Trimmed to what a board table holds.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ pid: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  const { pid } = await params;
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(pid)) return NextResponse.json({ error: "Unknown project" }, { status: 404 });
  try {
    const { json } = await keystoneFetch(user.id, `/api/projects/${pid}/schema/tables`);
    const j = (json ?? {}) as { name?: unknown; tables?: unknown };
    const tables: Table[] = (Array.isArray(j.tables) ? j.tables : []).slice(0, 12).flatMap((t: Partial<Table> | null) => {
      const columns = (Array.isArray(t?.columns) ? t.columns : []).slice(0, 12).map((c) => text(c, 80));
      if (!t || !columns.length) return [];
      const rows = (Array.isArray(t.rows) ? t.rows : []).slice(0, 400)
        .map((r) => columns.map((_, i) => text(Array.isArray(r) ? r[i] : "", 200)));
      return [{ id: text(t.id, 40), title: text(t.title, 120), columns, rows }];
    });
    return NextResponse.json({ name: text(j.name, 160), tables }, { headers: { "cache-control": "no-store" } });
  } catch (x) {
    if (x instanceof KeystoneError) {
      // an older Keystone has no tables yet
      const old = x.status === 403 || x.status === 404;
      return NextResponse.json({ error: old ? "This Keystone can't share tables yet" : x.message, needsConnect: x.needsConnect || undefined }, { status: x.status });
    }
    return NextResponse.json({ error: "Couldn't reach Keystone. Try again" }, { status: 502 });
  }
}
