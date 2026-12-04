import { describe, expect, it } from "vitest";
import { apiQuery, describeFilters, filtersHref, parseFilters } from "./filters";

describe("signal history filters", () => {
  it("parses the URL, with a type implying its category", () => {
    expect(parseFilters({ type: "whale_trade", category: "stocks", priority: "high" })).toEqual({
      category: "tokens",
      type: "whale_trade",
      priority: "high",
    });
    expect(parseFilters(new URLSearchParams("category=risk"))).toEqual({ category: "risk", type: null, priority: null });
  });

  it("ignores unknown values", () => {
    expect(parseFilters({ type: "nope", category: "all", priority: "low" })).toEqual({ category: null, type: null, priority: null });
    expect(parseFilters({ type: ["risk", "x"] }).type).toBe("risk");
  });

  it("builds page links and API queries", () => {
    expect(filtersHref({ category: null, type: null, priority: null })).toBe("/signals");
    expect(filtersHref({ category: "tokens", type: "whale_trade", priority: "medium" })).toBe("/signals?type=whale_trade&priority=medium");
    expect(filtersHref({ category: "stocks", type: null, priority: null })).toBe("/signals?category=stocks");
    expect(apiQuery({ category: "tokens", type: "whale_trade", priority: "high" })).toBe("category=tokens&type=whale_trade&severity=high");
  });

  it("describes a filter set for the empty state", () => {
    expect(describeFilters({ category: "tokens", type: "whale_trade", priority: "high" })).toBe("high-priority whale trades");
    expect(describeFilters({ category: "stocks", type: null, priority: "medium" })).toBe("medium- or high-priority stocks signals");
  });
});
