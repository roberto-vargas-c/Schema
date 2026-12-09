import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { requireUser } from "@/lib/session";
import { APP_URL } from "@/lib/mail";
import { PRODUCT_NAME } from "@/lib/brand";
import { clientFor, mcpResource } from "@/lib/mcpServer/oauth";
import { allowMcpClient, denyMcpClient } from "@/app/actions/mcpOauth";
import { getT, initI18n, tr, trj } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Connect an AI assistant") };
}

type Params = Record<string, string | undefined>;

/** "Allow Claude to use your Schema boards?": the consent page of the MCP server's sign-in (src/lib/mcpServer/oauth.ts). */
export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Params> }) {
  await initI18n();
  const q = await searchParams;
  const clientId = q.client_id ?? "", redirectUri = q.redirect_uri ?? "", state = q.state ?? "";
  const client = await clientFor(clientId, redirectUri);
  const problem = (title: string, text: string) => (
    <Shell><h1 className="text-lg font-semibold">{title}</h1><p className="text-sm text-slate-600">{text}</p></Shell>
  );
  if (!client) return problem(tr("This link can't connect an assistant"), tr("The assistant that sent you here isn't registered with this address. Start connecting again from the assistant."));

  // Mistakes in the request go back to the assistant, as OAuth asks.
  const toClient = (error: string, description: string) => {
    const u = new URL(redirectUri);
    u.searchParams.set("error", error); u.searchParams.set("error_description", description);
    if (state) u.searchParams.set("state", state);
    u.searchParams.set("iss", APP_URL());
    redirect(u.toString());
  };
  if (q.response_type !== "code") toClient("unsupported_response_type", "Only response_type=code is supported");
  if (q.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(q.code_challenge ?? "")) toClient("invalid_request", tr("PKCE with S256 is required"));
  if (q.resource && q.resource.replace(/\/$/, "") !== mcpResource()) toClient("invalid_target", tr("The resource must be {v0}", { v0: mcpResource() }));

  const here = `/oauth/authorize?${new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => typeof e[1] === "string"))}`;
  const user = await requireUser(here);
  const host = new URL(redirectUri).host;
  // A client known by its metadata document's address is vouched for by that address's site.
  const site = client.id.startsWith("https://") ? new URL(client.id).host : null;
  return (
    <Shell>
      <h1 className="text-lg font-semibold">{tr("Let {name} use your {PRODUCT_NAME} boards?", { name: client.name, PRODUCT_NAME })}</h1>
      <p className="text-sm text-slate-600">
        {site
          ? trj("{name} from {site}, which will get the answer at {host}, asks to:", { name: <b>{client.name}</b>, site: <b>{site}</b>, host: <b>{host}</b> })
          : trj("An AI assistant calling itself {name}, which will get the answer at {host}, asks to:", { name: <b>{client.name}</b>, host: <b>{host}</b> })}
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
        <li>{tr("See your workspaces and the boards you can see, search them and read what's on them, comments included")}</li>
        <li>{tr("Make new boards in your workspaces")}</li>
        <li>{tr("Add sticky notes, text, diagrams, tables, task cards, links and pictures to boards you can edit")}</li>
        <li>{tr("Move, edit and delete items on boards you can edit (edits and deletions are kept in the board's version history)")}</li>
        <li>{tr("Comment on boards as you")}</li>
      </ul>
      <p className="text-sm text-slate-600">
        {trj("It acts as {name} ({email}). Only allow assistants you started connecting yourself. You can disconnect it any time on {page} in your workspace.", { name: <b>{user.name}</b>, email: user.email, page: <b>{tr("MCP connections")}</b> })}
      </p>
      <div className="flex justify-end gap-2 pt-2">
        <form action={denyMcpClient.bind(null, client.id, redirectUri, state)}><button className="btn-ghost">{tr("Cancel")}</button></form>
        <form action={allowMcpClient.bind(null, client.id, redirectUri, state, q.code_challenge!)}><button className="btn-primary">{tr("Allow")}</button></form>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-8 bg-gradient-to-br from-brand-50 via-white to-amber-50 p-6">
      <Logo />
      <div className="card w-full max-w-md space-y-4 p-7">{children}</div>
    </div>
  );
}
