/**
 * "Connect Keystone" from a board: Keystone's sign-in in a small window that closes itself, so the board stays open.
 * Calls done (with what went wrong, if anything) once the window answers or is closed. Where the browser blocks the
 * window, the whole page goes through the sign-in and comes back.
 */
export function openKeystoneConnect(done: (error?: string) => void) {
  const w = window.open("/api/keystone/connect?popup=1", "schema-keystone-connect", "width=640,height=780");
  if (!w) { window.location.href = `/api/keystone/connect?next=${encodeURIComponent(window.location.pathname + window.location.search)}`; return false; }
  let finished = false;
  const finish = (err?: string) => {
    if (finished) return;
    finished = true;
    window.removeEventListener("message", onMessage);
    clearInterval(timer);
    done(err);
  };
  const onMessage = (e: MessageEvent) => {
    if (e.origin !== window.location.origin || e.data?.type !== "schema-keystone-connect") return;
    finish(e.data.ok ? undefined : e.data.error);
  };
  window.addEventListener("message", onMessage);
  const timer = setInterval(() => { if (w.closed) finish(); }, 700);
  return true;
}
