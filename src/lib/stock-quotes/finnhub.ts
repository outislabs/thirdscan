import "server-only";

/**
 * Minimal Finnhub client for US stock quotes. Server-only: FINNHUB_API_KEY
 * is read here and sent as the X-Finnhub-Token header, never to the browser.
 *
 * The free tier allows about 60 calls a minute and one ticker per quote call,
 * so every network call goes through a sliding-window limiter set below that.
 * The limiter is per server instance; on Vercel several instances may run,
 * which is why quotes are also cached (see ./index.ts).
 *
 * Docs: https://finnhub.io/docs/api/quote
 */

export const FINNHUB_BASE_URL = "https://finnhub.io/api/v1";
const REQUEST_TIMEOUT_MS = 8_000;
/** Stay under the free tier's 60 calls/minute. */
export const CALLS_PER_MINUTE = 50;
/** Longest a quote waits for a limiter slot before giving up. */
const MAX_QUEUE_WAIT_MS = 4_000;

export class StockQuoteError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "StockQuoteError";
  }
}

/** FINNHUB_API_KEY is missing. */
export class StockQuotesNotConfiguredError extends StockQuoteError {
  constructor() {
    super("FINNHUB_API_KEY is not set. Add it to .env.local (see .env.example).", 500);
    this.name = "StockQuotesNotConfiguredError";
  }
}

/** Finnhub's limit (or ours) was hit; retry after `retryAfter` seconds. */
export class StockQuoteRateLimitError extends StockQuoteError {
  constructor(public readonly retryAfter: number) {
    super("Stock quote rate limit reached", 429);
    this.name = "StockQuoteRateLimitError";
  }
}

/** Raw `/quote` response. Some unknown symbols come back as all zeros, others as 403. */
export interface FinnhubQuote {
  /** Current price (last trade; the regular-session close once the market shuts). */
  c: number;
  /** Change and percent change vs previous close. */
  d: number | null;
  dp: number | null;
  h: number;
  l: number;
  o: number;
  /** Previous close. */
  pc: number;
  /** Unix seconds of the last trade. */
  t: number;
}

export interface StockQuote {
  ticker: string;
  price: number;
  previousClose: number | null;
  changePct: number | null;
  /** Epoch ms of the last trade. */
  asOf: number;
}

/** Normalize a Finnhub quote; null when it's the all-zero "no data" reply. */
export function toStockQuote(ticker: string, q: FinnhubQuote): StockQuote | null {
  if (!q || !Number.isFinite(q.c) || q.c <= 0 || !q.t) return null;
  return {
    ticker,
    price: q.c,
    previousClose: Number.isFinite(q.pc) && q.pc > 0 ? q.pc : null,
    changePct: typeof q.dp === "number" && Number.isFinite(q.dp) ? q.dp : null,
    asOf: q.t * 1000,
  };
}

/** Sliding-window limiter: at most `max` acquisitions per `windowMs`. */
export function createRateLimiter(
  max: number,
  windowMs: number,
  clock: { now: () => number; sleep: (ms: number) => Promise<void> } = {
    now: () => Date.now(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  },
) {
  const stamps: number[] = [];
  let cooldownUntil = 0;
  return {
    /** Wait for a slot; throws StockQuoteRateLimitError if that would take longer than maxWaitMs. */
    async acquire(maxWaitMs = MAX_QUEUE_WAIT_MS): Promise<void> {
      for (;;) {
        const now = clock.now();
        while (stamps.length && stamps[0] <= now - windowMs) stamps.shift();
        const waitForWindow = stamps.length < max ? 0 : stamps[0] + windowMs - now;
        const wait = Math.max(waitForWindow, cooldownUntil - now, 0);
        if (wait === 0) {
          stamps.push(now);
          return;
        }
        if (wait > maxWaitMs) throw new StockQuoteRateLimitError(Math.ceil(wait / 1000));
        await clock.sleep(wait);
      }
    },
    /** Pause all calls, e.g. after Finnhub answers 429. */
    coolDown(ms: number) {
      cooldownUntil = Math.max(cooldownUntil, clock.now() + ms);
    },
  };
}

const sharedLimiter = createRateLimiter(CALLS_PER_MINUTE, 60_000);

function getApiKey(): string {
  const key = process.env.FINNHUB_API_KEY;
  if (!key) throw new StockQuotesNotConfiguredError();
  return key;
}

/**
 * Fetch one quote, uncached (callers cache). On 429 the whole client backs
 * off for Retry-After (default 30s) and the call throws; a 5xx or network
 * error throws StockQuoteError. Never retries on its own, so a burst can't
 * dig deeper into the limit. `limiter` defaults to the one shared by the
 * whole server; tests pass their own.
 */
export async function fetchQuote(
  ticker: string,
  { limiter = sharedLimiter }: { limiter?: ReturnType<typeof createRateLimiter> } = {},
): Promise<StockQuote | null> {
  const token = getApiKey();
  await limiter.acquire();
  const url = `${FINNHUB_BASE_URL}/quote?symbol=${encodeURIComponent(ticker)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      cache: "no-store",
      headers: { accept: "application/json", "X-Finnhub-Token": token },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    throw new StockQuoteError(`Finnhub request failed: ${err instanceof Error ? err.name : "error"}`, 503);
  }
  if (res.status === 429) {
    const secs = Number(res.headers.get("retry-after"));
    const retryAfter = Number.isFinite(secs) && secs > 0 ? secs : 30;
    limiter.coolDown(retryAfter * 1000);
    await res.body?.cancel();
    throw new StockQuoteRateLimitError(retryAfter);
  }
  if (res.status === 403) {
    // Finnhub answers 403 for symbols the plan doesn't cover (e.g. non-US
    // listings): treat as "no quote" so it's cached, not retried every load.
    // A bad key is a 401, which still throws below.
    await res.body?.cancel();
    return null;
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw new StockQuoteError(`Finnhub responded ${res.status}`, res.status);
  }
  return toStockQuote(ticker, (await res.json()) as FinnhubQuote);
}
