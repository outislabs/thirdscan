import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CALLS_PER_MINUTE,
  createRateLimiter,
  fetchQuote as fetchQuoteWith,
  StockQuoteRateLimitError,
  toStockQuote,
} from "./finnhub";

const quote = { c: 351.2, d: -1.1, dp: -0.31, h: 355, l: 350, o: 352, pc: 352.3, t: 1796241600 };

describe("toStockQuote", () => {
  it("normalizes a quote", () => {
    expect(toStockQuote("AAPL", quote)).toEqual({
      ticker: "AAPL", price: 351.2, previousClose: 352.3, changePct: -0.31, asOf: 1796241600000,
    });
  });
  it("returns null for Finnhub's all-zero 'unknown symbol' reply", () => {
    expect(toStockQuote("NOPE", { c: 0, d: null, dp: null, h: 0, l: 0, o: 0, pc: 0, t: 0 })).toBeNull();
  });
});

describe("createRateLimiter", () => {
  let t = 0;
  const clock = { now: () => t, sleep: async (ms: number) => void (t += ms) };
  beforeEach(() => void (t = 0));

  it("allows `max` calls per window, then waits for the oldest to expire", async () => {
    const lim = createRateLimiter(2, 60_000, clock);
    await lim.acquire(); // t=0
    t = 10_000;
    await lim.acquire();
    t = 20_000;
    await lim.acquire(60_000); // waits until t=60_000
    expect(t).toBe(60_000);
  });

  it("throws instead of waiting longer than maxWait", async () => {
    const lim = createRateLimiter(1, 60_000, clock);
    await lim.acquire();
    await expect(lim.acquire(1_000)).rejects.toBeInstanceOf(StockQuoteRateLimitError);
  });

  it("honours a cool-down after a 429", async () => {
    const lim = createRateLimiter(10, 60_000, clock);
    lim.coolDown(30_000);
    await expect(lim.acquire(5_000)).rejects.toMatchObject({ retryAfter: 30 });
    await lim.acquire(30_000);
    expect(t).toBe(30_000);
  });
});

describe("fetchQuote", () => {
  const fetchMock = vi.fn();
  // A fresh limiter per test, so one test's 429 cool-down can't leak into the next.
  let limiter: ReturnType<typeof createRateLimiter>;
  const fetchQuote = (ticker: string) => fetchQuoteWith(ticker, { limiter });
  beforeEach(() => {
    limiter = createRateLimiter(CALLS_PER_MINUTE, 60_000);
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    vi.stubEnv("FINNHUB_API_KEY", "test-key");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends the key as a header, not in the URL", async () => {
    fetchMock.mockResolvedValue(Response.json(quote));
    const q = await fetchQuote("BRK.B");
    expect(q?.price).toBe(351.2);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://finnhub.io/api/v1/quote?symbol=BRK.B");
    expect(url).not.toContain("test-key");
    expect(init.headers["X-Finnhub-Token"]).toBe("test-key");
    expect(init.cache).toBe("no-store");
  });

  it("throws a not-configured error without a key, before any request", async () => {
    vi.stubEnv("FINNHUB_API_KEY", "");
    await expect(fetchQuote("AAPL")).rejects.toMatchObject({ name: "StockQuotesNotConfiguredError" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("on 429 throws and pauses further calls", async () => {
    fetchMock.mockResolvedValue(new Response("limit", { status: 429, headers: { "retry-after": "20" } }));
    await expect(fetchQuote("AAPL")).rejects.toMatchObject({ name: "StockQuoteRateLimitError", retryAfter: 20 });
    // The next call is refused by the cool-down without touching the network.
    await expect(fetchQuote("MSFT")).rejects.toMatchObject({ name: "StockQuoteRateLimitError" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("treats 403 (symbol not covered) as no quote rather than an error", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "You don't have access to this resource." }, { status: 403 }));
    await expect(fetchQuote("0700.HK")).resolves.toBeNull();
  });

  it("maps other errors to StockQuoteError", async () => {
    fetchMock.mockResolvedValueOnce(new Response("bad", { status: 401 }));
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(fetchQuote("AAPL")).rejects.toMatchObject({ name: "StockQuoteError", status: 401 });
    await expect(fetchQuote("AAPL")).rejects.toMatchObject({ name: "StockQuoteError", status: 503 });
  });
});
