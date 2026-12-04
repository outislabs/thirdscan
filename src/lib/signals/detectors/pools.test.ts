import { describe, expect, it } from "vitest";
import { ago, HOUR, MIN, NOW, pool } from "../test-fixtures";
import type { PoolRow } from "@/lib/coingecko/normalize";
import {
  detectLiquidityPulled,
  fakeLaunchReason,
  detectNewPools,
  detectPressure,
  detectVolumeSpikes,
  poolReadings,
  type PoolReading,
} from "./pools";

describe("detectVolumeSpikes", () => {
  it("compares the last hour with the average of the prior 23 hours", () => {
    // Prior 23h: (240K - 70K) / 23 ≈ 7.39K per hour -> 70K is 9.5x.
    const [s] = detectVolumeSpikes([pool({ volume1hUsd: 70_000 })], NOW);
    expect(s.type).toBe("volume_spike");
    expect(s.severity).toBe("medium");
    expect(s.metric.display).toBe("9.5×");
    expect(s.text).toBe("1h volume 9.5× its hourly average");
    expect(s.subject.label).toBe("FIONA");
    expect(s.link).toBe("/token/TOKEN1");
    expect(s.detail).toContain("$70K in the last hour");
    expect(s.detail).toContain("Raydium");
  });

  it("only counts hours a young pool existed", () => {
    // 5h old: prior 4h average = (60K - 30K) / 4 = 7.5K -> 4x.
    const [s] = detectVolumeSpikes([pool({ volume1hUsd: 30_000, volume24hUsd: 60_000, createdAt: ago(5 * HOUR) })], NOW);
    expect(s.metric.value).toBeCloseTo(4);
    expect(s.severity).toBe("low");
  });

  it("skips small volume, pools without enough history and normal hours", () => {
    expect(detectVolumeSpikes([pool({ volume1hUsd: 20_000, volume24hUsd: 25_000 })], NOW)).toEqual([]);
    expect(detectVolumeSpikes([pool({ volume1hUsd: 50_000, volume24hUsd: 60_000, createdAt: ago(2.5 * HOUR) })], NOW)).toEqual([]);
    expect(detectVolumeSpikes([pool({ volume1hUsd: 30_000, volume24hUsd: 700_000 })], NOW)).toEqual([]);
  });

  it("adds the safety score when known", () => {
    const [s] = detectVolumeSpikes([pool({ volume1hUsd: 70_000 })], NOW, { safetyByToken: new Map([["TOKEN1", 71]]) });
    expect(s.detail).toMatch(/safety 71$/);
  });
});

describe("detectPressure", () => {
  const busy = { volume1hUsd: 50_000 };

  it("flags buy pressure by unique wallets", () => {
    const [s] = detectPressure([pool({ ...busy, txns1h: { buys: 300, sells: 100, buyers: 85, sellers: 15 } })], NOW);
    expect(s.direction).toBe("up");
    expect(s.severity).toBe("medium");
    expect(s.metric.display).toBe("85% buy");
    expect(s.text).toBe("buyers outnumber sellers 5.7 to 1 in the last hour");
    expect(s.subject.id).toBe("POOL1:buy");
  });

  it("flags sell pressure", () => {
    const [s] = detectPressure([pool({ ...busy, txns1h: { buys: 50, sells: 200, buyers: 9, sellers: 91 } })], NOW);
    expect(s.direction).toBe("down");
    expect(s.severity).toBe("high");
    expect(s.subject.id).toBe("POOL1:sell");
  });

  it("words a one-sided hour", () => {
    const [s] = detectPressure([pool({ ...busy, txns1h: { buys: 150, sells: 0, buyers: 60, sellers: 0 } })], NOW);
    expect(s.text).toBe("60 wallets bought and none sold in the last hour");
  });

  it("ignores balanced, thin or quiet pools", () => {
    expect(detectPressure([pool({ ...busy, txns1h: { buys: 300, sells: 300, buyers: 60, sellers: 40 } })], NOW)).toEqual([]);
    expect(detectPressure([pool({ ...busy, txns1h: { buys: 60, sells: 10, buyers: 50, sellers: 5 } })], NOW)).toEqual([]);
    expect(detectPressure([pool({ volume1hUsd: 5_000, txns1h: { buys: 300, sells: 10, buyers: 90, sellers: 5 } })], NOW)).toEqual([]);
  });
});

describe("detectNewPools", () => {
  // A real launch: busy two-way trading from the first hour.
  const fresh = {
    createdAt: ago(14 * MIN),
    liquidityUsd: 310_000,
    fdvUsd: 500_000,
    volume1hUsd: 400_000,
    txns1h: { buys: 4000, sells: 1500, buyers: 2600, sellers: 28 },
  };
  const named = (symbol: string, address: string, over: Partial<PoolRow> = {}) =>
    pool({ ...fresh, address, baseToken: { ...pool().baseToken!, symbol, address: `T-${address}` }, ...over });

  it("reports a fresh pool with real liquidity and trading", () => {
    const [s] = detectNewPools([pool(fresh)], NOW);
    expect(s.type).toBe("new_pool");
    expect(s.severity).toBe("medium");
    expect(s.text).toBe("launched with $310K liquidity");
    expect(s.detail).toBe("Raydium · 14 min ago · 5,500 trades, $400K volume so far");
    expect(s.subject.id).toBe("symbol:FIONA");
  });

  it("drops old and small pools", () => {
    expect(detectNewPools([pool({ ...fresh, createdAt: ago(2 * HOUR) })], NOW)).toEqual([]);
    expect(detectNewPools([pool({ ...fresh, liquidityUsd: 20_000 })], NOW)).toEqual([]);
  });

  // Patterns seen on Solana's first live run.
  it.each([
    ["whole supply parked, buys only (FluxBeam)", { liquidityUsd: 596_000, fdvUsd: 602_000, volume1hUsd: 4_120, txns1h: { buys: 206, sells: 0, buyers: 20, sellers: 0 } }, "no one has sold"],
    ["CLMM position nobody trades", { liquidityUsd: 32_300_000, fdvUsd: 32_200_000, volume1hUsd: 11_000, txns1h: { buys: 30, sells: 5, buyers: 3, sellers: 3 } }, "volume tiny next to stated liquidity"],
    ["$1.96B on a $3M token", { liquidityUsd: 1.96e9, fdvUsd: 3e6 }, "liquidity exceeds what the token is worth"],
    ["absurd sum, no FDV", { liquidityUsd: 1.96e9, fdvUsd: null }, "liquidity exceeds what the token is worth"],
    ["untraded", { txns1h: { buys: 1, sells: 0, buyers: 1, sellers: 0 } }, "barely traded"],
  ])("drops fake launches: %s", (_, over, reason) => {
    const p = pool({ ...fresh, ...(over as Partial<PoolRow>) });
    expect(fakeLaunchReason(p)).toBe(reason);
    expect(detectNewPools([p], NOW)).toEqual([]);
  });

  it("drops impersonations", () => {
    expect(fakeLaunchReason(named("BTC", "P9"))).toBe("uses a major coin's symbol");
    expect(fakeLaunchReason(named("XAUT\u3164", "P8"))).toBe("symbol hides invisible characters");
    expect(fakeLaunchReason(named("黄仁勋", "P7"))).toBeNull();
  });

  it("folds copycat launches into one signal for the busiest pool", () => {
    const out = detectNewPools(
      [
        named("Jesus", "A", { volume1hUsd: 2_000_000 }),
        named("JESUS", "B", { volume1hUsd: 3_000_000, liquidityUsd: 128_000 }),
        named("Jesus", "C"),
        named("QRL", "D"),
      ],
      NOW,
    );
    expect(out).toHaveLength(2);
    const jesus = out.find((s) => s.subject.id === "symbol:JESUS")!;
    expect(jesus.link).toBe("/token/T-B");
    expect(jesus.text).toBe("launched with $128K liquidity");
    expect(jesus.detail).toMatch(/· 2 more new pools named JESUS$/);
  });
});

describe("detectLiquidityPulled", () => {
  const prev = (over: Partial<PoolReading> = {}): Map<string, PoolReading> =>
    new Map([
      ["POOL1", { poolAddress: "POOL1", liquidityUsd: 1_000_000, basePriceUsd: 0.01, quotePriceUsd: 150, readAt: NOW - 40 * MIN, ...over }],
    ]);

  it("flags liquidity removed while the price barely moved", () => {
    const [s] = detectLiquidityPulled([pool({ liquidityUsd: 320_000, priceUsd: 0.0095 })], prev(), NOW);
    expect(s.type).toBe("liquidity_pulled");
    expect(s.category).toBe("risk");
    expect(s.severity).toBe("medium");
    expect(s.text).toBe("liquidity down 68% in 40 min");
    expect(s.metric.display).toBe("−68%");
    expect(s.detail).toBe("$1M → $320K · price −5.0% over the same time · Raydium");
  });

  it("does not flag a drop the price move explains", () => {
    // Price -50% -> liquidity is expected at sqrt(0.5) ≈ 71%; 70% is within that.
    expect(detectLiquidityPulled([pool({ liquidityUsd: 700_000, priceUsd: 0.005 })], prev(), NOW)).toEqual([]);
  });

  it("accounts for the quote token's price too", () => {
    // SOL -36% alone -> expected sqrt(0.64) = 80%; 60% left is 25% below that, under the trigger.
    expect(detectLiquidityPulled([pool({ liquidityUsd: 600_000, quotePriceUsd: 96 })], prev(), NOW)).toEqual([]);
  });

  it("needs a reading of the right age and size", () => {
    const pulled = [pool({ liquidityUsd: 100_000 })];
    expect(detectLiquidityPulled(pulled, prev({ readAt: NOW - 5 * MIN }), NOW)).toEqual([]);
    expect(detectLiquidityPulled(pulled, prev({ readAt: NOW - 7 * HOUR }), NOW)).toEqual([]);
    expect(detectLiquidityPulled(pulled, prev({ liquidityUsd: 40_000 }), NOW)).toEqual([]);
    expect(detectLiquidityPulled(pulled, new Map(), NOW)).toEqual([]);
  });

  it("saves readings for pools with liquidity", () => {
    expect(poolReadings([pool(), pool({ address: "P2", liquidityUsd: null })], NOW)).toEqual([
      { poolAddress: "POOL1", liquidityUsd: 500_000, basePriceUsd: 0.01, quotePriceUsd: 150, readAt: NOW },
    ]);
  });
});
