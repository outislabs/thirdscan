import { describe, expect, it } from "vitest";
import { buildRadarRow, compareByGap, gapFlag, premiumPct, type RadarRow } from "./radar";
import type { StockToken } from "./universe";

const token: StockToken = {
  address: "Addr1", coinId: "apple-xstock", symbol: "AAPLx", name: "Apple xStock", ticker: "AAPL",
  assetName: "Apple", assetType: "stock", issuer: { id: "xstocks-ecosystem", name: "xStocks" },
};
const market = { priceUsd: 101, volume24hUsd: 5000, liquidityUsd: 20000, imageUrl: null };

describe("premiumPct", () => {
  it("is the token's gap to the stock, in %", () => {
    expect(premiumPct(101, 100)).toBeCloseTo(1);
    expect(premiumPct(99.5, 100)).toBeCloseTo(-0.5);
  });
  it("is null without both prices", () => {
    expect(premiumPct(null, 100)).toBeNull();
    expect(premiumPct(100, null)).toBeNull();
    expect(premiumPct(100, 0)).toBeNull();
  });
});

describe("gapFlag", () => {
  it("highlights gaps of 1% or more and flags >20% as a ratio problem", () => {
    expect(gapFlag(0.99)).toBe("normal");
    expect(gapFlag(-1)).toBe("wide");
    expect(gapFlag(20)).toBe("wide");
    expect(gapFlag(-20.01)).toBe("check_ratio");
    expect(gapFlag(null)).toBe("no_quote");
  });
});

describe("buildRadarRow", () => {
  it("combines token, market and quote", () => {
    const row = buildRadarRow(token, market, { price: 100, asOf: 123 });
    expect(row).toMatchObject({
      ticker: "AAPL", issuer: "xStocks", tokenPriceUsd: 101, stockPriceUsd: 100, stockAsOf: 123, flag: "wide",
    });
    expect(row.premiumPct).toBeCloseTo(1);
  });
  it("prefers the onchain symbol's casing", () => {
    expect(buildRadarRow({ ...token, symbol: "aaplx" }, { ...market, symbol: "AAPLx" }, null).symbol).toBe("AAPLx");
  });
  it("handles a missing quote", () => {
    expect(buildRadarRow(token, market, null)).toMatchObject({ stockPriceUsd: null, premiumPct: null, flag: "no_quote" });
  });
});

describe("compareByGap", () => {
  const row = (ticker: string, premium: number | null, liq = 0): RadarRow =>
    buildRadarRow({ ...token, ticker }, { ...market, priceUsd: premium === null ? null : 100 + premium, liquidityUsd: liq }, { price: 100, asOf: 0 });

  it("sorts by absolute gap, with ratio problems and missing quotes last", () => {
    const sorted = [row("A", 0.2), row("B", -3), row("C", 45, 9), row("D", 1.5), row("E", null, 50)].sort(compareByGap);
    expect(sorted.map((r) => r.ticker)).toEqual(["B", "D", "A", "E", "C"]);
  });
});
