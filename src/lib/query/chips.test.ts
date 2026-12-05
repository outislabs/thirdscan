import { describe, expect, it } from "vitest";
import { filterChips } from "./chips";
import { validateFilters } from "./schema";

const chips = (raw: unknown) => filterChips(validateFilters(raw).filters).map((c) => c.label);

describe("filterChips", () => {
  it("reads the landing demo question back", () => {
    expect(chips({ sectors: ["ai"], priceChange: { window: "24h", min: 0 }, liquidityUsd: { min: 1e6 }, minSafety: 70 })).toEqual([
      "sector = AI",
      "24h change > 0%",
      "liquidity > $1M",
      "safety ≥ 70",
    ]);
  });

  it("shows ranges, ages and pressure", () => {
    expect(chips({ fdvUsd: { min: 1e5, max: 5e7 }, ageHours: { max: 6 }, pressure: { side: "buy", window: "1h" } })).toEqual([
      "FDV $100K–$50M",
      "pool age < 6h",
      "buy pressure, 1h",
    ]);
    expect(chips({ liquidityUsd: { min: 250_000 } })).toEqual(["liquidity > $250K"]);
  });

  it("only shows the sort when it isn't the default", () => {
    expect(chips({})).toEqual([]);
    expect(chips({ sort: { key: "liquidity", dir: "asc" } })).toEqual(["sort: liquidity ↑"]);
    expect(chips({ sort: { key: "change", dir: "desc", window: "1h" } })).toEqual(["sort: 1h change ↓"]);
  });

  it("names the universe and each chip's field", () => {
    const f = validateFilters({ universe: "stocks", vsClosePct: { max: -2 } }).filters;
    expect(filterChips(f)).toEqual([
      { field: "universe", label: "tokenized stocks" },
      { field: "vsClosePct", label: "vs close < -2%" },
    ]);
  });
});
