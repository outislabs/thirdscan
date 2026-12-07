import { describe, expect, it } from "vitest";
import { editFilter, parseAmount, removeFilter } from "./edit";
import { validateFilters } from "./schema";

const f = (raw: unknown) => validateFilters(raw).filters;

describe("removeFilter", () => {
  it("drops a filter and the sort it implied", () => {
    const out = removeFilter(f({ priceChange: { window: "1h", min: 20 }, liquidityUsd: { min: 1e6 } }), "priceChange");
    expect(out.filters.priceChange).toBeUndefined();
    expect(out.filters.sort).toEqual({ key: "volume", dir: "desc" });
    expect(out.filters.liquidityUsd).toEqual({ min: 1e6 });
    expect(out.issues).toEqual([]);
  });

  it("keeps a sort the question asked for", () => {
    const out = removeFilter(f({ liquidityUsd: { min: 1e6 }, sort: { key: "fdv", dir: "asc" } }), "liquidityUsd");
    expect(out.filters.sort).toEqual({ key: "fdv", dir: "asc" });
  });

  it("resets the universe and sectors instead of deleting them", () => {
    expect(removeFilter(f({ universe: "stocks" }), "universe").filters.universe).toBe("all");
    expect(removeFilter(f({ sectors: ["ai", "memes"] }), "sectors").filters.sectors).toEqual([]);
  });

  it("removing the sort falls back to the default", () => {
    expect(removeFilter(f({ sort: { key: "liquidity", dir: "asc" } }), "sort").filters.sort).toEqual({ key: "volume", dir: "desc" });
  });
});

describe("editFilter", () => {
  it("replaces a value and re-validates", () => {
    const out = editFilter(f({ liquidityUsd: { min: 1e6 } }), "liquidityUsd", { min: 5e5, max: 2e6 });
    expect(out.filters.liquidityUsd).toEqual({ min: 5e5, max: 2e6 });
  });

  it("brings an implied sort along with a new filter", () => {
    const out = editFilter(f({}), "priceChange", { window: "24h", max: -10 });
    expect(out.filters.sort).toEqual({ key: "change", dir: "asc" });
  });

  it("explains a bad edit instead of applying it", () => {
    const out = editFilter(f({ liquidityUsd: { min: 1e6 } }), "liquidityUsd", { min: 3e6, max: 1e6 });
    expect(out.filters.liquidityUsd).toBeUndefined();
    expect(out.issues[0].message).toMatch(/minimum is above the maximum/);
  });

  it("drops what the route can't run", () => {
    const out = editFilter(f({ sectors: ["ai"] }), "ageHours", { max: 24 });
    expect(out.filters.ageHours).toBeUndefined();
    expect(out.issues).toHaveLength(1);
  });
});

describe("parseAmount", () => {
  it("reads suffixes, symbols and separators", () => {
    expect(parseAmount("1.5M")).toBe(1_500_000);
    expect(parseAmount("$250k")).toBe(250_000);
    expect(parseAmount("2,000")).toBe(2000);
    expect(parseAmount("-10")).toBe(-10);
    expect(parseAmount("20%")).toBe(20);
    expect(parseAmount(" 1b ")).toBe(1e9);
  });

  it("is undefined when empty and NaN when unreadable", () => {
    expect(parseAmount("  ")).toBeUndefined();
    expect(parseAmount("lots")).toBeNaN();
    expect(parseAmount("1MM")).toBeNaN();
  });
});
