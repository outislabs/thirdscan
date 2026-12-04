import { describe, expect, it } from "vitest";
import type { MarketStatus } from "@/lib/market-hours";
import { computeSafety, type SafetyInput } from "@/lib/safety";
import type { SectorSnapshot } from "@/lib/sectors/sectors";
import type { RadarRow } from "@/lib/stocks/radar";
import { HOUR, MIN, NOW, pool, trade } from "../test-fixtures";
import { detectHolderSurges, type HolderReading } from "./holders";
import { detectRisks, shortReason } from "./risk";
import { detectSectorShifts } from "./sectors";
import { detectOffHoursMoves, digestDigits } from "./stocks";
import { detectWhaleTrades } from "./trades";

const token = { address: "TOKEN1", symbol: "BONK", name: "Bonk", imageUrl: null };

describe("detectWhaleTrades", () => {
  const p = pool({ dex: { id: "meteora", name: "Meteora" }, liquidityUsd: 4_000_000 });

  it("reports a large trade after the last run, stamped with its own time", () => {
    const t = trade({ volumeUsd: 412_000, timestamp: NOW - 4 * MIN });
    const [s] = detectWhaleTrades(p, [t], NOW - 10 * MIN, NOW);
    expect(s.type).toBe("whale_trade");
    expect(s.direction).toBe("up");
    expect(s.severity).toBe("medium");
    expect(s.text).toBe("single buy of $412K on Meteora");
    expect(s.detail).toBe("Wallet 7xKp…Qm2A · 10.3% of pool liquidity");
    expect(s.subject.id).toBe("TX1");
    expect(s.detectedAt).toBe(new Date(NOW - 4 * MIN).toISOString());
  });

  it("counts the wallet's earlier large trades on the same side", () => {
    const trades = [
      trade({ txHash: "C", volumeUsd: 120_000, timestamp: NOW - 2 * MIN }),
      trade({ txHash: "B", volumeUsd: 90_000, timestamp: NOW - 3 * HOUR }),
      trade({ txHash: "A", volumeUsd: 90_000, timestamp: NOW - 9 * HOUR }),
      trade({ txHash: "S", kind: "sell", volumeUsd: 90_000, timestamp: NOW - 5 * HOUR }),
    ];
    const [s] = detectWhaleTrades(p, trades, NOW - 10 * MIN, NOW);
    expect(s.detail).toContain("3rd buy over $25K in 24h");
  });

  it("skips old, anomalous, small and pool-relative small trades", () => {
    const since = NOW - 10 * MIN;
    expect(detectWhaleTrades(p, [trade({ timestamp: NOW - 20 * MIN })], since, NOW)).toEqual([]);
    expect(detectWhaleTrades(p, [trade({ isAnomalous: true })], since, NOW)).toEqual([]);
    expect(detectWhaleTrades(p, [trade({ volumeUsd: 20_000 })], since, NOW)).toEqual([]);
    // $50K is 0.5% of a $10M pool: not a whale there.
    expect(detectWhaleTrades(pool({ liquidityUsd: 10_000_000 }), [trade()], since, NOW)).toEqual([]);
  });

  it("marks sells as down", () => {
    const [s] = detectWhaleTrades(p, [trade({ kind: "sell", volumeUsd: 600_000 })], NOW - 10 * MIN, NOW);
    expect(s.direction).toBe("down");
    expect(s.severity).toBe("high");
    expect(s.metric.tone).toBe("down");
  });
});

describe("detectHolderSurges", () => {
  const prev = (over: Partial<HolderReading> = {}) =>
    new Map([["TOKEN1", { tokenAddress: "TOKEN1", holders: 20_000, top10Pct: 31.2, readAt: NOW - 52 * MIN, ...over }]]);

  it("reports a jump in holders", () => {
    const [s] = detectHolderSurges([{ token, holders: 23_140, top10Pct: 30.9 }], prev(), NOW);
    expect(s.type).toBe("holder_surge");
    expect(s.severity).toBe("low");
    expect(s.text).toBe("+3,140 holders in the last 52 min");
    expect(s.metric.display).toBe("+3.1K");
    expect(s.detail).toBe("23,140 holders now (+15.7%) · top-10 share unchanged at 31%");
  });

  it("notes a top-10 share change", () => {
    const [s] = detectHolderSurges([{ token, holders: 26_000, top10Pct: 22 }], prev(), NOW);
    expect(s.severity).toBe("medium");
    expect(s.detail).toContain("top-10 share 31% → 22%");
  });

  it("needs enough holders, a big enough jump and a reading of the right age", () => {
    // +20%, but only 400 more holders.
    expect(detectHolderSurges([{ token, holders: 2_400, top10Pct: null }], prev({ holders: 2_000 }), NOW)).toEqual([]);
    expect(detectHolderSurges([{ token, holders: 21_000, top10Pct: null }], prev(), NOW)).toEqual([]);
    expect(detectHolderSurges([{ token, holders: 30_000, top10Pct: null }], prev({ readAt: NOW - 10 * MIN }), NOW)).toEqual([]);
    expect(detectHolderSurges([{ token, holders: 30_000, top10Pct: null }], prev({ readAt: NOW - 7 * HOUR }), NOW)).toEqual([]);
  });
});

describe("detectOffHoursMoves", () => {
  // Thursday, Dec 3 2026, 16:00 ET.
  const lastClose = Date.parse("2026-12-03T21:00:00Z");
  const closed: MarketStatus = {
    isOpen: false,
    closedReason: "after_close",
    holiday: null,
    earlyClose: false,
    nextOpen: Date.parse("2026-12-04T14:30:00Z"),
    closesAt: null,
    lastClose,
  };
  const row = (over: Partial<RadarRow> = {}): RadarRow => ({
    address: "NVDAX",
    symbol: "NVDAx",
    name: "NVIDIA xStock",
    imageUrl: null,
    ticker: "NVDA",
    assetName: "NVIDIA",
    assetType: "stock",
    issuer: "xStocks",
    tokenPriceUsd: 150.4,
    stockPriceUsd: 158,
    stockAsOf: lastClose,
    premiumPct: -4.8,
    flag: "wide",
    volume24hUsd: 1_000_000,
    liquidityUsd: 2_300_000,
    ...over,
  });

  it("gives moves of 5% or more their own signal", () => {
    const [s] = detectOffHoursMoves([row({ premiumPct: -6.2 })], closed, NOW);
    expect(s.type).toBe("off_hours_move");
    expect(s.category).toBe("stocks");
    expect(s.severity).toBe("medium");
    expect(s.text).toBe("trading 6.2% below Thursday's close");
    expect(s.detail).toBe("xStocks · NVDA closed at $158.00 · $2.3M liquidity");
    expect(s.metric.display).toBe("−6.2%");
    expect(s.subject.id).toBe(`NVDAX:${lastClose}:down`);
    expect(detectOffHoursMoves([row({ premiumPct: 12.6 })], closed, NOW)[0].severity).toBe("high");
  });

  it("folds 3-5% moves into one digest per run", () => {
    const rows = [
      row({ address: "A", symbol: "AMDx", premiumPct: -3.2 }),
      row({ address: "B", symbol: "RUM", premiumPct: -4.9 }),
      row({ address: "C", symbol: "KOx", premiumPct: 3.4 }),
      row({ address: "D", symbol: "GPRO", premiumPct: 12.6 }),
      row({ address: "E", symbol: "DJT", premiumPct: -2.9 }),
    ];
    const out = detectOffHoursMoves(rows, closed, NOW);
    expect(out).toHaveLength(2);
    expect(out[0].subject.label).toBe("GPRO");

    const digest = out[1];
    expect(digest.severity).toBe("low");
    expect(digest.direction).toBeNull();
    expect(digest.link).toBe("/stocks");
    expect(`${digest.subject.label} ${digest.text}`).toBe("3 stock tokens are 3–5% away from Thursday's close");
    expect(digest.detail).toBe("Biggest: RUM −4.9% · 2 down, 1 up");
    expect(digest.metric.display).toBe("−4.9%");
    expect(digest.subject.tokenAddress).toBe("B");
    expect(digest.subject.id).toMatch(new RegExp(`^digest:${lastClose}:[0-9a-f]{8}$`));

    // Same members next run (in any order, prices moved a little): same id, so no repeat.
    const again = detectOffHoursMoves([rows[2], { ...rows[0], premiumPct: -3.5 }, rows[1]], closed, NOW + 30 * MIN);
    expect(again.find((s) => s.subject.id.startsWith("digest:"))!.subject.id).toBe(digest.subject.id);
    // A token joins: new digest.
    const more = detectOffHoursMoves([...rows, row({ address: "F", premiumPct: 3.1 })], closed, NOW);
    expect(more.find((s) => s.subject.id.startsWith("digest:"))!.subject.id).not.toBe(digest.subject.id);
  });

  it("words a one-token digest", () => {
    const [d] = detectOffHoursMoves([row({ premiumPct: 4.1 })], closed, NOW);
    expect(`${d.subject.label} ${d.text}`).toBe("1 stock token is 3–5% away from Thursday's close");
    expect(d.detail).toBe("Biggest: NVDAx +4.1% · 1 up");
  });

  it("shows two decimals when one would round the biggest move onto the 5% edge", () => {
    const [d] = detectOffHoursMoves([row({ symbol: "AMDx", premiumPct: -4.96 })], closed, NOW);
    expect(d.detail).toBe("Biggest: AMDx −4.96% · 1 down");
    expect(d.metric.display).toBe("−4.96%");
    expect(detectOffHoursMoves([row({ premiumPct: 4.94 })], closed, NOW)[0].metric.display).toBe("+4.9%");
    expect(digestDigits(4.999, 5)).toBe(3);
  });

  it("ignores open markets, small moves, check-ratio rows and missing quotes", () => {
    expect(detectOffHoursMoves([row()], { ...closed, isOpen: true }, NOW)).toEqual([]);
    expect(detectOffHoursMoves([row({ premiumPct: 2.9 })], closed, NOW)).toEqual([]);
    expect(detectOffHoursMoves([row({ premiumPct: 91, flag: "check_ratio" })], closed, NOW)).toEqual([]);
    expect(detectOffHoursMoves([row({ stockPriceUsd: null, premiumPct: null })], closed, NOW)).toEqual([]);
  });
});

describe("detectSectorShifts", () => {
  const baseline = (over: Partial<SectorSnapshot> = {}): SectorSnapshot => ({
    day: "2026-12-04",
    takenAt: new Date(NOW - 15 * HOUR - 5 * 60 * MIN).toISOString(), // 20h ago
    estimated: false,
    totalVolumeUsd: 300e6,
    sectors: {
      memes: { volumeUsd: 1, sharePct: 35.4 },
      ai: { volumeUsd: 1, sharePct: 19 },
      defi: { volumeUsd: 1, sharePct: 23.1 },
    },
    ...over,
  });
  const current = [
    { id: "memes" as const, name: "Memes", sharePct: 32.3 },
    { id: "ai" as const, name: "AI", sharePct: 23.4 },
    { id: "defi" as const, name: "DeFi", sharePct: 22.2 },
  ];

  it("reports share changes and overtakes", () => {
    const signals = detectSectorShifts(current, baseline(), NOW);
    const memes = signals.find((s) => s.subject.id === "memes")!;
    expect(memes.text).toBe("share of tracked volume down 3.1 pts since yesterday");
    expect(memes.metric.display).toBe("−3.1 pts");
    expect(memes.link).toBe("/sectors");
    const ai = signals.find((s) => s.subject.id === "ai")!;
    expect(ai.severity).toBe("low");
    const overtake = signals.find((s) => s.subject.id === "ai>defi")!;
    expect(overtake.text).toBe("passed DeFi in share of tracked volume");
    expect(overtake.detail).toBe("23.4% vs 22.2% · yesterday 19.0% vs 23.1%");
    expect(signals.find((s) => s.subject.id === "defi")).toBeUndefined();
  });

  it("needs a live baseline old enough to compare", () => {
    expect(detectSectorShifts(current, null, NOW)).toEqual([]);
    expect(detectSectorShifts(current, baseline({ estimated: true }), NOW)).toEqual([]);
    expect(detectSectorShifts(current, baseline({ takenAt: new Date(NOW - 6 * HOUR).toISOString() }), NOW)).toEqual([]);
  });
});

describe("detectRisks", () => {
  const input = (over: Partial<SafetyInput> = {}): SafetyInput => ({
    mintAuthority: "yes",
    freezeAuthority: "no",
    isHoneypot: "no",
    topHolders: Array.from({ length: 10 }, () => ({ percentage: 8.1, label: null })),
    mainPoolLiquidityUsd: 20_000,
    oldestPoolCreatedAt: new Date(NOW - 3 * HOUR).toISOString(),
    gtScore: 20,
    now: NOW,
    ...over,
  });

  it("flags trending tokens scoring below 40, with the main reasons", () => {
    const safety = computeSafety(input());
    expect(safety.score).toBeLessThan(20);
    const [s] = detectRisks([{ token, safety }], NOW);
    expect(s.type).toBe("risk");
    expect(s.severity).toBe("high");
    expect(s.text).toBe(`is trending with a safety score of ${safety.score} out of 100`);
    expect(s.detail).toBe("Mint authority active · Top 10 non-LP wallets hold 81.0% of supply");
  });

  it("flags honeypots whatever the score", () => {
    const safety = computeSafety({ ...input(), mintAuthority: "no", isHoneypot: "yes", gtScore: 90, mainPoolLiquidityUsd: 1e6 });
    const [s] = detectRisks([{ token, safety }], NOW);
    expect(s.severity).toBe("high");
    expect(s.text).toBe("is trending and flagged as a possible honeypot");
  });

  it("ignores tokens at 40 or above and unscored tokens", () => {
    const fine = computeSafety({ ...input(), mintAuthority: "no", topHolders: null, mainPoolLiquidityUsd: 1e6, gtScore: 80 });
    expect(fine.score).toBeGreaterThanOrEqual(40);
    expect(detectRisks([{ token, safety: fine }], NOW)).toEqual([]);
    const empty = computeSafety({
      mintAuthority: null, freezeAuthority: null, isHoneypot: null, topHolders: null,
      mainPoolLiquidityUsd: null, oldestPoolCreatedAt: null, gtScore: null, now: NOW,
    });
    expect(detectRisks([{ token, safety: empty }], NOW)).toEqual([]);
  });

  it("shortens safety reasons to one clause", () => {
    const c = computeSafety(input()).checks.find((x) => x.id === "liquidity")!;
    expect(shortReason(c)).toBe("Main pool has $20.0K in liquidity");
  });
});
