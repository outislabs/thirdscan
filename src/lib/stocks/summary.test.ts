import { describe, expect, it } from "vitest";
import { gapFlag, type RadarRow } from "./radar";
import { median, radarHeadline, summarizeRadar } from "./summary";

function row(ticker: string, premiumPct: number | null, volume24hUsd: number | null = 1000): RadarRow {
  return {
    address: ticker, symbol: `${ticker}x`, name: ticker, imageUrl: null, ticker, assetName: ticker, assetType: "stock",
    issuer: "xStocks", tokenPriceUsd: 1, stockPriceUsd: premiumPct === null ? null : 1, stockAsOf: null,
    premiumPct, flag: gapFlag(premiumPct), volume24hUsd, liquidityUsd: 50_000,
  };
}

describe("median", () => {
  it("handles odd, even and empty lists", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("summarizeRadar", () => {
  it("counts wide gaps each way, the median and the biggest move, leaving out broken rows", () => {
    const s = summarizeRadar([row("A", -5), row("B", -1.2), row("C", 0.4), row("D", 2, 9000), row("E", 35), row("F", null)]);
    expect(s).toMatchObject({ compared: 4, wideAbove: 1, wideBelow: 2 });
    expect(s.medianGapPct).toBeCloseTo(-0.4);
    expect(s.biggest?.ticker).toBe("A"); // E (35%) is a "check ratio" row, not a move
    expect(s.busiest?.ticker).toBe("D");
    expect(s.volume24hUsd).toBe(14_000);
  });

  it("is empty-safe", () => {
    const s = summarizeRadar([]);
    expect(s).toMatchObject({ compared: 0, wideAbove: 0, wideBelow: 0, medianGapPct: null, biggest: null, busiest: null, volume24hUsd: 0 });
  });
});

describe("radarHeadline", () => {
  it("reads off-hours gaps as moves from the last close", () => {
    const s = summarizeRadar([row("A", -5), row("B", -2), row("C", -1.5), row("D", 3)]);
    expect(radarHeadline(s, false)).toBe(
      "The typical token is 1.8% below its stock's last close. 4 of 4 tokens are 1% or more from the close: 3 below, 1 above.",
    );
  });

  it("reads open-market gaps as premiums and discounts", () => {
    const s = summarizeRadar([row("A", 0.5), row("B", 0.6), row("C", 0.1)]);
    expect(radarHeadline(s, true)).toBe(
      "The typical token trades at a 0.5% premium to its stock. None of the 3 tokens is 1% or more away from the live price.",
    );
  });

  it("calls a tiny median in line", () => {
    expect(radarHeadline(summarizeRadar([row("A", 0.1), row("B", -0.1)]), true)).toMatch(/^The typical token trades in line/);
  });

  it("says so when nothing can be compared", () => {
    expect(radarHeadline(summarizeRadar([row("A", null)]), false)).toBe("No closing prices to compare with yet.");
  });
});
