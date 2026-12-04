import { describe, expect, it } from "vitest";
import { normalizeTrades } from "@/lib/coingecko/normalize";
import { duration, ordinal, pctSigned, ptsSigned, severityFor, signalKey, usdShort } from "./build";
import { pickBaselines } from "./baseline";
import { selectNew, type RecentSignal } from "./dedupe";
import { detectVolumeSpikes } from "./detectors/pools";
import { budgetCheckDue, dueGroups, fastIntervalMinutes, isDue, projectedShare } from "./schedule";
import { HOUR, MIN, NOW, pool } from "./test-fixtures";
import type { Signal } from "./types";

describe("severityFor", () => {
  it("climbs an ascending ladder and returns null below the trigger", () => {
    expect(severityFor(2.9, [3, 5, 10])).toBeNull();
    expect(severityFor(3, [3, 5, 10])).toBe("low");
    expect(severityFor(5, [3, 5, 10])).toBe("medium");
    expect(severityFor(12, [3, 5, 10])).toBe("high");
  });

  it("supports descending ladders (lower is worse)", () => {
    expect(severityFor(40, [40, 30, 20], true)).toBeNull();
    expect(severityFor(39, [40, 30, 20], true)).toBe("low");
    expect(severityFor(22, [40, 30, 20], true)).toBe("medium");
    expect(severityFor(19, [40, 30, 20], true)).toBe("high");
  });
});

describe("signalKey", () => {
  it("is stable within a cooldown window and changes with severity", () => {
    const a = signalKey("volume_spike", "P", "low", NOW);
    expect(signalKey("volume_spike", "P", "low", NOW + 1000)).toBe(a);
    expect(signalKey("volume_spike", "P", "high", NOW)).not.toBe(a);
    expect(signalKey("whale_trade", "TX", "low", NOW)).toBe("whale_trade:TX:once:low");
  });
});

describe("formats", () => {
  it("formats metrics the way the feed shows them", () => {
    expect(usdShort(412_345)).toBe("$412K");
    expect(usdShort(4_123_456)).toBe("$4.12M");
    expect(pctSigned(-4.8)).toBe("−4.8%");
    expect(pctSigned(1.94)).toBe("+1.9%");
    expect(ptsSigned(2.4)).toBe("+2.4 pts");
    expect(duration(40 * MIN)).toBe("40 min");
    expect(duration(2 * HOUR + 10 * MIN)).toBe("2h 10m");
    expect(duration(5 * HOUR + 2 * MIN)).toBe("5h");
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"]);
  });
});

describe("selectNew", () => {
  const spike = (volume1hUsd: number, address = "POOL1"): Signal =>
    detectVolumeSpikes([pool({ address, volume1hUsd })], NOW)[0];
  const recent = (over: Partial<RecentSignal> = {}): RecentSignal => ({
    type: "volume_spike",
    subjectId: "POOL1",
    severity: "low",
    detectedAt: NOW - 30 * MIN,
    ...over,
  });

  it("keeps the most severe signal per type and subject in a batch", () => {
    const out = selectNew([spike(30_000), spike(120_000), spike(30_000, "POOL2")], [], NOW);
    expect(out).toHaveLength(2);
    expect(out.find((s) => s.subject.id === "POOL1")!.severity).toBe("high");
  });

  it("suppresses repeats inside the cooldown, but not escalations", () => {
    expect(selectNew([spike(30_000)], [recent()], NOW)).toEqual([]);
    expect(selectNew([spike(70_000)], [recent()], NOW)).toHaveLength(1);
    expect(selectNew([spike(70_000)], [recent({ severity: "high" })], NOW)).toEqual([]);
  });

  it("allows the same story again after the cooldown", () => {
    expect(selectNew([spike(30_000)], [recent({ detectedAt: NOW - 3 * HOUR })], NOW)).toHaveLength(1);
  });

  it("treats once-only types as permanent", () => {
    const whale = { ...spike(30_000), type: "whale_trade" as const, subject: { ...spike(30_000).subject, id: "TX1" } };
    expect(selectNew([whale], [recent({ type: "whale_trade", subjectId: "TX1", detectedAt: NOW - 20 * HOUR })], NOW)).toEqual([]);
  });
});

describe("schedule and budget guard", () => {
  const dec = (day: number, hour = 0) => Date.UTC(2026, 11, day, hour);

  it("projects month-end usage from the pace so far", () => {
    // 31-day month; 10 days in, 100K used -> 310K -> 62%.
    expect(projectedShare({ usedThisMonth: 100_000, readAt: dec(11) })).toBeCloseTo(0.62);
    // The first day is projected as a full day, not extrapolated from minutes.
    expect(projectedShare({ usedThisMonth: 5_000, readAt: dec(1, 1) })).toBeCloseTo(0.31);
  });

  it("slows the fast group when over pace", () => {
    expect(fastIntervalMinutes(null)).toBe(10);
    expect(fastIntervalMinutes({ usedThisMonth: 100_000, readAt: dec(11) })).toBe(10);
    expect(fastIntervalMinutes({ usedThisMonth: 140_000, readAt: dec(11) })).toBe(15); // 86.8%
    expect(fastIntervalMinutes({ usedThisMonth: 150_000, readAt: dec(11) })).toBe(20); // 93%
  });

  it("decides which groups are due, with a minute of slack for cron jitter", () => {
    expect(isDue(null, 10, NOW)).toBe(true);
    expect(isDue(NOW - 9.5 * MIN, 10, NOW)).toBe(true);
    expect(isDue(NOW - 8 * MIN, 10, NOW)).toBe(false);
    expect(dueGroups({ fast: NOW - 10 * MIN, slow: NOW - 20 * MIN, sectors: null }, null, NOW)).toEqual(["fast", "sectors"]);
    const overPace = { usedThisMonth: 150_000, readAt: dec(11) };
    expect(dueGroups({ fast: NOW - 10 * MIN, slow: NOW, sectors: NOW }, overPace, NOW)).toEqual([]);
  });

  it("checks usage at most hourly", () => {
    expect(budgetCheckDue(null, NOW)).toBe(true);
    expect(budgetCheckDue({ usedThisMonth: 1, readAt: NOW - 30 * MIN }, NOW)).toBe(false);
    expect(budgetCheckDue({ usedThisMonth: 1, readAt: NOW - HOUR }, NOW)).toBe(true);
  });
});

describe("normalizeTrades", () => {
  it("parses trades, drops unusable rows and sorts newest first", () => {
    const attrs = (o: Record<string, unknown>) => ({
      type: "trade" as const,
      id: String(o.tx_hash),
      attributes: {
        block_timestamp: "2026-12-04T08:42:55Z",
        tx_hash: "A",
        tx_from_address: "W",
        kind: "buy",
        volume_in_usd: "11264.12",
        is_anomalous: false,
        ...o,
      } as never,
    });
    const rows = normalizeTrades({
      data: [
        attrs({ tx_hash: "A" }),
        attrs({ tx_hash: "B", block_timestamp: "2026-12-04T09:00:00Z", kind: "sell", is_anomalous: true }),
        attrs({ tx_hash: "C", volume_in_usd: null }),
        attrs({ tx_hash: "D", block_timestamp: "not a date" }),
      ],
    });
    expect(rows.map((r) => r.txHash)).toEqual(["B", "A"]);
    expect(rows[0]).toMatchObject({ kind: "sell", isAnomalous: true });
    expect(rows[1].volumeUsd).toBeCloseTo(11264.12);
  });
});

describe("pickBaselines", () => {
  const r = (subject: string, minutesAgo: number) => ({ subject, readAt: NOW - minutesAgo * MIN });
  const gaps = { minGapMinutes: 10, maxGapMinutes: 360 };

  it("prefers the oldest reading within the last hour", () => {
    const m = pickBaselines([r("A", 5), r("A", 15), r("A", 55), r("A", 120)], NOW, gaps);
    expect(m.get("A")!.readAt).toBe(NOW - 55 * MIN);
  });

  it("falls back to the newest older reading after a pause in runs", () => {
    const m = pickBaselines([r("B", 300), r("B", 90), r("B", 400)], NOW, gaps);
    expect(m.get("B")!.readAt).toBe(NOW - 90 * MIN);
  });

  it("ignores readings that are too new or too old", () => {
    expect(pickBaselines([r("C", 5), r("C", 400)], NOW, gaps).size).toBe(0);
  });

  it("widens the preferred window when the minimum gap is longer", () => {
    const m = pickBaselines([r("D", 20), r("D", 80)], NOW, { minGapMinutes: 90, maxGapMinutes: 360 });
    expect(m.size).toBe(0);
  });
});
