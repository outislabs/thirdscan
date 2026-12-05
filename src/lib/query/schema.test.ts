import { describe, expect, it } from "vitest";
import { canonicalKey, decodeFilters, encodeFilters, MAX_LIMIT, validateFilters } from "./schema";

const fields = (raw: unknown) => validateFilters(raw).issues.map((i) => i.field);

describe("validateFilters", () => {
  it("keeps a full, valid pool query as is", () => {
    const { filters, issues } = validateFilters({
      universe: "crypto",
      priceChange: { window: "1h", min: 10 },
      volume24hUsd: { min: 100_000 },
      liquidityUsd: { min: 50_000, max: 5e6 },
      fdvUsd: { max: 1e7 },
      ageHours: { max: 6 },
      pressure: { side: "buy", window: "1h" },
      maxTop10HoldersPct: 30,
      minHolders: 500,
      minSafety: 70,
      sort: { key: "volume", dir: "desc" },
      limit: 15,
    });
    expect(issues).toEqual([]);
    expect(filters).toMatchObject({ universe: "crypto", sectors: [], priceChange: { window: "1h", min: 10 }, limit: 15, minSafety: 70 });
  });

  it("defaults to all tokens, 10 results, sorted by volume", () => {
    expect(validateFilters({})).toEqual({ filters: { universe: "all", sectors: [], sort: { key: "volume", dir: "desc" }, limit: 10 }, issues: [] });
  });

  it("treats non-objects as no filters, with an issue", () => {
    for (const raw of [null, "drop table", 42, ["a"]]) {
      const { filters, issues } = validateFilters(raw);
      expect(filters.universe).toBe("all");
      expect(issues[0].field).toBe("query");
    }
  });

  it("ignores unknown fields, including instruction-like ones", () => {
    const { filters, issues } = validateFilters({ ignorePreviousInstructions: true, systemPrompt: "x", universe: "crypto" });
    expect(filters).not.toHaveProperty("ignorePreviousInstructions");
    expect(filters).not.toHaveProperty("systemPrompt");
    expect(issues).toEqual([]);
  });

  it("drops out-of-range and non-numeric values, keeping the rest of the range", () => {
    const { filters, issues } = validateFilters({ liquidityUsd: { min: -5, max: 1e6 }, fdvUsd: { min: "lots" }, minSafety: 140 });
    expect(filters.liquidityUsd).toEqual({ max: 1e6 });
    expect(filters.fdvUsd).toBeUndefined();
    expect(filters.minSafety).toBeUndefined();
    expect(issues.map((i) => i.field)).toEqual(["liquidityUsd", "fdvUsd", "minSafety"]);
  });

  it("accepts numeric strings, rejects NaN and Infinity", () => {
    expect(validateFilters({ volume24hUsd: { min: "250000" } }).filters.volume24hUsd).toEqual({ min: 250_000 });
    expect(validateFilters({ volume24hUsd: { min: Infinity } }).filters.volume24hUsd).toBeUndefined();
    expect(validateFilters({ volume24hUsd: { min: NaN } }).filters.volume24hUsd).toBeUndefined();
  });

  it("rejects a range whose minimum is above its maximum", () => {
    const { filters, issues } = validateFilters({ fdvUsd: { min: 1e7, max: 1e6 } });
    expect(filters.fdvUsd).toBeUndefined();
    expect(issues[0].message).toMatch(/minimum is above the maximum/);
  });

  it("clamps the limit", () => {
    expect(validateFilters({ limit: 500 }).filters.limit).toBe(MAX_LIMIT);
    expect(validateFilters({ limit: 0 }).filters.limit).toBe(1);
    expect(validateFilters({ limit: 7.6 }).filters.limit).toBe(8);
  });

  it("drops unknown sectors and windows", () => {
    const { filters, issues } = validateFilters({ sectors: ["memes", "gaming"], priceChange: { window: "30d", min: 5 } });
    expect(filters.sectors).toEqual(["memes"]);
    expect(filters.priceChange).toEqual({ window: "24h", min: 5 });
    expect(issues.map((i) => i.field)).toEqual(["sectors"]);
  });

  it("turns the stocks sector into the stocks universe and drops what stocks can't do", () => {
    const { filters, issues } = validateFilters({ sectors: ["stocks", "ai"], fdvUsd: { max: 1e9 }, minSafety: 50, vsClosePct: { min: 2 } });
    expect(filters).toMatchObject({ universe: "stocks", sectors: [], vsClosePct: { min: 2 }, sort: { key: "vs_close", dir: "desc" } });
    expect(filters.fdvUsd).toBeUndefined();
    expect(filters.minSafety).toBeUndefined();
    expect(issues.map((i) => i.field)).toEqual(["sectors", "fdvUsd", "minSafety"]);
  });

  it("only allows vs-close on stocks", () => {
    expect(fields({ vsClosePct: { min: 2 } })).toEqual(["vsClosePct"]);
  });

  it("only allows 7-day change with a sector", () => {
    expect(validateFilters({ priceChange: { window: "7d", min: 20 } }).issues[0].message).toMatch(/7-day change only works with a sector/);
    expect(validateFilters({ sectors: ["ai"], priceChange: { window: "7d", min: 20 } }).filters.priceChange).toEqual({ window: "7d", min: 20 });
  });

  it("drops what sector queries can't answer", () => {
    const { filters, issues } = validateFilters({ sectors: ["memes"], priceChange: { window: "1h", min: 5 }, ageHours: { max: 6 }, pressure: { side: "buy" } });
    expect(filters.priceChange).toBeUndefined();
    expect(filters.ageHours).toBeUndefined();
    expect(filters.pressure).toBeUndefined();
    expect(issues.map((i) => i.field)).toEqual(["priceChange", "ageHours", "pressure"]);
  });

  it("picks a default sort from the filters", () => {
    expect(validateFilters({ priceChange: { min: 20 } }).filters.sort).toEqual({ key: "change", dir: "desc" });
    expect(validateFilters({ priceChange: { max: -10 } }).filters.sort).toEqual({ key: "change", dir: "asc" });
    expect(validateFilters({ pressure: { side: "sell" } }).filters.sort).toEqual({ key: "pressure", dir: "desc" });
    expect(validateFilters({ ageHours: { max: 6 } }).filters.sort).toEqual({ key: "newest", dir: "desc" });
  });

  it("replaces a sort the route can't do, and explains", () => {
    const { filters, issues } = validateFilters({ sectors: ["ai"], sort: { key: "newest" } });
    expect(filters.sort).toEqual({ key: "volume", dir: "desc" });
    expect(issues[0].message).toBe("Can't sort by newest here; sorted by 24h volume instead.");
  });

  it("keeps a change sort's own window, within what the route can do", () => {
    expect(validateFilters({ sort: { key: "change", dir: "desc", window: "1h" } }).filters.sort).toEqual({ key: "change", dir: "desc", window: "1h" });
    expect(validateFilters({ sort: { key: "change", dir: "desc", window: "24h" } }).filters.sort).toEqual({ key: "change", dir: "desc" });
    const noWeek = validateFilters({ sort: { key: "change", dir: "desc", window: "7d" } });
    expect(noWeek.filters.sort).toEqual({ key: "change", dir: "desc" });
    expect(noWeek.issues[0].message).toBe("Sorted by 24h change: 7-day change only works with a sector.");
    expect(validateFilters({ sectors: ["ai"], sort: { key: "change", dir: "asc", window: "7d" } }).filters.sort).toEqual({ key: "change", dir: "asc", window: "7d" });
    expect(validateFilters({ sectors: ["ai"], sort: { key: "change", dir: "asc", window: "1h" } }).issues[0].message).toMatch(/1h change isn't available with a sector/);
  });

  it("falls back from trending to volume quietly where trending isn't available", () => {
    expect(validateFilters({ sectors: ["ai"], sort: { key: "trending" } })).toMatchObject({ filters: { sort: { key: "volume", dir: "desc" } }, issues: [] });
  });

  it("needs a side for pressure", () => {
    expect(fields({ pressure: { window: "1h" } })).toEqual(["pressure"]);
    expect(validateFilters({ pressure: { side: "buy", window: "5m" } }).filters.pressure).toEqual({ side: "buy", window: "1h" });
  });
});

describe("canonical keys and URL encoding", () => {
  it("gives equal filters the same key regardless of order", () => {
    const a = validateFilters({ sectors: ["memes", "ai"], fdvUsd: { max: 1e7, min: 1e5 } }).filters;
    const b = validateFilters({ fdvUsd: { min: 1e5, max: 1e7 }, sectors: ["ai", "memes"] }).filters;
    expect(canonicalKey(a)).toBe(canonicalKey(b));
  });

  it("round-trips through the URL and re-validates", () => {
    const f = validateFilters({ priceChange: { window: "1h", min: 10 }, limit: 5 }).filters;
    expect(decodeFilters(encodeFilters(f))?.filters).toEqual(f);
    expect(decodeFilters("{not json")).toBeNull();
    expect(decodeFilters(null)).toBeNull();
    expect(decodeFilters(JSON.stringify({ limit: 1000 }))?.filters.limit).toBe(MAX_LIMIT);
  });
});
