import { routeLoadStarted } from "@/lib/routeLoading";

/** Next calls this when an in-app navigation starts (a link, router.push, back/forward). */
export function onRouterTransitionStart(url: string) {
  routeLoadStarted(url);
}
