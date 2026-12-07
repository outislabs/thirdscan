import { describe, expect, it } from "vitest";
import { contextColumn } from "./columns";
import { validateFilters } from "./schema";

const col = (raw: unknown) => contextColumn(validateFilters(raw).filters);

describe("contextColumn", () => {
  it("shows what the question filtered or sorted on", () => {
    expect(col({ universe: "stocks" })).toBe("vs_close");
    expect(col({ pressure: { side: "buy" } })).toBe("pressure");
    expect(col({ ageHours: { max: 24 } })).toBe("age");
    expect(col({ sort: { key: "newest" } })).toBe("age");
    expect(col({ fdvUsd: { max: 1e7 } })).toBe("fdv");
    expect(col({ sort: { key: "market_cap" } })).toBe("market_cap");
  });

  it("adds nothing when the standard columns cover it", () => {
    expect(col({})).toBeNull();
    expect(col({ priceChange: { min: 10 }, liquidityUsd: { min: 1e6 } })).toBeNull();
  });
});
