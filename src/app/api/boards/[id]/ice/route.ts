import { NextResponse } from "next/server";
import { boardAndAccess } from "@/lib/boardAccess";

const STUN: RTCIceServer[] = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];

/**
 * ICE servers for the board's calls. With a Cloudflare Realtime TURN key (CLOUDFLARE_TURN_KEY_ID and
 * CLOUDFLARE_TURN_KEY_API_TOKEN), each caller gets short-lived TURN credentials, so calls connect on
 * mobile data and strict office networks too. Without one, calls use STUN only, which covers most home
 * and office Wi-Fi but not every network.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canView) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const keyId = process.env.CLOUDFLARE_TURN_KEY_ID, token = process.env.CLOUDFLARE_TURN_KEY_API_TOKEN;
  if (keyId && token) {
    try {
      const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ ttl: 12 * 60 * 60 }),
      });
      if (res.ok) {
        const { iceServers } = (await res.json()) as { iceServers: RTCIceServer | RTCIceServer[] };
        const list = (Array.isArray(iceServers) ? iceServers : [iceServers]).map((s) => ({
          ...s,
          // Browsers refuse or time out on port 53; leave those out.
          urls: (Array.isArray(s.urls) ? s.urls : [s.urls]).filter((u) => !/:53(\?|$)/.test(u)),
        }));
        return NextResponse.json({ iceServers: list, relay: true }, { headers: { "cache-control": "private, no-store" } });
      }
      console.error("[ice] TURN credentials failed", res.status, await res.text().catch(() => ""));
    } catch (e) {
      console.error("[ice] TURN credentials failed", e);
    }
  }
  return NextResponse.json({ iceServers: STUN, relay: false }, { headers: { "cache-control": "private, no-store" } });
}
