import "server-only";

import { unstable_cache } from "next/cache";
import { fetchQuote, type StockQuote } from "./finnhub";

export {
  StockQuoteError,
  StockQuoteRateLimitError,
  StockQuotesNotConfiguredError,
  type StockQuote,
} from "./finnhub";

/** Quote cache TTLs (seconds): prices only move while the market is open. */
export const QUOTE_TTL = { open: 120, closed: 1800 } as const;

/**
 * One cached entry per ticker and market state. `unstable_cache` only runs
 * the function on a miss, so cache hits never spend rate-limit budget, and a
 * throw is never cached. A missing quote (unknown symbol) is cached as null,
 * so it isn't requested again until the entry expires.
 */
const cachedQuote = {
  open: unstable_cache(async (ticker: string) => fetchQuote(ticker), ["stock-quote-v1", "open"], {
    revalidate: QUOTE_TTL.open,
    tags: ["stock-quotes"],
  }),
  closed: unstable_cache(async (ticker: string) => fetchQuote(ticker), ["stock-quote-v1", "closed"], {
    revalidate: QUOTE_TTL.closed,
    tags: ["stock-quotes"],
  }),
};

const inflight = new Map<string, Promise<StockQuote | null>>();

function getQuote(ticker: string, marketOpen: boolean): Promise<StockQuote | null> {
  const state = marketOpen ? "open" : "closed";
  const key = `${state}:${ticker}`;
  const existing = inflight.get(key);
  if (existing) return existing;
  const p = cachedQuote[state](ticker).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export interface QuoteBatch {
  quotes: Map<string, StockQuote>;
  /** Tickers whose quote failed this time (rate limit, network). */
  failed: string[];
  /** First error seen, for logging and the page's notice. */
  error: unknown;
}

/**
 * Quotes for many tickers. Each ticker succeeds or fails on its own, so a
 * rate limit part-way through still returns everything cached or fetched.
 * A missing API key fails every ticker and is reported as the error.
 */
export async function getStockQuotes(tickers: string[], marketOpen: boolean): Promise<QuoteBatch> {
  const unique = [...new Set(tickers)];
  const results = await Promise.allSettled(unique.map((t) => getQuote(t, marketOpen)));
  const quotes = new Map<string, StockQuote>();
  const failed: string[] = [];
  let error: unknown = null;
  results.forEach((r, i) => {
    if (r.status === "fulfilled") {
      if (r.value) quotes.set(unique[i], r.value);
    } else {
      failed.push(unique[i]);
      error ??= r.reason;
    }
  });
  return { quotes, failed, error };
}
