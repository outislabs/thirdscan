import "server-only";

import { unstable_rethrow } from "next/navigation";
import { CoinGeckoError, RateLimitError } from "@/lib/coingecko";
import { UnsupportedNetworkError } from "@/lib/networks";

/** Shared helpers for /api route handlers. */

export function json(data: unknown, sMaxAge: number): Response {
  return Response.json(data, {
    headers: {
      "Cache-Control": `public, s-maxage=${sMaxAge}, stale-while-revalidate=${sMaxAge * 4}`,
    },
  });
}

/** Map thrown errors to JSON error responses. Never leaks the API key. */
export function errorResponse(err: unknown): Response {
  // Let Next.js internal control-flow errors (e.g. prerender bailout) propagate.
  unstable_rethrow(err);
  if (err instanceof UnsupportedNetworkError) {
    return Response.json({ error: err.message }, { status: 404 });
  }
  if (err instanceof RateLimitError) {
    return Response.json(
      { error: "Upstream rate limit reached, try again shortly", retryAfter: err.retryAfter },
      { status: 429, headers: { "Retry-After": String(err.retryAfter) } },
    );
  }
  if (err instanceof RangeError) {
    return Response.json({ error: err.message }, { status: 400 });
  }
  if (err instanceof CoinGeckoError) {
    // Pass through client errors (bad address, not found); hide upstream 5xx and auth details.
    const passthrough = err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 403;
    const status = passthrough ? err.status : 502;
    const message = passthrough ? err.message : "Upstream data provider error";
    console.error("[coingecko]", err.status, err.code ?? "", err.message);
    return Response.json({ error: message }, { status });
  }
  console.error("[api] unexpected error", err);
  return Response.json({ error: "Internal error" }, { status: 500 });
}

export function intParam(value: string | null, { min = 1, max = 10 } = {}): number | undefined {
  if (value === null) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new RangeError(`Expected an integer between ${min} and ${max}, got "${value}"`);
  }
  return n;
}
