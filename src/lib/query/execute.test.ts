import { describe, expect, it, vi } from "vitest";
import { NOW, pool } from "@/lib/signals/test-fixtures";
import type { SectorId, SectorMember } from "@/lib/sectors/sectors";
import type { RadarData } from "@/lib/stocks/radar";
import type { TokenMarket } from "@/lib/token-markets";

vi.mock("next/cache", () => ({ unstable_cache: <T>(fn: T) => fn }));

const { executeQuery, SAFETY_TOP, SAFETY_TOP_LOW_BUDGET } = await import("./execute");
type Deps = Parameters<typeof executeQuery>[1] & object;
const { validateFilters } = await import("./schema");

const q = (raw: unknown) => validateFilters(raw).filters;
const token = (address: string) => ({ id: `solana_${address}`, address, name: address, symbol: address, imageUrl: null, coingeckoId: null });
const member = (address: string, marketCapUsd: number, change24hPct = 1): SectorMember => ({ address, coinId: null, marketCapUsd, change24hPct, change7dPct: null });
const market = (over: Partial<TokenMarket> = {}): TokenMarket => ({
  symbol: "T", name: "T", priceUsd: 1, volume24hUsd: 1e5, liquidityUsd: 2e5, fdvUsd: 1e7, marketCapUsd: null, imageUrl: null, ...over,
});

const MEMBERS = { memes: [member("M1", 9e8), member("M2", 1e8)], ai: [member("A1", 5e8)], stocks: [member("NVDAX", 0)], rwa: [], depin: [], defi: [] } as Record<SectorId, SectorMember[]>;

function deps(over: Partial<Deps> = {}): Deps & { calls: Record<string, number> } {
  const calls = { megafilter: 0, safety: 0, tokenMarkets: 0 };
  const d: Deps = {
    megafilter: vi.fn(async (params: Record<string, unknown>) => {
      calls.megafilter++;
      return params.page ? [] : Array.from({ length: 20 }, (_, i) => pool({ baseToken: token(`T${i}`), volume24hUsd: 1e6 - i * 1e4 }));
    }),
    sectorMembers: async () => MEMBERS,
    tokenMarkets: vi.fn(async (addresses: string[]) => {
      calls.tokenMarkets++;
      return new Map(addresses.map((a, i) => [a, market({ symbol: a, volume24hUsd: 1e5 * (i + 1) })]));
    }),
    stockRadar: async () =>
      ({
        reference: "last_close",
        rows: [
          { address: "NVDAX", symbol: "NVDAx", name: "NVIDIA xStock", imageUrl: null, ticker: "NVDA", premiumPct: 3.2, flag: "wide", volume24hUsd: 5e5, liquidityUsd: 1e6, tokenPriceUsd: 160 },
          { address: "AAPLX", symbol: "AAPLx", name: "Apple xStock", imageUrl: null, ticker: "AAPL", premiumPct: -0.4, flag: "tight", volume24hUsd: 9e5, liquidityUsd: 2e6, tokenPriceUsd: 230 },
        ],
      }) as unknown as RadarData,
    safety: vi.fn(async (address: string) => {
      calls.safety++;
      return { score: Number(address.replace(/\D/g, "")) * 5, rating: "caution" as const };
    }),
    budgetShare: async () => 0.4,
    now: () => NOW,
    ...over,
  };
  return Object.assign(d, { calls });
}

describe("executeQuery: pools", () => {
  it("runs one megafilter page and scores safety for the shown results only", async () => {
    const d = deps();
    const r = await executeQuery(q({ limit: 5 }), d);
    expect(r.route).toBe("pools");
    expect(d.calls.megafilter).toBe(1);
    expect(r.rows.map((x) => x.address)).toEqual(["T0", "T1", "T2", "T3", "T4"]);
    expect(d.calls.safety).toBe(5);
    expect(r.rows[0].safety).toEqual({ score: 0, rating: "caution" });
    expect(r.matched).toBe(20);
    expect(r.notes).toContain("Only pools with at least $10K liquidity and real two-way trading.");
  });

  it("tops up pages while majors leave too few rows, up to the cap", async () => {
    const calls: number[] = [];
    const d = deps({
      megafilter: async (params: Record<string, unknown>) => {
        const page = Number(params.page ?? 1);
        calls.push(page);
        // 20 pools a page, only 2 of them real tokens; the rest SOL pairs.
        return Array.from({ length: 20 }, (_, i) => pool({ baseToken: i < 2 ? token(`P${page}x${i}`) : { ...token(`S${page}x${i}`), symbol: "SOL" } }));
      },
    });
    const r = await executeQuery(q({ limit: 10 }), d);
    expect(calls).toEqual([1, 2, 3, 4, 5]);
    expect(r.rows).toHaveLength(10);
    const capped = await executeQuery(q({ limit: 25 }), deps({ megafilter: d.megafilter }));
    expect(Math.max(...calls)).toBe(6);
    expect(capped.rows).toHaveLength(12);
  });

  it("labels sectors and leaves out tokenized stocks for crypto-only questions", async () => {
    const d = deps({ megafilter: async () => [pool({ baseToken: token("M1") }), pool({ baseToken: token("NVDAX") })] });
    const r = await executeQuery(q({ universe: "crypto" }), d);
    expect(r.rows.map((x) => [x.address, x.sector])).toEqual([["M1", "memes"]]);
  });

  it("doesn't wait for a slow sector membership load", async () => {
    vi.useFakeTimers();
    const d = deps({ sectorMembers: () => new Promise(() => {}) });
    const pending = executeQuery(q({ universe: "crypto" }), d);
    await vi.advanceTimersByTimeAsync(2_500);
    const r = await pending;
    vi.useRealTimers();
    expect(r.rows.length).toBeGreaterThan(0);
    expect(r.notes).toContain("Sector data is loading, so stock tokens may appear and sectors aren't labelled.");
  });

  it("ranks buy pressure over the busiest 120 pools, badging 70%+ as strong", async () => {
    const shares = [55, 92, 40, 71];
    const d = deps({
      megafilter: vi.fn(async (params: Record<string, unknown>) => {
        d.calls.megafilter++;
        if (params.page) return [];
        return shares.map((b, i) => pool({ baseToken: token(`P${i}`), txns1h: { buys: 200, sells: 200, buyers: b, sellers: 100 - b } }));
      }),
    });
    const r = await executeQuery(q({ pressure: { side: "buy" } }), d);
    expect(d.calls.megafilter).toBe(6);
    expect(r.rows.map((x) => [x.address, Math.round(x.buyerSharePct!), x.strongPressure])).toEqual([
      ["P1", 92, "buy"],
      ["P3", 71, "buy"],
      ["P0", 55, null],
      ["P2", 40, null],
    ]);
    expect(r.notes).toContain(
      'Ranked by buyers\' share of unique wallets over the last hour, among the 120 busiest pools with at least 100 trades. "Strong" means 70% or more.',
    );
  });

  it("hides copycats sharing a symbol", async () => {
    const d = deps({ megafilter: async () => [pool({ baseToken: token("A") }), pool({ baseToken: { ...token("B"), symbol: "A" } })] });
    const r = await executeQuery(q({}), d);
    expect(r.rows.map((x) => x.address)).toEqual(["A"]);
    expect(r.notes).toContain("Hid 1 copycat token sharing a symbol with a result shown.");
  });

  it("still answers when sector membership can't load", async () => {
    const d = deps({ sectorMembers: async () => Promise.reject(new Error("429")) });
    const r = await executeQuery(q({}), d);
    expect(r.rows[0].sector).toBeNull();
  });

  it("with a safety minimum, scores 15 candidates and keeps those above it", async () => {
    const d = deps();
    const r = await executeQuery(q({ minSafety: 50 }), d);
    expect(d.calls.megafilter).toBe(3);
    expect(d.calls.safety).toBe(SAFETY_TOP + 5);
    expect(r.rows.map((x) => x.safety?.score)).toEqual([50, 55, 60, 65, 70]);
    expect(r.notes.some((n) => n.startsWith("Safety is scored for the first 15"))).toBe(true);
  });

  it("scores fewer tokens when the CoinGecko budget is running hot", async () => {
    const d = deps({ budgetShare: async () => 0.85 });
    await executeQuery(q({ sort: { key: "safety" } }), d);
    expect(d.calls.safety).toBe(SAFETY_TOP_LOW_BUDGET + 5);
  });

  it("shows a token whose safety lookup failed, unscored", async () => {
    const d = deps({ safety: async () => Promise.reject(new Error("timeout")) });
    const r = await executeQuery(q({ limit: 2 }), d);
    expect(r.rows.map((x) => x.safety)).toEqual([null, null]);
  });

  it("propagates a megafilter failure", async () => {
    await expect(executeQuery(q({}), deps({ megafilter: async () => Promise.reject(new Error("rate limited")) }))).rejects.toThrow("rate limited");
  });
});

describe("executeQuery: sectors", () => {
  it("looks up the sector's members and ranks by the sort", async () => {
    const d = deps();
    const r = await executeQuery(q({ sectors: ["memes", "ai"] }), d);
    expect(r.route).toBe("sector");
    expect(d.calls.megafilter).toBe(0);
    expect(d.calls.tokenMarkets).toBe(1);
    // Looked up by market cap (M1, A1, M2); then sorted by volume.
    expect(r.rows.map((x) => [x.address, x.sector])).toEqual([["M2", "memes"], ["A1", "ai"], ["M1", "memes"]]);
  });
});

describe("executeQuery: sector liquidity floor", () => {
  it("leaves out tokens under $10K liquidity unless the question sets liquidity", async () => {
    const thin = deps({ tokenMarkets: async (a: string[]) => new Map(a.map((x) => [x, market({ symbol: x, liquidityUsd: x === "M2" ? 6_000 : 2e5 })])) });
    const r = await executeQuery(q({ sectors: ["memes"] }), thin);
    expect(r.rows.map((x) => x.address)).toEqual(["M1"]);
    expect(r.notes).toContain("Only tokens with at least $10K liquidity.");
    expect((await executeQuery(q({ sectors: ["memes"], liquidityUsd: { min: 1_000 } }), thin)).rows).toHaveLength(2);
  });

  it("leaves out tokens with more liquidity than FDV", async () => {
    const wash = deps({ tokenMarkets: async (a: string[]) => new Map(a.map((x) => [x, market({ symbol: x, liquidityUsd: 35_000, fdvUsd: x === "M2" ? 22_000 : 1e6 })])) });
    expect((await executeQuery(q({ sectors: ["memes"] }), wash)).rows.map((x) => x.address)).toEqual(["M1"]);
  });
});

describe("executeQuery: stocks", () => {
  it("uses the radar, filters on the move vs close and never scores safety", async () => {
    const d = deps();
    const r = await executeQuery(q({ universe: "stocks", vsClosePct: { min: 1 } }), d);
    expect(r.route).toBe("stocks");
    expect(r.rows.map((x) => [x.symbol, x.vsClosePct, x.ticker])).toEqual([["NVDAx", 3.2, "NVDA"]]);
    expect(d.calls.safety).toBe(0);
    expect(r.notes).toEqual(["The US market is closed: stock tokens are compared with the last close."]);
  });
});
