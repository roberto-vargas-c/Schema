"use client";
import { useEffect, useOptimistic, useState } from "react";
import { onRouteLoad } from "@/lib/routeLoading";

/**
 * The loading screen: the logo's three tiles gathering and spreading, over the page background.
 *
 * It is one element that is always in the page (LoadingScreen, in the root layout) and is shown by CSS alone
 * (globals.css, "Loading screen") for as long as a <PageLoading /> marker is somewhere in the page. So it works
 * before any script has run, and fades out into the page when the last marker goes.
 */
export function LoadingScreen() {
  return (
    <div className="app-loader" aria-hidden>
      {/* Same shapes and colors as LogoMark (src/components/Logo.tsx). */}
      <svg className="app-loader-logo" viewBox="0 0 32 32" width="72" height="72">
        <rect className="app-loader-tile" x="2" y="8" width="16" height="16" rx="4" fill="#14a38b" />
        <rect className="app-loader-tile" x="9" y="4" width="16" height="16" rx="4" fill="#0d6b5e" />
        <rect className="app-loader-tile" x="14" y="12" width="16" height="16" rx="4" fill="#f59e0b" />
      </svg>
    </div>
  );
}

/**
 * While this is in the page, the loading screen shows: at once when `first` (a page opened afresh that
 * still has to fetch what it shows), otherwise after a short wait, so a quick load never flashes it.
 */
export function PageLoading({ first = false }: { first?: boolean }) {
  return <i hidden data-page-loading={first ? "first" : "nav"} />;
}

/** False until the page the browser loaded has come to life; true for every page opened inside the app after. */
let started = false;

/**
 * Shows the loading screen while the app goes to another page. Next starts every navigation inside a React
 * transition and tells us from within it (onRouterTransitionStart), so the optimistic flag set there
 * lasts exactly as long as the navigation: it drops back by itself when the new page is on screen, or when
 * the navigation is abandoned.
 */
export function RouteLoader() {
  const [loading, setLoading] = useOptimistic(false);
  useEffect(() => { started = true; }, []);
  useEffect(() => onRouteLoad(() => setLoading(true)), [setLoading]);
  return loading ? <PageLoading /> : null;
}

/** How long a page may keep the loading screen up for its own first data before showing itself anyway. */
const HOLD_MS = 6000;

/**
 * Keeps the loading screen up after the page itself has arrived, until `ready`: a board until its contents
 * have come in. Gives up after a while, so a board that cannot connect still shows what it can.
 */
export function HoldLoading({ ready }: { ready: boolean }) {
  // Opened afresh, the board is covered from the first paint; reached from inside the app, the screen is
  // either up already or keeps its short wait.
  const [first] = useState(() => !started);
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    if (ready) return;
    const t = setTimeout(() => setGaveUp(true), HOLD_MS);
    return () => clearTimeout(t);
  }, [ready]);
  return ready || gaveUp ? null : <PageLoading first={first} />;
}
