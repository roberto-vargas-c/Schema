import type { Instrumentation } from "next";

/**
 * Keeps server errors for the super-admin stats page (/admin): the route pattern (e.g. /api/boards/[id]/ai) and the error's
 * first line, never the address with its ids, the request or who made it. Cloudflare's own logs still have the details.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  try {
    const { recordError } = await import("./lib/errorLog");
    await recordError({
      error, route: context.routePath || "(unknown)", routeType: context.routeType, method: request.method,
      digest: (error as { digest?: string } | null)?.digest,
    });
  } catch { /* never let error logging throw */ }
};
