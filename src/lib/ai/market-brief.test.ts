import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import type { SignalRuns } from "@/lib/signals/stats";
import type { Signal } from "@/lib/signals/types";
import { buildBriefInput, type BriefInput } from "./brief-input";
import { BRIEF_SYSTEM_PROMPT, BriefRejectedError, checkBrief, generateMarketBrief, unsupportedNumbers } from "./market-brief";
import type { MessagesClient } from "./token-summary";

vi.mock("server-only", () => ({}));

const NOW = Date.parse("2026-12-04T15:00:00Z");
const LAST_CLOSE = Date.parse("2026-12-03T21:00:00Z"); // Thursday 4pm New York

const sector = (id: string, name: string, sharePct: number, prevSharePct: number | null) =>
  ({ id, name, color: "#fff", sharePct, prevSharePct, volume24hUsd: sharePct * 1e6 }) as never;

function runs(withBaseline = true): SignalRuns {
  return {
    fast: {
      finishedAt: null,
      status: "ok",
      stats: {
        trendingPools: 40, newPools1h: 5, newPools1hLarge: 1, newPoolMinLiquidityUsd: 50_000,
        newPoolLargeLiquidityUsd: 250_000, newPools1hCapped: false, whalePoolsScanned: 10, inserted: 3,
      },
    },
    slow: {
      finishedAt: null,
      status: "ok",
      stats: {
        tokensChecked: 15, avgSafety: 67.6, scoredTokens: 15, scores: {}, inserted: 0,
        safetyWatch: [{ address: "X", symbol: "BB84", name: "BB", imageUrl: null, score: 8, rating: "high", honeypot: false, reasons: ["Top 10 wallets hold 72.3% of supply"] }],
        stocks: {
          marketOpen: false,
          lastClose: LAST_CLOSE,
          movers: [{ address: "S", symbol: "STRCx", ticker: "STRC", assetName: "Strategy PP Variable", imageUrl: null, movePct: 11.8, liquidityUsd: 1e5 }],
        },
      },
    },
    sectors: {
      finishedAt: null,
      status: "ok",
      stats: {
        totalVolumeUsd: 296e6,
        baseline: withBaseline ? { takenAt: "2026-12-03T15:00:00Z", totalVolumeUsd: 320e6 } : null,
        sectors: [sector("memes", "Memes", 35.4, withBaseline ? 31.2 : null), sector("ai", "AI", 1.8, withBaseline ? 2.0 : null)],
        inserted: 0,
      },
    },
    budget: { finishedAt: null, status: null, stats: null },
  };
}

const signal = (over: Partial<Signal> = {}): Signal =>
  ({
    key: "k", type: "volume_spike", category: "tokens", severity: "high", direction: "up",
    subject: { kind: "pool", id: "p", label: "FIONA", tokenAddress: "F", imageUrl: null },
    text: "1h volume 3.5× its hourly average", detail: "", metric: { label: "x", value: 3.5, display: "3.5×", tone: "accent" },
    detectedAt: new Date(NOW - 5 * 60_000).toISOString(), link: "/token/F", ...over,
  }) as Signal;

function input(withBaseline = true): BriefInput {
  return buildBriefInput({
    runs: runs(withBaseline),
    counts24h: { total: 99, high: 5, medium: 20, low: 74, byType: {} },
    signals: [signal(), signal({ key: "n", type: "new_pool", severity: "low" })],
    now: NOW,
  });
}

describe("buildBriefInput", () => {
  it("formats every candidate stat from the runs", () => {
    const byId = Object.fromEntries(input().stats.map((s) => [s.id, s]));
    expect(byId.tracked_volume).toMatchObject({ value: "$296M", context: "−7.5% vs a day earlier" });
    expect(byId.top_sector).toMatchObject({ value: "Memes 35.4%", context: "+4.2 pts of share vs a day earlier" });
    expect(byId.sector_mover).toMatchObject({ value: "Memes +4.2 pts", tone: "up" });
    expect(byId.signals_24h).toMatchObject({ value: "99", context: "5 high priority, 20 medium" });
    expect(byId.new_pools_1h).toMatchObject({ value: "5", context: "with at least $50K liquidity; 1 above $250K" });
    expect(byId.avg_safety).toMatchObject({ value: "68/100", tone: "warn" });
    expect(byId.lowest_safety).toMatchObject({ value: "BB84 8/100", tone: "down" });
    expect(byId.top_stock_move).toMatchObject({ value: "STRCx +11.8%", context: "Strategy PP Variable token vs Thursday's close" });
  });

  it("leaves out share shifts without a baseline, and low new-pool signals", () => {
    const i = input(false);
    expect(i.stats.map((s) => s.id)).not.toContain("sector_mover");
    expect(i.stats.find((s) => s.id === "tracked_volume")?.context).toBe("across 2 sectors");
    expect(i.recentSignals).toEqual([
      { type: "volume_spike", severity: "high", sentence: "FIONA 1h volume 3.5× its hourly average", metric: "3.5×", ago: "5m" },
    ]);
    expect(i.stockMarket).toBe("closed");
  });
});

describe("checkBrief", () => {
  const i = input();
  const data = JSON.stringify(i, null, 2);
  const ok = (stats: unknown[], lead = "Memes gained 4.2 pts of volume share while total volume fell 7.5%.") =>
    checkBrief(JSON.stringify({ lead, stats }), i, data);

  it("keeps valid picks in order", () => {
    const out = ok([
      { id: "sector_mover", note: "Memes took share as volume cooled" },
      { id: "tracked_volume", note: "Less trading overall than yesterday" },
      { id: "top_stock_move", note: "Stock tokens move while Wall Street sleeps" },
    ]);
    expect(out.stats.map((s) => s.id)).toEqual(["sector_mover", "tracked_volume", "top_stock_move"]);
  });

  it("drops duplicates and unknown ids, then fills from the default order", () => {
    const out = ok([{ id: "sector_mover", note: "a" }, { id: "sector_mover", note: "b" }, { id: "nope", note: "c" }]);
    expect(out.stats.map((s) => s.id)).toEqual(["sector_mover", "top_stock_move", "lowest_safety"]);
    expect(out.stats[1].note).toBe("Strategy PP Variable token vs Thursday's close");
  });

  it("replaces a note with a made-up number by the stat's own context", () => {
    const out = ok([{ id: "signals_24h", note: "up 40% from yesterday" }]);
    expect(out.stats[0].note).toBe("5 high priority, 20 medium");
  });

  it.each([
    ["json", "not json"],
    ["empty", JSON.stringify({ lead: "  ", stats: [] })],
    ["too_long", JSON.stringify({ lead: "word ".repeat(80), stats: [] })],
    ["format", JSON.stringify({ lead: "**Memes** lead", stats: [] })],
    ["number", JSON.stringify({ lead: "Volume rose 12.3% today.", stats: [] })],
  ])("rejects %s", (reason, raw) => {
    const err = (() => {
      try {
        checkBrief(raw, i, data);
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(BriefRejectedError);
    expect((err as BriefRejectedError).reason).toBe(reason);
  });

  it("finds numbers that aren't in the data", () => {
    expect(unsupportedNumbers("Memes 35.4% and $296M, 1,234 trades", data)).toEqual(["1234"]);
  });
});

describe("generateMarketBrief", () => {
  const GOOD = JSON.stringify({
    lead: "Memes gained 4.2 pts of volume share while total volume fell 7.5%.",
    stats: [{ id: "sector_mover", note: "Memes took share" }, { id: "tracked_volume", note: "Volume cooled" }, { id: "signals_24h", note: "Busy day" }],
  });

  function fakeClient(response: Partial<Anthropic.Message>) {
    const create = vi.fn().mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: GOOD }], ...response });
    return { client: { messages: { create } as unknown as MessagesClient["messages"] }, create };
  }

  it("sends Haiku 5.5 with low effort, a JSON schema and the frozen prompt", async () => {
    const { client, create } = fakeClient({});
    const out = await generateMarketBrief(input(), client);
    expect(out.lead).toMatch(/^Memes gained/);
    const req = create.mock.calls[0][0];
    expect(req.model).toBe("claude-haiku-5-5");
    expect(req.output_config.effort).toBe("low");
    expect(req.output_config.format.type).toBe("json_schema");
    expect(req.output_config.format.schema.properties.stats.items.properties.id.enum).toContain("top_stock_move");
    expect(req.system).toBe(BRIEF_SYSTEM_PROMPT);
    expect(req.messages[0].content).toContain("<market_data>");
  });

  it.each([
    ["refusal", { stop_reason: "refusal" as const }],
    ["truncated", { stop_reason: "max_tokens" as const }],
    ["empty", { content: [] }],
  ])("rejects %s", async (reason, response) => {
    const err = await generateMarketBrief(input(), fakeClient(response).client).catch((e: unknown) => e);
    expect((err as BriefRejectedError).reason).toBe(reason);
  });

  it("propagates SDK errors", async () => {
    const create = vi.fn().mockRejectedValue(new Anthropic.RateLimitError(429, undefined, "rate limited", new Headers()));
    const err = await generateMarketBrief(input(), { messages: { create } as unknown as MessagesClient["messages"] }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Anthropic.RateLimitError);
  });
});
