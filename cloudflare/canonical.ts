/**
 * Pages opened on the workers.dev address go to the custom domain (APP_URL) instead. The same
 * sign-in form on a shared workers.dev host is what phishing filters flag most, and sign-in only
 * works on APP_URL anyway (the Google callback and cookies live there). Old emailed links keep
 * working through the redirect. API calls and realtime sockets are left alone, so other servers
 * (Keystone) that call this address keep their method and headers.
 */
export function canonicalRedirect(req: Request, appUrl: string | undefined): Response | null {
  if (!appUrl || (req.method !== "GET" && req.method !== "HEAD")) return null;
  const url = new URL(req.url);
  if (!url.hostname.endsWith(".workers.dev")) return null;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/realtime/")) return null;
  let target: URL;
  try {
    target = new URL(url.pathname + url.search, appUrl);
  } catch {
    return null;
  }
  if (target.host === url.host || target.protocol !== "https:") return null;
  return Response.redirect(target.toString(), 301);
}
