import { describe, expect, it } from "vitest";
import { updatedLabel } from "./format";

describe("updatedLabel", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");

  it("says just now for fresh or slightly future timestamps", () => {
    expect(updatedLabel("2026-12-07T12:00:05Z", now)).toBe("Updated just now");
    expect(updatedLabel("2026-12-07T11:59:30Z", now)).toBe("Updated just now");
  });

  it("gives the age otherwise", () => {
    expect(updatedLabel("2026-12-07T11:55:00Z", now)).toBe("Updated 5m ago");
    expect(updatedLabel("2026-12-07T09:00:00Z", now)).toBe("Updated 3h ago");
    expect(updatedLabel(null, now)).toBe("Updated recently");
  });
});
