/**
 * Tells the loading screen (src/components/LoadingScreen.tsx) when the app starts going to another page.
 * Next calls `routeLoadStarted` from src/instrumentation-client.ts at the start of every in-app navigation.
 */

type Listener = () => void;
let listener: Listener | null = null;

/** The one mounted loading screen listens here; returns how to stop listening. */
export function onRouteLoad(fn: Listener): () => void {
  listener = fn;
  return () => { if (listener === fn) listener = null; };
}

/**
 * True when going from `from` to `to` opens a different page. A change of only the query or the #anchor
 * (a filter, a tab inside a page) redraws part of the page it is on, so it gets no loading screen.
 */
export function opensAnotherPage(from: string, to: string): boolean {
  try {
    const a = new URL(from, "http://x");
    const b = new URL(to, a);
    if (b.origin !== a.origin) return false; // leaving the app: the browser shows its own loading
    return trimSlash(a.pathname) !== trimSlash(b.pathname);
  } catch {
    return false;
  }
}

function trimSlash(p: string) {
  return p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p;
}

export function routeLoadStarted(url: string) {
  if (typeof location === "undefined" || !listener) return;
  if (opensAnotherPage(location.href, url)) listener();
}
