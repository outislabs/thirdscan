import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-in for Next's data cache: memoize by arguments with a TTL, never store throws.
const store = new Map<string, { value: unknown; expires: number }>();
const cacheCalls: { keyParts: string[]; options: { revalidate?: number } }[] = [];
vi.mock("next/cache", () => ({
  unstable_cache:
    <A extends unknown[], R>(fn: (...a: A) => Promise<R>, keyParts: string[], options: { revalidate?: number }) =>
    async (...args: A): Promise<R> => {
      cacheCalls.push({ keyParts, options });
      const key = JSON.stringify([keyParts, args]);
      const hit = store.get(key);
      if (hit && hit.expires > Date.now()) return hit.value as R;
      const value = await fn(...args);
      store.set(key, { value, expires: Date.now() + (options.revalidate ?? 0) * 1000 });
      return value;
    },
}));

const generate = vi.fn();
vi.mock("./token-summary", () => ({ generateTokenSummary: (...a: unknown[]) => generate(...a) }));

vi.mock("@/lib/token-data", () => ({
  loadToken: vi.fn(async () => ({
    address: "A", name: "Tok", symbol: "TOK", imageUrl: null, priceUsd: 1, fdvUsd: 1, marketCapUsd: null,
    volume24hUsd: 1, totalReserveUsd: 1, coingeckoId: null, launchpad: null,
  })),
  loadTokenInfo: vi.fn(async () => null),
  loadTokenPools: vi.fn(async () => []),
  loadSafetyInput: vi.fn(async () => ({
    mintAuthority: "no", freezeAuthority: "no", isHoneypot: null, topHolders: null,
    mainPoolLiquidityUsd: null, oldestPoolCreatedAt: null, gtScore: null, now: 0,
  })),
  pickMainPool: () => null,
  oldestPoolCreatedAt: () => null,
}));

const { getTokenSummary, SUMMARY_TTL_SECONDS } = await import("./cached-summary");

beforeEach(() => {
  store.clear();
  generate.mockReset();
});

describe("getTokenSummary", () => {
  it("caches for 20 minutes per token", async () => {
    generate.mockResolvedValue("Summary one.");
    const a = await getTokenSummary("solana", "A");
    const b = await getTokenSummary("solana", "A");
    expect(a.text).toBe("Summary one.");
    expect(b).toEqual(a);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(SUMMARY_TTL_SECONDS).toBe(1200);
    expect(cacheCalls.at(-1)?.options.revalidate).toBe(1200);
  });

  it("shares one generation between simultaneous requests", async () => {
    let resolve!: (v: string) => void;
    generate.mockReturnValue(new Promise<string>((r) => (resolve = r)));
    const p1 = getTokenSummary("solana", "A");
    const p2 = getTokenSummary("solana", "A");
    resolve("Shared.");
    expect((await p1).text).toBe("Shared.");
    expect((await p2).text).toBe("Shared.");
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("does not cache failures", async () => {
    generate.mockRejectedValueOnce(new Error("429")).mockResolvedValueOnce("Recovered.");
    await expect(getTokenSummary("solana", "A")).rejects.toThrow("429");
    await expect(getTokenSummary("solana", "A")).resolves.toMatchObject({ text: "Recovered." });
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("builds the input from page data (no extra calls) and keys by token", async () => {
    generate.mockResolvedValue("x");
    await getTokenSummary("solana", "A");
    await getTokenSummary("solana", "B");
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[0][0]).toMatchObject({ token: { name: "Tok", symbol: "TOK" } });
  });
});
