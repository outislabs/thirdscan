import { describe, expect, it } from "vitest";
import { HOUR, NOW, ago, pool } from "@/lib/signals/test-fixtures";
import type { SectorMember } from "@/lib/sectors/sectors";
import { applyFilters, buyerShare, collapseCopycats, strongSide, isLookalikePool, isRealPool, megafilterParams, needsMorePages, poolPages, rankSectorMembers, rowsFromPools, sortRows } from "./rank";
import { validateFilters } from "./schema";
import type { ResultRow } from "./types";

const q = (raw: unknown) => validateFilters(raw).filters;
const token = (address: string, symbol = address) => ({ id: `solana_${address}`, address, name: symbol, symbol, imageUrl: null, coingeckoId: null });

describe("megafilterParams", () => {
  it("maps filters to CoinGecko's parameters", () => {
    const p = megafilterParams(
      q({
        priceChange: { window: "1h", min: 10, max: 200 },
        volume24hUsd: { min: 1e5 },
        liquidityUsd: { min: 5e4 },
        fdvUsd: { max: 1e7 },
        ageHours: { max: 6 },
        minHolders: 500,
        maxTop10HoldersPct: 30,
        pressure: { side: "buy", window: "1h" },
        sort: { key: "liquidity", dir: "asc" },
      }),
      "solana",
      2,
    );
    expect(p).toEqual({
      networks: "solana",
      include: "base_token,quote_token,dex",
      page: 2,
      h24_volume_usd_min: 1e5,
      reserve_in_usd_min: 5e4,
      fdv_usd_max: 1e7,
      pool_created_hour_max: 6,
      sells_min: 10,
      holder_count_min: 500,
      top_10_holders_percentage_max: 30,
      price_change_percentage_min: 10,
      price_change_percentage_max: 200,
      price_change_percentage_duration: "1h",
      tx_count_min: 100,
      tx_count_duration: "1h",
      sort: "reserve_in_usd_asc",
    });
  });

  it("applies a $10K liquidity floor unless liquidity is asked for, and drops empty params", () => {
    expect(megafilterParams(q({}), "solana", 1)).toEqual({
      networks: "solana",
      include: "base_token,quote_token,dex",
      reserve_in_usd_min: 10_000,
      sells_min: 10,
      sort: "h24_volume_usd_desc",
    });
  });

  it("leaves out pools younger than the change window, unless the question sets an age", () => {
    expect(megafilterParams(q({ priceChange: { min: 20 } }), "solana", 1).pool_created_hour_min).toBe(24);
    expect(megafilterParams(q({ priceChange: { window: "6h", min: 20 } }), "solana", 1).pool_created_hour_min).toBe(6);
    expect(megafilterParams(q({ sort: { key: "change" } }), "solana", 1).pool_created_hour_min).toBe(24);
    const young = megafilterParams(q({ priceChange: { min: 20 }, ageHours: { max: 6 } }), "solana", 1);
    expect(young.pool_created_hour_min).toBeUndefined();
    expect(young.pool_created_hour_max).toBe(6);
  });

  it("sorts by the change window, or falls back to volume for sorts done here", () => {
    expect(megafilterParams(q({ priceChange: { window: "5m", max: -5 } }), "solana", 1).sort).toBe("m5_price_change_percentage_asc");
    expect(megafilterParams(q({ sort: { key: "newest" } }), "solana", 1).sort).toBe("pool_created_at_desc");
    expect(megafilterParams(q({ sort: { key: "trending" } }), "solana", 1).sort).toBe("h6_trending");
    expect(megafilterParams(q({ sort: { key: "market_cap" } }), "solana", 1).sort).toBe("h24_volume_usd_desc");
  });

  it("ranks highest liquidity and FDV from the busiest pools, lowest via the API", () => {
    expect(megafilterParams(q({ sort: { key: "liquidity", dir: "desc" } }), "solana", 1).sort).toBe("h24_volume_usd_desc");
    expect(megafilterParams(q({ sort: { key: "fdv", dir: "desc" } }), "solana", 1).sort).toBe("h24_volume_usd_desc");
    expect(megafilterParams(q({ sort: { key: "liquidity", dir: "asc" } }), "solana", 1).sort).toBe("reserve_in_usd_asc");
    expect(poolPages(q({ sort: { key: "liquidity", dir: "desc" } }))).toBe(3);
  });

  it("tops up pages only while rows are short, the last page was full and under the cap", () => {
    const f = q({ limit: 10 });
    expect(needsMorePages(3, f, 1, 20)).toBe(true);
    expect(needsMorePages(10, f, 1, 20)).toBe(false);
    expect(needsMorePages(3, f, 1, 12)).toBe(false);
    expect(needsMorePages(3, f, 6, 20)).toBe(false);
  });

  it("scans more pages for filters only we can apply", () => {
    expect(poolPages(q({}))).toBe(1);
    expect(poolPages(q({ limit: 25 }))).toBe(2);
    expect(poolPages(q({ pressure: { side: "buy" } }))).toBe(6);
    expect(poolPages(q({ minSafety: 70 }))).toBe(3);
  });
});

describe("rowsFromPools", () => {
  it("keeps one row per token (its deepest pool) in the API's order, and skips majors", () => {
    const rows = rowsFromPools(
      [
        pool({ baseToken: token("A"), liquidityUsd: 100_000, volume24hUsd: 10_000 }),
        pool({ baseToken: token("B"), liquidityUsd: 50_000 }),
        pool({ baseToken: token("A"), liquidityUsd: 900_000, volume24hUsd: 20_000 }),
        pool({ baseToken: token("So111", "SOL") }),
        pool({ baseToken: token("USD", "usdc") }),
        pool({ baseToken: token("J", "JitoSOL") }),
        pool({ baseToken: null }),
      ],
      q({ priceChange: { window: "1h", min: 1 } }),
      (a) => (a === "B" ? "memes" : null),
      NOW,
    );
    expect(rows.map((r) => [r.address, r.liquidityUsd, r.sector])).toEqual([
      ["A", 900_000, null],
      ["B", 50_000, "memes"],
    ]);
    expect(rows[0]).toMatchObject({ change: { window: "1h", pct: 4 }, volume24hUsd: 20_000, ageHours: 720 });
  });

  it("reads pressure from the asked window", () => {
    const p = pool({ txns24h: { buys: 900, sells: 100, buyers: 300, sellers: 100 } });
    expect(rowsFromPools([p], q({ pressure: { side: "buy", window: "24h" } }), () => null, NOW)[0].buyerSharePct).toBe(75);
    expect(rowsFromPools([p], q({}), () => null, NOW)[0].buyerSharePct).toBe(50);
  });
});

describe("isRealPool", () => {
  it("drops liquidity above the whole FDV, and liquidity nobody trades", () => {
    expect(isRealPool(pool({ liquidityUsd: 147_000, fdvUsd: 89_000, volume24hUsd: 1e7 }))).toBe(false);
    expect(isRealPool(pool({ liquidityUsd: 57.3e6, fdvUsd: 57.48e6, volume24hUsd: 867_000 }))).toBe(false);
    expect(isRealPool(pool({ liquidityUsd: 18.76e6, fdvUsd: 205e6, volume24hUsd: 557_000 }))).toBe(true);
    expect(isRealPool(pool({ liquidityUsd: 280e6, fdvUsd: 4e12, volume24hUsd: 1_700 }))).toBe(false);
    expect(isRealPool(pool({ liquidityUsd: 500_000, fdvUsd: 5e6, volume24hUsd: 5_000 }))).toBe(true);
    expect(isRealPool(pool({ liquidityUsd: 500_000, fdvUsd: null, volume24hUsd: 5_000 }))).toBe(true);
  });

  it("is applied when mapping pools", () => {
    expect(rowsFromPools([pool({ volume24hUsd: 10 })], q({}), () => null, NOW)).toEqual([]);
  });
});

describe("isLookalikePool", () => {
  it("flags fake reserves and one-sided pools, keeps real ones", () => {
    const tx = (sells: number) => ({ buys: 500, sells, buyers: 300, sellers: Math.min(sells, 200) });
    // "MONERO / SOL" on the SOL page: $1.68B liquidity on a token worth about that much.
    expect(isLookalikePool(pool({ liquidityUsd: 1.68e9, fdvUsd: 1.7e9, volume24hUsd: 3.26e6, txns24h: tx(400) }))).toBe(true);
    expect(isLookalikePool(pool({ liquidityUsd: 14.3e6, fdvUsd: 810e6, volume24hUsd: 54e6, txns24h: tx(3) }))).toBe(true);
    expect(isLookalikePool(pool({ liquidityUsd: 14.3e6, fdvUsd: 810e6, volume24hUsd: 54e6, txns24h: tx(9_000) }))).toBe(false);
    expect(isLookalikePool(pool({ liquidityUsd: 14.3e6, fdvUsd: 810e6, volume24hUsd: 54e6, txns24h: null }))).toBe(false);
  });

  it("with now, flags pools under 24h old holding over $1M", () => {
    const now = Date.parse("2026-12-15T12:00:00Z");
    const tx = { buys: 500, sells: 400, buyers: 300, sellers: 200 };
    const at = (hoursAgo: number) => new Date(now - hoursAgo * 3_600_000).toISOString();
    const young = pool({ liquidityUsd: 11.7e6, fdvUsd: 900e6, volume24hUsd: 5e6, txns24h: tx, createdAt: at(3) });
    expect(isLookalikePool(young, now)).toBe(true);
    expect(isLookalikePool(young)).toBe(false);
    expect(isLookalikePool({ ...young, createdAt: at(30) }, now)).toBe(false);
    expect(isLookalikePool({ ...young, liquidityUsd: 800_000 }, now)).toBe(false);
    expect(isLookalikePool({ ...young, createdAt: null }, now)).toBe(false);
  });
});

describe("collapseCopycats", () => {
  it("keeps the first token per symbol and counts the rest", () => {
    const out = collapseCopycats([row({ address: "1", symbol: "qCAT" }), row({ address: "2", symbol: "NOF" }), row({ address: "3", symbol: "QCAT " })]);
    expect(out.rows.map((r) => r.address)).toEqual(["1", "2"]);
    expect(out.hidden).toBe(1);
  });
});

describe("strongSide", () => {
  it("badges 70% or more on either side", () => {
    expect([82, 70, 55, 30, 12, null].map(strongSide)).toEqual(["buy", "buy", null, "sell", "sell", null]);
  });

  it("is set on pool rows", () => {
    const p = pool({ txns1h: { buys: 150, sells: 50, buyers: 80, sellers: 20 } });
    expect(rowsFromPools([p], q({}), () => null, NOW)[0]).toMatchObject({ buyerSharePct: 80, strongPressure: "buy" });
  });
});

describe("buyerShare", () => {
  it("needs enough trades", () => {
    expect(buyerShare({ buys: 40, sells: 40, buyers: 30, sellers: 10 })).toBeNull();
    expect(buyerShare({ buys: 90, sells: 10, buyers: 30, sellers: 10 })).toBe(75);
    expect(buyerShare(null)).toBeNull();
  });
});

const row = (over: Partial<ResultRow>): ResultRow => ({
  address: "X", symbol: "X", name: "X", imageUrl: null, sector: null, priceUsd: 1, change: null, liquidityUsd: 1e5,
  volume24hUsd: 1e5, fdvUsd: 1e6, marketCapUsd: null, ageHours: 10, buyerSharePct: null, strongPressure: null, vsClosePct: null, ticker: null, safety: null,
  ...over,
});

describe("applyFilters", () => {
  it("keeps every token with measurable pressure (pressure ranks, it doesn't filter)", () => {
    const rows = [row({ address: "buy", buyerSharePct: 82 }), row({ address: "even", buyerSharePct: 55 }), row({ address: "sell", buyerSharePct: 20 }), row({ address: "?", buyerSharePct: null })];
    expect(applyFilters(rows, q({ pressure: { side: "buy" } })).map((r) => r.address)).toEqual(["buy", "even", "sell"]);
    expect(applyFilters(rows, q({})).map((r) => r.address)).toEqual(["buy", "even", "sell", "?"]);
  });

  it("requires a value for range filters (unknown market cap doesn't pass)", () => {
    const rows = [row({ address: "a", marketCapUsd: 5e6 }), row({ address: "b", marketCapUsd: null })];
    expect(applyFilters(rows, q({ marketCapUsd: { max: 1e7 } })).map((r) => r.address)).toEqual(["a"]);
  });

  it("drops tokenized stocks from crypto-only queries", () => {
    const rows = [row({ address: "nvda" }), row({ address: "bonk" }), row({ address: "x", sector: "stocks" })];
    expect(applyFilters(rows, q({ universe: "crypto" }), new Set(["nvda"])).map((r) => r.address)).toEqual(["bonk"]);
  });
});

describe("sortRows", () => {
  const rows = [row({ address: "a", volume24hUsd: 5, change: { window: "24h", pct: -3 } }), row({ address: "b", volume24hUsd: null, change: null }), row({ address: "c", volume24hUsd: 9, change: { window: "24h", pct: 12 } })];

  it("sorts with missing values last in either direction", () => {
    expect(sortRows(rows, q({ sort: { key: "volume", dir: "desc" } })).map((r) => r.address)).toEqual(["c", "a", "b"]);
    expect(sortRows(rows, q({ sort: { key: "volume", dir: "asc" } })).map((r) => r.address)).toEqual(["a", "c", "b"]);
    expect(sortRows(rows, q({ priceChange: { max: 0 } })).map((r) => r.address)).toEqual(["a", "c", "b"]);
  });

  it("keeps the source order for trending and newest", () => {
    expect(sortRows(rows, q({ sort: { key: "trending" } })).map((r) => r.address)).toEqual(["a", "b", "c"]);
  });

  it("sorts pressure toward the asked side", () => {
    const p = [row({ address: "a", buyerSharePct: 75 }), row({ address: "b", buyerSharePct: 10 }), row({ address: "c", buyerSharePct: 95 })];
    expect(sortRows(p, q({ pressure: { side: "buy" } })).map((r) => r.address)).toEqual(["c", "a", "b"]);
    expect(sortRows(p, q({ pressure: { side: "sell" } })).map((r) => r.address)).toEqual(["b", "a", "c"]);
  });
});

describe("rankSectorMembers", () => {
  const m = (address: string, marketCapUsd: number | null, change24hPct: number | null, change7dPct: number | null = null): { member: SectorMember } => ({
    member: { address, coinId: null, marketCapUsd, change24hPct, change7dPct },
  });

  it("filters on CoinGecko's change and orders by the sort, else by market cap", () => {
    const list = [m("small", 1e6, 30), m("big", 1e9, 2), m("unknown", null, 50), m("loser", 5e8, -10)];
    expect(rankSectorMembers(list, q({ sectors: ["ai"] })).map((x) => x.member.address)).toEqual(["big", "loser", "small", "unknown"]);
    expect(rankSectorMembers(list, q({ sectors: ["ai"], priceChange: { min: 5 } })).map((x) => x.member.address)).toEqual(["unknown", "small"]);
  });

  it("uses 7-day change when asked", () => {
    const list = [m("a", 1, 0, 40), m("b", 1, 0, 5)];
    expect(rankSectorMembers(list, q({ sectors: ["ai"], priceChange: { window: "7d", min: 20 } })).map((x) => x.member.address)).toEqual(["a"]);
  });

  it("keeps members with unknown market cap under a market cap filter (checked again after lookup)", () => {
    expect(rankSectorMembers([m("a", null, 1), m("b", 5e9, 1)], q({ sectors: ["ai"], marketCapUsd: { max: 1e9 } })).map((x) => x.member.address)).toEqual(["a"]);
  });
});

describe("pool age", () => {
  it("is measured from the pool's creation", () => {
    const [r] = rowsFromPools([pool({ createdAt: ago(3 * HOUR) })], q({}), () => null, NOW);
    expect(r.ageHours).toBe(3);
  });
});
