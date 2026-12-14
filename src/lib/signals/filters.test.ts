import { describe, expect, it } from "vitest";
import { apiQuery, describeFilters, filtersHref, parseFilters } from "./filters";

describe("signal history filters", () => {
  it("parses the URL, with a type implying its category", () => {
    expect(parseFilters({ type: "whale_trade", category: "stocks", priority: "high" })).toEqual({
      category: "tokens",
      type: "whale_trade",
      priority: "high",
      mine: false,
    });
    expect(parseFilters(new URLSearchParams("category=risk"))).toEqual({ category: "risk", type: null, priority: null, mine: false });
  });

  it("ignores unknown values", () => {
    expect(parseFilters({ type: "nope", category: "all", priority: "low" })).toEqual({ category: null, type: null, priority: null, mine: false });
    expect(parseFilters({ type: ["risk", "x"] }).type).toBe("risk");
  });

  it("builds page links and API queries", () => {
    expect(filtersHref({ category: null, type: null, priority: null, mine: false })).toBe("/signals");
    expect(filtersHref({ category: "tokens", type: "whale_trade", priority: "medium", mine: false })).toBe("/signals?type=whale_trade&priority=medium");
    expect(filtersHref({ category: "stocks", type: null, priority: null, mine: false })).toBe("/signals?category=stocks");
    expect(apiQuery({ category: "tokens", type: "whale_trade", priority: "high", mine: false })).toBe("category=tokens&type=whale_trade&severity=high");
  });

  it("keeps the watchlist filter in the URL", () => {
    expect(parseFilters({ mine: "1", category: "risk" })).toEqual({ category: "risk", type: null, priority: null, mine: true });
    expect(parseFilters({ mine: "yes" }).mine).toBe(false);
    expect(filtersHref({ category: "risk", type: null, priority: "high", mine: true })).toBe("/signals?category=risk&priority=high&mine=1");
    expect(describeFilters({ category: null, type: null, priority: null, mine: true })).toBe("signals for your watchlist");
  });

  it("describes a filter set for the empty state", () => {
    expect(describeFilters({ category: "tokens", type: "whale_trade", priority: "high", mine: false })).toBe("high-priority whale trades");
    expect(describeFilters({ category: "stocks", type: null, priority: "medium", mine: false })).toBe("medium- or high-priority stocks signals");
  });
});
