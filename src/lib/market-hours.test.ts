import { describe, expect, it } from "vitest";
import { formatEt, usMarketStatus } from "./market-hours";

const at = (iso: string) => Date.parse(iso);
const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

describe("usMarketStatus", () => {
  it("is open during the regular session (winter, UTC-5)", () => {
    const s = usMarketStatus(at("2026-12-02T15:00:00Z")); // Wed 10:00 ET
    expect(s.isOpen).toBe(true);
    expect(s.closedReason).toBeNull();
    expect(iso(s.closesAt)).toBe("2026-12-02T21:00:00.000Z");
    expect(iso(s.lastClose)).toBe("2026-12-01T21:00:00.000Z");
    expect(iso(s.nextOpen)).toBe("2026-12-03T14:30:00.000Z");
  });

  it("is open during the regular session (summer, UTC-4)", () => {
    const s = usMarketStatus(at("2026-07-15T13:30:00Z")); // Wed 9:30 ET exactly
    expect(s.isOpen).toBe(true);
    expect(iso(s.closesAt)).toBe("2026-07-15T20:00:00.000Z");
  });

  it("handles the daylight saving switches", () => {
    // DST starts Sun Mar 8 2026: Monday opens at 13:30 UTC.
    expect(usMarketStatus(at("2026-03-09T13:29:00Z")).isOpen).toBe(false);
    expect(usMarketStatus(at("2026-03-09T13:30:00Z")).isOpen).toBe(true);
    // DST ends Sun Nov 1 2026: Monday opens at 14:30 UTC.
    expect(usMarketStatus(at("2026-11-02T13:45:00Z")).isOpen).toBe(false);
    expect(usMarketStatus(at("2026-11-02T14:30:00Z")).isOpen).toBe(true);
  });

  it("is closed before the open and after the close", () => {
    const before = usMarketStatus(at("2026-12-03T03:40:00Z")); // Wed 22:40 ET
    expect(before).toMatchObject({ isOpen: false, closedReason: "after_close" });
    expect(iso(before.lastClose)).toBe("2026-12-02T21:00:00.000Z");
    expect(iso(before.nextOpen)).toBe("2026-12-03T14:30:00.000Z");

    const early = usMarketStatus(at("2026-12-03T12:00:00Z")); // Thu 7:00 ET
    expect(early).toMatchObject({ isOpen: false, closedReason: "before_open" });
    expect(usMarketStatus(at("2026-12-02T21:00:00Z")).isOpen).toBe(false); // 16:00 sharp
  });

  it("is closed at weekends, comparing against Friday's close", () => {
    const s = usMarketStatus(at("2026-12-05T18:00:00Z")); // Sat
    expect(s).toMatchObject({ isOpen: false, closedReason: "weekend" });
    expect(iso(s.lastClose)).toBe("2026-12-04T21:00:00.000Z");
    expect(iso(s.nextOpen)).toBe("2026-12-07T14:30:00.000Z");
  });

  it("is closed on holidays and skips them for the next open", () => {
    const s = usMarketStatus(at("2026-04-03T15:00:00Z")); // Good Friday
    expect(s).toMatchObject({ isOpen: false, closedReason: "holiday", holiday: "Good Friday" });
    expect(iso(s.lastClose)).toBe("2026-04-02T20:00:00.000Z");
    expect(iso(s.nextOpen)).toBe("2026-04-06T13:30:00.000Z");

    const xmasEve = usMarketStatus(at("2026-12-24T23:00:00Z")); // after the early close
    expect(iso(xmasEve.nextOpen)).toBe("2026-12-28T14:30:00.000Z"); // skips Christmas + weekend
  });

  it("closes at 13:00 ET on early-close days", () => {
    const open = usMarketStatus(at("2026-11-27T17:59:00Z")); // Fri 12:59 ET
    expect(open).toMatchObject({ isOpen: true, earlyClose: true });
    expect(iso(open.closesAt)).toBe("2026-11-27T18:00:00.000Z");

    const closed = usMarketStatus(at("2026-11-27T18:30:00Z")); // 13:30 ET
    expect(closed).toMatchObject({ isOpen: false, closedReason: "after_close" });
    expect(iso(closed.lastClose)).toBe("2026-11-27T18:00:00.000Z");
  });
});

describe("formatEt", () => {
  it("formats in New York time", () => {
    expect(formatEt(at("2026-12-02T21:00:00Z"))).toBe("Wed, Dec 2, 4:00 PM ET");
  });
});
