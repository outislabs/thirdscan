import { describe, expect, it } from "vitest";
import { canonicalKey, encodeFilters, decodeFilters, validateFilters } from "./schema";
import {
  emptyForm,
  fieldAvailability,
  filtersFromForm,
  formFromFilters,
  matchingPreset,
  parseHours,
  resortFilters,
  SCREENER_PRESETS,
  sortOptions,
} from "./screener";

describe("filtersFromForm", () => {
  it("maps an empty form to the default filters", () => {
    const r = filtersFromForm(emptyForm());
    expect(r.filters).toEqual(validateFilters({}).filters);
    expect(r.issues).toEqual([]);
  });

  it("reads typed amounts, windows, pressure and singles", () => {
    const form = emptyForm();
    form.ranges.liquidityUsd = { min: "250K", max: "" };
    form.ranges.volume24hUsd = { min: "$1.5m", max: "10M" };
    form.ranges.priceChange = { min: "-10", max: "" };
    form.changeWindow = "1h";
    form.ranges.ageHours = { min: "", max: "2d" };
    form.pressureSide = "buy";
    form.singles.minSafety = "70";
    const { filters, fieldErrors } = filtersFromForm(form);
    expect(fieldErrors).toEqual({});
    expect(filters).toMatchObject({
      liquidityUsd: { min: 250_000 },
      volume24hUsd: { min: 1_500_000, max: 10_000_000 },
      priceChange: { min: -10, window: "1h" },
      ageHours: { max: 48 },
      pressure: { side: "buy", window: "1h" },
      minSafety: 70,
      sort: { key: "change", dir: "desc" },
    });
  });

  it("reports unreadable and inverted fields instead of running", () => {
    const form = emptyForm();
    form.ranges.liquidityUsd = { min: "lots", max: "" };
    form.ranges.fdvUsd = { min: "5M", max: "1M" };
    form.ranges.ageHours = { min: "", max: "soon" };
    form.singles.minHolders = "many";
    const r = filtersFromForm(form);
    expect(r.filters).toBeNull();
    expect(Object.keys(r.fieldErrors).sort()).toEqual(["ageHours.max", "fdvUsd.min", "liquidityUsd.min", "minHolders"]);
  });

  it("leaves out fields the route can't answer instead of reporting them", () => {
    const form = emptyForm();
    form.sectors = ["ai"];
    form.ranges.ageHours = { min: "", max: "24" };
    form.pressureSide = "sell";
    form.singles.minHolders = "1000";
    form.ranges.priceChange = { min: "5", max: "" };
    form.changeWindow = "1h"; // not offered for sectors: falls back to 24h
    const r = filtersFromForm(form);
    expect(r.issues).toEqual([]);
    expect(r.filters).toEqual(validateFilters({ sectors: ["ai"], priceChange: { min: 5, window: "24h" } }).filters);
  });

  it("drops sectors and crypto-only fields for stocks", () => {
    const form = emptyForm();
    form.universe = "stocks";
    form.sectors = ["memes"];
    form.ranges.fdvUsd = { min: "1M", max: "" };
    form.ranges.vsClosePct = { min: "", max: "-1" };
    const r = filtersFromForm(form);
    expect(r.issues).toEqual([]);
    expect(r.filters).toMatchObject({ universe: "stocks", sectors: [], vsClosePct: { max: -1 }, sort: { key: "vs_close", dir: "asc" } });
    expect(r.filters).not.toHaveProperty("fdvUsd");
  });

  it("keeps an explicit sort, with the window for a change sort, and drops unsupported ones", () => {
    const form = emptyForm();
    form.sortKey = "change";
    form.sortDir = "asc";
    form.changeWindow = "6h";
    expect(filtersFromForm(form).filters?.sort).toEqual({ key: "change", dir: "asc", window: "6h" });
    form.universe = "stocks";
    form.sortKey = "newest";
    expect(filtersFromForm(form).filters?.sort).toEqual({ key: "volume", dir: "desc" });
  });
});

describe("formFromFilters", () => {
  it("round-trips through the form and the URL", () => {
    const { filters } = validateFilters({
      liquidityUsd: { min: 250_000 },
      fdvUsd: { min: 1_500_000, max: 2e9 },
      ageHours: { max: 72 },
      pressure: { side: "sell", window: "24h" },
      maxTop10HoldersPct: 30,
      sort: { key: "liquidity", dir: "asc" },
      limit: 25,
    });
    const form = formFromFilters(filters);
    expect(form.ranges.liquidityUsd).toEqual({ min: "250K", max: "" });
    expect(form.ranges.fdvUsd).toEqual({ min: "1.5M", max: "2B" });
    expect(form.ranges.ageHours).toEqual({ min: "", max: "3d" });
    expect(form.sortKey).toBe("liquidity");
    expect(filtersFromForm(form).filters).toEqual(filters);
    expect(decodeFilters(encodeFilters(filters))?.filters).toEqual(filters);
  });

  it("leaves the sort empty when it's the one the filters imply", () => {
    const { filters } = validateFilters({ priceChange: { min: 5, window: "1h" } });
    expect(formFromFilters(filters).sortKey).toBe("");
    expect(formFromFilters(filters).changeWindow).toBe("1h");
  });
});

describe("routes", () => {
  it("disables fields per data route", () => {
    expect(fieldAvailability("pools").vsClosePct).toMatch(/stocks/);
    expect(fieldAvailability("pools").ageHours).toBeNull();
    expect(fieldAvailability("sector").pressure).toMatch(/sector/);
    expect(fieldAvailability("stocks").fdvUsd).toMatch(/stocks/);
    expect(fieldAvailability("stocks").vsClosePct).toBeNull();
  });

  it("offers only supported sorts", () => {
    expect(sortOptions("stocks")).toEqual(["volume", "liquidity", "vs_close"]);
    expect(sortOptions("pools")).not.toContain("trending");
    expect(sortOptions("sector")).not.toContain("pressure");
  });

  it("parses hours and days", () => {
    expect(parseHours("6")).toBe(6);
    expect(parseHours("6h")).toBe(6);
    expect(parseHours("2d")).toBe(48);
    expect(parseHours("1 week")).toBe(168);
    expect(parseHours("")).toBeUndefined();
    expect(parseHours("x")).toBeNaN();
  });
});

describe("presets", () => {
  it("are valid as written, distinct, and fill the form cleanly", () => {
    const keys = new Set<string>();
    for (const p of SCREENER_PRESETS) {
      const again = validateFilters(JSON.parse(encodeFilters(p.filters)));
      expect(again.issues, p.id).toEqual([]);
      expect(again.filters, p.id).toEqual(p.filters);
      expect(filtersFromForm(formFromFilters(p.filters)).filters, p.id).toEqual(p.filters);
      keys.add(canonicalKey(p.filters));
    }
    expect(keys.size).toBe(SCREENER_PRESETS.length);
  });

  it("are recognised from their filters", () => {
    expect(matchingPreset(SCREENER_PRESETS[1].filters)?.id).toBe("ai-up");
    expect(matchingPreset(validateFilters({}).filters)).toBeNull();
  });
});

describe("resortFilters", () => {
  const base = validateFilters({ liquidityUsd: { min: 50_000 } }).filters;

  it("sorts a new column highest first and flips the active one", () => {
    const byLiq = resortFilters(base, "liquidity")!;
    expect(byLiq.sort).toEqual({ key: "liquidity", dir: "desc" });
    expect(resortFilters(byLiq, "liquidity")!.sort).toEqual({ key: "liquidity", dir: "asc" });
    expect(byLiq.liquidityUsd).toEqual({ min: 50_000 });
  });

  it("keeps the change window of a change sort", () => {
    const f = validateFilters({ sort: { key: "change", dir: "desc", window: "1h" } }).filters;
    expect(resortFilters(f, "change")!.sort).toEqual({ key: "change", dir: "asc", window: "1h" });
  });

  it("returns null for sorts the route can't do", () => {
    const stocks = validateFilters({ universe: "stocks" }).filters;
    expect(resortFilters(stocks, "change")).toBeNull();
    expect(resortFilters(stocks, "safety")).toBeNull();
    expect(resortFilters(stocks, "vs_close")!.sort.key).toBe("vs_close");
  });
});
