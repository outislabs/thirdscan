import "server-only";

import {
  CoinGeckoError,
  NotFoundError,
  PlanRestrictedError,
  RateLimitError,
} from "./errors";

/**
 * Low-level CoinGecko Pro API client. Server-only: the `server-only` import
 * makes the build fail if this module is ever pulled into a client bundle,
 * so COINGECKO_API_KEY can't reach the browser.
 *
 * Docs: https://docs.coingecko.com/reference/authentication
 */

export const COINGECKO_BASE_URL = "https://pro-api.coingecko.com/api/v3";

/** Cache TTLs (seconds), aligned with CoinGecko's own upstream cache. */
export const TTL = {
  onchain: 30,
  ohlcv: 60,
  search: 60,
  tokenInfo: 300,
  holders: 300,
  coin: 60,
  categories: 300,
  categoriesList: 3600,
  rwa: 3600,
  categoryMarkets: 900,
  sectorVolumes: 1800,
} as const;

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_RATE_LIMIT_RETRIES = 2;
const MAX_SERVER_ERROR_RETRIES = 1;
const MAX_BACKOFF_MS = 5_000;

export type QueryParams = Record<
  string,
  string | number | boolean | undefined | null
>;

export interface CgFetchOptions {
  params?: QueryParams;
  /** Seconds to keep the response in the Next.js data cache. 0 = no cache. */
  revalidate?: number;
  /** Cache tags for on-demand `revalidateTag`. */
  tags?: string[];
}

function getApiKey(): string {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) {
    throw new CoinGeckoError(
      "COINGECKO_API_KEY is not set. Add it to .env.local (see .env.example).",
      500,
    );
  }
  return key;
}

function buildUrl(path: string, params?: QueryParams): string {
  const url = new URL(COINGECKO_BASE_URL + (path.startsWith("/") ? path : `/${path}`));
  if (params) {
    // Sorted so equivalent calls share one cache entry.
    for (const k of Object.keys(params).sort()) {
      const v = params[k];
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function backoffMs(attempt: number): number {
  const base = 500 * 2 ** attempt;
  return Math.min(base + Math.random() * 250, MAX_BACKOFF_MS);
}

/** Parse a Retry-After header (seconds or HTTP date) into ms, if present. */
function retryAfterMs(res: Response): number | undefined {
  const h = res.headers.get("retry-after");
  if (!h) return undefined;
  const secs = Number(h);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const date = Date.parse(h);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

/** Extract CoinGecko's error message/code from either body shape it uses. */
async function readError(
  res: Response,
): Promise<{ message: string; code?: number }> {
  try {
    const body = (await res.json()) as {
      error?: string | { message?: string };
      status?: { error_code?: number; error_message?: string };
      errors?: { title?: string; detail?: string }[];
    };
    const code = body.status?.error_code;
    const message =
      body.status?.error_message ??
      (typeof body.error === "string" ? body.error : body.error?.message) ??
      body.errors?.[0]?.detail ??
      body.errors?.[0]?.title ??
      res.statusText;
    return { message, code };
  } catch {
    return { message: res.statusText || `HTTP ${res.status}` };
  }
}

/**
 * GET a CoinGecko endpoint and return parsed JSON.
 *
 * - Caching: uses the Next.js data cache (`next.revalidate`). Only 200s are
 *   cached, so errors are never stored; when a background revalidation
 *   fails, the last good response keeps being served.
 * - 429: retries up to 2 times, honoring Retry-After or exponential backoff
 *   with jitter, then throws RateLimitError.
 * - 5xx / network errors / timeouts: one retry, then throws.
 */
export async function cgFetch<T>(
  path: string,
  { params, revalidate = 60, tags }: CgFetchOptions = {},
): Promise<T> {
  const url = buildUrl(path, params);
  const headers = {
    accept: "application/json",
    "x-cg-pro-api-key": getApiKey(),
  };
  const cacheInit: RequestInit =
    revalidate > 0
      ? { next: { revalidate, tags: ["coingecko", ...(tags ?? [])] } }
      : { cache: "no-store" };

  let rateLimitRetries = 0;
  let serverRetries = 0;

  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        ...cacheInit,
        headers,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      if (serverRetries < MAX_SERVER_ERROR_RETRIES) {
        serverRetries++;
        await sleep(backoffMs(attempt));
        continue;
      }
      const reason = err instanceof Error ? err.message : String(err);
      throw new CoinGeckoError(`Request to CoinGecko failed: ${reason}`, 503);
    }

    if (res.ok) return (await res.json()) as T;

    if (res.status === 429) {
      const wait = retryAfterMs(res) ?? backoffMs(attempt);
      if (rateLimitRetries < MAX_RATE_LIMIT_RETRIES && wait <= MAX_BACKOFF_MS) {
        rateLimitRetries++;
        await res.body?.cancel();
        await sleep(wait);
        continue;
      }
      throw new RateLimitError(
        "CoinGecko rate limit reached",
        Math.max(1, Math.ceil(wait / 1000)),
      );
    }

    if (res.status >= 500 && serverRetries < MAX_SERVER_ERROR_RETRIES) {
      serverRetries++;
      await res.body?.cancel();
      await sleep(backoffMs(attempt));
      continue;
    }

    const { message, code } = await readError(res);
    if (code === 10005) throw new PlanRestrictedError(message, res.status);
    if (res.status === 404) throw new NotFoundError(message);
    throw new CoinGeckoError(message, res.status, code);
  }
}
