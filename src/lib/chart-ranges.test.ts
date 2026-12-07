import { describe, expect, it } from "vitest";
import { chartTickLabel } from "./chart-ranges";

const t = (iso: string) => Date.parse(iso) / 1000;

describe("chartTickLabel", () => {
  it("labels times, days, months and years in UTC", () => {
    expect(chartTickLabel(t("2026-12-07T15:00:00Z"), 3)).toBe("15:00");
    expect(chartTickLabel(t("2026-12-07T06:05:09Z"), 4)).toBe("06:05:09");
    expect(chartTickLabel(t("2026-12-07T00:00:00Z"), 2)).toBe("7 Dec");
    expect(chartTickLabel(t("2026-12-01T00:00:00Z"), 1)).toBe("Dec");
    expect(chartTickLabel(t("2027-01-01T00:00:00Z"), 0)).toBe("2027");
  });
});
