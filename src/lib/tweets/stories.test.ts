import { describe, expect, it } from "vitest";
import type { SignalRuns } from "@/lib/signals/stats";
import type { Signal } from "@/lib/signals/types";
import { bodyProblems, siteLink, tweetLength, withLink } from "./compose";
import {
  buildStories,
  instantSignals,
  marketPulseStory,
  pickStories,
  safetyFlagStory,
  sectorRotationStory,
  signalStory,
  stockMoveStory,
  type StorySource,
} from "./stories";
import type { TweetStory } from "./types";

const NOW = Date.parse("2026-12-04T15:00:00Z");
const LAST_CLOSE = Date.parse("2026-12-03T21:00:00Z"); // Thursday 4pm New York
const MIN = 60_000;
const HOUR = 60 * MIN;

const sector = (id: string, name: string, sharePct: number, prevSharePct: number | null) =>
  ({ id, name, color: "#fff", sharePct, prevSharePct, volume24hUsd: sharePct * 1e6 }) as never;

function runs({ baseline = true, marketOpen = false, score = 8 as number | null, honeypot = false } = {}): SignalRuns {
  return {
    fast: { finishedAt: null, status: "ok", stats: null },
    slow: {
      finishedAt: null,
      status: "ok",
      stats: {
        tokensChecked: 15, avgSafety: 67.6, scoredTokens: 15, scores: {}, inserted: 0,
        safetyWatch: [
          { address: "BBmint", symbol: "BB84", name: "BB", imageUrl: null, score, rating: "high", honeypot, reasons: ["Top 10 wallets hold 72.3% of supply."] },
        ],
        stocks: {
          marketOpen,
          lastClose: LAST_CLOSE,
          movers: [{ address: "STRCmint", symbol: "STRCx", ticker: "STRC", assetName: "Strategy PP Variable", imageUrl: null, movePct: 11.8, liquidityUsd: 1e5 }],
        },
      },
    },
    sectors: {
      finishedAt: null,
      status: "ok",
      stats: {
        totalVolumeUsd: 296e6,
        baseline: baseline ? { takenAt: "2026-12-03T15:00:00Z", totalVolumeUsd: 320e6 } : null,
        sectors: [sector("memes", "Memes", 35.4, baseline ? 31.2 : null), sector("ai", "AI", 1.8, baseline ? 2.0 : null)],
        inserted: 0,
      },
    },
    budget: { finishedAt: null, status: null, stats: null },
  };
}

const signal = (over: Partial<Signal> = {}): Signal =>
  ({
    key: "volume_spike:p:1:high", type: "volume_spike", category: "tokens", severity: "high", direction: "up",
    subject: { kind: "pool", id: "p", label: "FIONA", tokenAddress: "Fmint", imageUrl: null },
    text: "1h volume 12× its hourly average", detail: "$412K in the last hour · price +18.4% · Raydium",
    metric: { label: "x", value: 12, display: "12×", tone: "accent" },
    detectedAt: new Date(NOW - 5 * MIN).toISOString(), link: "/token/Fmint", ...over,
  }) as Signal;

const source = (over: Partial<StorySource> = {}): StorySource => ({
  runs: runs(),
  counts24h: { total: 1204, high: 37, medium: 410, low: 757, byType: {} },
  signals: [signal()],
  now: NOW,
  ...over,
});

/** Every template is a valid tweet once its link is added. */
function expectPostable(s: TweetStory | null) {
  expect(s).not.toBeNull();
  expect(bodyProblems(s!.template, s!.facts.join("\n"))).toEqual([]);
  expect(tweetLength(withLink(s!.template, siteLink(s!.path)))).toBeLessThanOrEqual(280);
}

describe("stories", () => {
  it("market pulse: volume, change, top sector and signal counts", () => {
    const s = marketPulseStory(source());
    expectPostable(s);
    expect(s!.template).toBe(
      "Solana in the last 24h:\n\nTracked DEX volume: $296M (−7.5% vs a day earlier)\nMemes leads with 35.4% of volume\n1,204 signals, 37 high priority",
    );
    expect(s!.path).toBe("/pulse");
  });

  it("sector rotation: the biggest share shift, only with a baseline", () => {
    const s = sectorRotationStory(source());
    expectPostable(s);
    expect(s!.template).toBe("Rotation on Solana: Memes went from 31.2% to 35.4% of tracked DEX volume in a day (up 4.2 pts).");
    expect(s!.subjectKey).toBe("sector:memes");
    expect(sectorRotationStory(source({ runs: runs({ baseline: false }) }))).toBeNull();
  });

  it("stock move: only while the US market is closed", () => {
    const s = stockMoveStory(source());
    expectPostable(s);
    expect(s!.template).toContain("$STRCx");
    expect(s!.template).toContain("11.8% above Thursday's close");
    expect(stockMoveStory(source({ runs: runs({ marketOpen: true }) }))).toBeNull();
  });

  it("safety flag: low scores and honeypots, framed as Thirdscan's checks", () => {
    const s = safetyFlagStory(source());
    expectPostable(s);
    expect(s!.template).toBe(
      "$BB84 is trending on Solana with a safety score of 8/100 on Thirdscan's checks.\n\nFlagged: Top 10 wallets hold 72.3% of supply.",
    );
    expect(safetyFlagStory(source({ runs: runs({ score: 65 }) }))).toBeNull();
    expect(safetyFlagStory(source({ runs: runs({ score: null, honeypot: true }) }))!.template).toContain("possible honeypot");
  });

  it("signal: lead, sentence and context, without wallet addresses", () => {
    const s = signalStory(signal({ type: "whale_trade", text: "single buy of $612K on Meteora", detail: "Wallet 7xKp…Q2mN · 3.1% of pool liquidity" }));
    expectPostable(s);
    expect(s!.template).toBe("Whale buy on Solana\n\n$FIONA single buy of $612K on Meteora\n3.1% of pool liquidity");
    expect(s!.subjectKey).toBe("token:Fmint");
    expect(s!.signalKey).toBe("volume_spike:p:1:high");
  });

  it("signal: drops context to fit", () => {
    const s = signalStory(signal({ detail: Array.from({ length: 3 }, (_, i) => `context ${i} ${"x".repeat(50)}`).join(" · ") }));
    expectPostable(s);
  });

  it("buildStories: one per kind the data supports", () => {
    expect(buildStories(source()).map((s) => s.kind).sort()).toEqual(["market_pulse", "safety_flag", "sector_rotation", "signal", "stock_move"]);
    // An old signal isn't a story for this batch.
    expect(buildStories(source({ signals: [signal({ detectedAt: new Date(NOW - 3 * HOUR).toISOString() })] })).map((s) => s.kind)).not.toContain("signal");
  });
});

describe("instantSignals", () => {
  it("keeps recent high-priority signals of the instant types", () => {
    const keep = signal();
    const out = instantSignals(
      [
        keep,
        signal({ key: "m", severity: "medium" }),
        signal({ key: "r", type: "risk" }),
        signal({ key: "old", detectedAt: new Date(NOW - 45 * MIN).toISOString() }),
      ],
      NOW,
    );
    expect(out).toEqual([keep]);
  });
});

describe("pickStories", () => {
  const stories = buildStories(source());

  it("skips subjects drafted inside the cooldown", () => {
    const out = pickStories(stories, [{ kind: "sector_rotation", subjectKey: "sector:memes", createdAt: NOW - HOUR }], NOW, 5);
    expect(out.map((s) => s.kind)).not.toContain("sector_rotation");
    const later = pickStories(stories, [{ kind: "sector_rotation", subjectKey: "sector:memes", createdAt: NOW - 13 * HOUR }], NOW, 5);
    expect(later.map((s) => s.kind)).toContain("sector_rotation");
  });

  it("rotates: kinds drafted least recently come first", () => {
    const recent = [
      { kind: "signal" as const, subjectKey: "token:other", createdAt: NOW - 30 * HOUR },
      { kind: "stock_move" as const, subjectKey: "token:other2", createdAt: NOW - 20 * HOUR },
    ];
    const out = pickStories(stories, recent, NOW, 3);
    expect(out.map((s) => s.kind)).not.toContain("stock_move");
    expect(out).toHaveLength(3);
  });

  it("one draft per subject in a batch", () => {
    const sameToken = signalStory(signal({ subject: { kind: "pool", id: "p", label: "BB84", tokenAddress: "BBmint", imageUrl: null } }))!;
    const out = pickStories([sameToken, safetyFlagStory(source())!], [], NOW, 3);
    expect(out).toHaveLength(1);
  });
});
