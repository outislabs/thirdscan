import { describe, expect, it } from "vitest";
import type { PoolRow } from "@/lib/coingecko";
import type { SafetyCheck, SafetyResult } from "@/lib/safety";
import { buildVerdict, largeTradeMinUsd, tradingActivity } from "./token-report";

const T = "TokenAddress111";

function pool(base: string, h1: [number, number, number, number] | null, h24: [number, number, number, number] | null): PoolRow {
  const t = (x: [number, number, number, number] | null) => (x ? { buys: x[0], sells: x[1], buyers: x[2], sellers: x[3] } : null);
  return { baseToken: { address: base }, txns1h: t(h1), txns24h: t(h24) } as unknown as PoolRow;
}

function safety(over: Partial<SafetyResult> = {}, checks: Partial<SafetyCheck>[] = []): SafetyResult {
  return {
    score: 80,
    rating: "lower",
    forcedByHoneypot: false,
    checksUsed: 6,
    checksTotal: 6,
    checks: checks.map((c) => ({ id: "mint", label: "Mint authority", status: "pass", reason: "", weight: 20, points: 20, ...c }) as SafetyCheck),
    ...over,
  };
}

describe("tradingActivity", () => {
  it("sums only pools where the token is the base token", () => {
    const a = tradingActivity(
      [pool(T, [80, 40, 60, 20], [900, 600, 500, 300]), pool(T, [30, 10, 20, 10], null), pool("Other", [999, 999, 999, 999], null)],
      T,
    );
    expect(a.pools).toBe(2);
    expect(a.h1).toMatchObject({ buys: 110, sells: 50, buyers: 80, sellers: 30, strong: "buy" });
    expect(Math.round(a.h1!.buyerSharePct!)).toBe(73);
    expect(a.h24).toMatchObject({ buyers: 500, sellers: 300, strong: null });
  });

  it("gives no share with too few trades, and nothing without data", () => {
    expect(tradingActivity([pool(T, [5, 3, 4, 2], null)], T).h1).toMatchObject({ buyerSharePct: null, strong: null });
    expect(tradingActivity([], T)).toEqual({ h1: null, h24: null, pools: 0 });
  });
});

describe("largeTradeMinUsd", () => {
  it("is 1% of liquidity between $1K and $25K, rounded", () => {
    expect(largeTradeMinUsd(null)).toBe(1_000);
    expect(largeTradeMinUsd(50_000)).toBe(1_000);
    expect(largeTradeMinUsd(312_000)).toBe(3_000);
    expect(largeTradeMinUsd(1_320_000)).toBe(15_000);
    expect(largeTradeMinUsd(80_000_000)).toBe(25_000);
  });
});

describe("buildVerdict", () => {
  it("says the move, failed checks, concentration and lopsided trading", () => {
    const v = buildVerdict({
      safety: safety({}, [{ label: "Top 10 holders", status: "fail", points: 0 }, { label: "Honeypot", status: "fail", weight: 0 }]),
      change24hPct: -18.3,
      volume24hUsd: 10_850_000,
      top10HoldersPct: 64.7,
      activity24h: { buys: 900, sells: 2000, buyers: 200, sellers: 700, buyerSharePct: 22.2, strong: "sell" },
    });
    expect(v.rating).toBe("lower");
    expect(v.parts).toEqual([
      { text: "Down 18.3% in 24h on $10.9M volume", tone: "down" },
      { text: "Failed: top 10 holders", tone: "down" },
      { text: "Top 10 wallets hold 64.7%", tone: "warn" },
      { text: "78% of today's wallets sold", tone: "down" },
    ]);
  });

  it("flags a honeypot instead of listing checks, and handles missing data", () => {
    const v = buildVerdict({ safety: safety({ forcedByHoneypot: true, rating: "high" }), change24hPct: null, volume24hUsd: null, top10HoldersPct: null, activity24h: null });
    expect(v.parts).toEqual([{ text: "Flagged as a possible honeypot", tone: "down" }]);
  });

  it("rounds huge moves to whole numbers", () => {
    const v = buildVerdict({ safety: safety(), change24hPct: 2135.4, volume24hUsd: 6_450_000, top10HoldersPct: 12, activity24h: null });
    expect(v.parts[0].text).toBe("Up 2,135% in 24h on $6.5M volume");
    expect(v.parts[1]).toEqual({ text: "Top 10 wallets hold 12.0%", tone: "muted" });
  });
});
