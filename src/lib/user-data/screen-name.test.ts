import { describe, expect, it } from "vitest";
import { validateFilters } from "@/lib/query/schema";
import { defaultScreenName, screenSummary } from "./screen-name";
import { SCREEN_NAME_MAX } from "./validate";

describe("saved screen names", () => {
  const f = validateFilters({ sectors: ["ai"] }).filters;
  const none = validateFilters({}).filters;

  it("starts from the question for Ask, the filters for the Screener", () => {
    expect(defaultScreenName("ask", "AI tokens up today", f)).toBe("AI tokens up today");
    expect(defaultScreenName("screener", null, f)).toBe("sector = AI");
    expect(defaultScreenName("screener", null, none)).toBe("Busiest tokens");
  });

  it("fits the name limit and drops markup", () => {
    const long = defaultScreenName("ask", `<b>${"very ".repeat(30)}long</b>`, f);
    expect(long.length).toBeLessThanOrEqual(SCREEN_NAME_MAX);
    expect(long).not.toMatch(/[<>]/);
    expect(long.endsWith("…")).toBe(true);
  });

  it("summarises a saved screen", () => {
    expect(screenSummary({ kind: "ask", question: "Whales buying?", filters: f })).toBe("Whales buying?");
    expect(screenSummary({ kind: "screener", question: null, filters: f })).toBe("sector = AI");
  });
});
