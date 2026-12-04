import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-in for Next's data cache: memoize by key parts + args, never store throws.
const store = new Map<string, unknown>();
const ttls: Record<string, number | undefined> = {};
vi.mock("next/cache", () => ({
  unstable_cache:
    <A extends unknown[], R>(fn: (...a: A) => Promise<R>, keyParts: string[], options: { revalidate?: number }) =>
    async (...args: A): Promise<R> => {
      ttls[keyParts.join(":")] = options.revalidate;
      const key = JSON.stringify([keyParts, args]);
      if (store.has(key)) return store.get(key) as R;
      const value = await fn(...args);
      store.set(key, value);
      return value;
    },
}));

const fetchQuote = vi.fn();
vi.mock("./finnhub", async (orig) => ({
  ...(await orig<typeof import("./finnhub")>()),
  fetchQuote: (t: string) => fetchQuote(t),
}));

const { getStockQuotes, QUOTE_TTL } = await import("./index");
const { StockQuoteRateLimitError } = await import("./finnhub");

const q = (ticker: string, price: number) => ({ ticker, price, previousClose: price, changePct: 0, asOf: 1 });

beforeEach(() => {
  store.clear();
  fetchQuote.mockReset();
});

describe("getStockQuotes", () => {
  it("fetches each unique ticker once and caches it", async () => {
    fetchQuote.mockImplementation(async (t: string) => q(t, 100));
    const a = await getStockQuotes(["AAPL", "AAPL", "MSFT"], true);
    const b = await getStockQuotes(["AAPL", "MSFT"], true);
    expect([...a.quotes.keys()]).toEqual(["AAPL", "MSFT"]);
    expect(b.quotes.get("MSFT")?.price).toBe(100);
    expect(fetchQuote).toHaveBeenCalledTimes(2);
  });

  it("uses a longer TTL while the market is closed", async () => {
    fetchQuote.mockImplementation(async (t: string) => q(t, 1));
    await getStockQuotes(["AAPL"], false);
    expect(ttls["stock-quote-v1:closed"]).toBe(QUOTE_TTL.closed);
    expect(ttls["stock-quote-v1:open"]).toBe(QUOTE_TTL.open);
  });

  it("returns what it can when some tickers fail, without caching failures", async () => {
    fetchQuote.mockImplementation(async (t: string) => {
      if (t === "MSFT") throw new StockQuoteRateLimitError(30);
      return t === "NOPE" ? null : q(t, 5);
    });
    const r = await getStockQuotes(["AAPL", "MSFT", "NOPE"], true);
    expect([...r.quotes.keys()]).toEqual(["AAPL"]);
    expect(r.failed).toEqual(["MSFT"]);
    expect(r.error).toBeInstanceOf(StockQuoteRateLimitError);

    fetchQuote.mockImplementation(async (t: string) => q(t, 6));
    const again = await getStockQuotes(["MSFT", "NOPE"], true);
    expect(again.quotes.get("MSFT")?.price).toBe(6); // retried
    expect(again.quotes.has("NOPE")).toBe(false); // null was cached
  });
});
