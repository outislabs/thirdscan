import { describe, expect, it } from "vitest";
import {
  assignSectors,
  estimateSnapshots,
  buildSectorOverview,
  capWeightedChange,
  rotationSeries,
  shareChange,
  snapshotFromOverview,
  topOwnedAddresses,
  type SectorId,
  type SectorMember,
  type SectorSnapshot,
  type TokenActivity,
} from "./sectors";

const m = (address: string, cap: number | null = null, c24: number | null = null, c7: number | null = null): SectorMember => ({
  address, coinId: null, marketCapUsd: cap, change24hPct: c24, change7dPct: c7,
});
const act = (symbol: string, volume: number): TokenActivity => ({ symbol, name: symbol, imageUrl: null, volume24hUsd: volume, liquidityUsd: 1 });

const empty: Record<SectorId, SectorMember[]> = { stocks: [], rwa: [], depin: [], ai: [], memes: [], defi: [] };

describe("assignSectors", () => {
  it("gives a token in several sectors to the first in priority order", () => {
    const owner = assignSectors({ ...empty, ai: [m("RENDER")], depin: [m("RENDER")], rwa: [m("NVDAx")], stocks: [m("NVDAx")] });
    expect(owner.get("RENDER")).toBe("depin");
    expect(owner.get("NVDAx")).toBe("stocks");
  });
});

describe("capWeightedChange", () => {
  it("weights by market cap and skips members without data", () => {
    const members = [m("A", 300, 10), m("B", 100, -10), m("C", null, 50), m("D", 100, null)];
    expect(capWeightedChange(members, (x) => x.change24hPct)).toBeCloseTo(5);
  });
  it("is null when nothing has data", () => {
    expect(capWeightedChange([m("A")], (x) => x.change24hPct)).toBeNull();
  });
});

describe("buildSectorOverview", () => {
  const members = {
    ...empty,
    stocks: [m("NVDAx", 100, 1, 2)],
    rwa: [m("NVDAx", 100, 1, 2), m("GOLD", 100, 3, 4)], // NVDAx counted under stocks
    ai: [m("CLAUDIA"), m("CLAUDIA")], // duplicate across AI categories
    memes: [m("TRUMP", 1000, -2, 10), ...["A", "B", "C", "D", "E", "F"].map((x) => m(x))],
    defi: [m("JUP", 500, 4, -1)],
  };
  const activity = new Map<string, TokenActivity>([
    ["NVDAx", act("NVDAx", 50)],
    ["GOLD", act("GLDx", 10)],
    ["CLAUDIA", act("CLAUDIA", 20)],
    ["TRUMP", act("TRUMP", 70)],
    ["A", act("A", 6)], ["B", act("B", 5)], ["C", act("C", 4)], ["D", act("D", 3)], ["E", act("E", 2)], ["F", act("F", 0)],
    ["JUP", act("JUP", 30)],
  ]);
  const o = buildSectorOverview(members, activity);
  const by = Object.fromEntries(o.sectors.map((s) => [s.id, s]));

  it("sums Solana volume per sector without double counting", () => {
    expect(by.stocks.volume24hUsd).toBe(50);
    expect(by.rwa.volume24hUsd).toBe(10);
    expect(by.ai.volume24hUsd).toBe(20);
    expect(by.ai.tokenCount).toBe(1);
    expect(by.memes.volume24hUsd).toBe(90);
    expect(o.totalVolume24hUsd).toBe(200);
  });

  it("computes shares that add up to 100%", () => {
    expect(by.memes.sharePct).toBeCloseTo(45);
    expect(o.sectors.reduce((s, x) => s + x.sharePct, 0)).toBeCloseTo(100);
    expect(by.depin.sharePct).toBe(0);
  });

  it("lists the top 5 by volume, skipping zero-volume tokens", () => {
    expect(by.memes.topTokens.map((t) => t.symbol)).toEqual(["TRUMP", "A", "B", "C", "D"]);
    expect(by.memes.topTokens[0]).toMatchObject({ address: "TRUMP", change24hPct: -2 });
  });

  it("uses cap-weighted changes", () => {
    expect(by.defi.change24hPct).toBe(4);
    expect(by.memes.change7dPct).toBe(10);
    expect(by.ai.change24hPct).toBeNull();
  });
});

describe("snapshots and rotation", () => {
  const snap = (day: string, memes: number, estimated = false): SectorSnapshot => ({
    day, takenAt: `${day}T00:05:00Z`, estimated, totalVolumeUsd: 100,
    sectors: { memes: { volumeUsd: memes, sharePct: memes }, defi: { volumeUsd: 100 - memes, sharePct: 100 - memes } },
  });

  it("builds a snapshot from an overview", () => {
    const o = buildSectorOverview({ ...empty, memes: [m("T")] }, new Map([["T", act("T", 5)]]));
    const s = snapshotFromOverview(o, Date.parse("2026-12-04T00:05:00Z"));
    expect(s).toMatchObject({ day: "2026-12-04", estimated: false, totalVolumeUsd: 5 });
    expect(s.sectors.memes).toEqual({ volumeUsd: 5, sharePct: 100 });
  });

  it("orders by day and prefers live snapshots over estimates", () => {
    const series = rotationSeries([snap("2026-12-03", 40), snap("2026-12-01", 30, true), snap("2026-12-03", 35, true)]);
    expect(series.map((s) => [s.day, s.estimated])).toEqual([["2026-12-01", true], ["2026-12-03", false]]);
  });

  it("reports share change against 7 days earlier, or null without that day", () => {
    const series = rotationSeries([snap("2026-11-27", 30), snap("2026-12-04", 45)]);
    expect(shareChange(series, "memes")).toBe(15);
    expect(shareChange(series, "defi")).toBe(-15);
    expect(shareChange(series, "memes", 3)).toBeNull();
  });

  it("doesn't compare a live share with an estimate", () => {
    const mixed = rotationSeries([snap("2026-11-27", 30, true), snap("2026-12-04", 45)]);
    expect(shareChange(mixed, "memes")).toBeNull();
    const estimates = rotationSeries([snap("2026-11-27", 30, true), snap("2026-12-04", 45, true)]);
    expect(shareChange(estimates, "memes")).toBe(15);
  });
});

describe("estimateSnapshots", () => {
  const ts = (day: string) => Date.parse(`${day}T00:00:00Z`) / 1000;
  const c = (day: string, vol: number): [number, number, number, number, number, number] => [ts(day), 1, 1, 1, 1, vol];

  it("sums candles per sector and stores day X under X+1, excluding today", () => {
    const snaps = estimateSnapshots(
      {
        memes: [[c("2026-12-02", 30), c("2026-12-03", 10)], [c("2026-12-02", 10)]],
        defi: [[c("2026-12-02", 60), c("2026-12-03", 30), c("2026-12-04", 999)]],
      },
      "2026-12-04",
      30,
      "2026-12-04T12:00:00Z",
    );
    // 12-02 candles -> snapshot 12-03; 12-03 candles would be 12-04 (today) and are left out.
    expect(snaps.map((s) => s.day)).toEqual(["2026-12-03"]);
    expect(snaps[0]).toMatchObject({ estimated: true, totalVolumeUsd: 100 });
    expect(snaps[0].sectors.memes).toEqual({ volumeUsd: 40, sharePct: 40 });
    expect(snaps[0].sectors.defi).toEqual({ volumeUsd: 60, sharePct: 60 });
    expect(snaps[0].sectors.ai).toEqual({ volumeUsd: 0, sharePct: 0 });
  });

  it("keeps only the requested window", () => {
    const snaps = estimateSnapshots(
      { memes: [[c("2026-11-01", 5), c("2026-11-30", 5), c("2026-12-01", 5)]] },
      "2026-12-04",
      3,
      "x",
    );
    expect(snaps.map((s) => s.day)).toEqual(["2026-12-01", "2026-12-02"]);
  });

  it("topOwnedAddresses ranks each sector's own tokens by volume", () => {
    const m = (address: string) => ({ address, coinId: null, marketCapUsd: null, change24hPct: null, change7dPct: null });
    const members = { stocks: [], rwa: [], depin: [], ai: [m("a"), m("b")], memes: [m("b"), m("c"), m("d"), m("e")], defi: [] };
    const act = (v: number) => ({ symbol: "x", name: "x", imageUrl: null, volume24hUsd: v, liquidityUsd: null });
    const activity = new Map([["a", act(1)], ["b", act(50)], ["c", act(5)], ["d", act(9)], ["e", act(0)]]);
    const top = topOwnedAddresses(members, activity, 2);
    expect(top.ai).toEqual(["b", "a"]);
    expect(top.memes).toEqual(["d", "c"]);
    expect(top.defi).toEqual([]);
  });
});
