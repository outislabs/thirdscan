import { formatAge } from "@/lib/format";
import { ratingForScore } from "@/lib/safety";
import type { SignalCounts } from "@/lib/signals/store";
import type { SignalRuns } from "@/lib/signals/stats";
import { signalSentence, type Signal } from "@/lib/signals/types";
import { cleanText } from "./summary-input";

/**
 * Facts for the AI market brief, built from the signal engine's latest runs
 * (Supabase only, no CoinGecko calls). Every number is formatted here; the
 * model writes the lead and picks which three stats to show, but the values
 * on screen always come from this list, never from the model.
 */

export const BRIEF_STAT_IDS = [
  "tracked_volume",
  "top_sector",
  "sector_mover",
  "signals_24h",
  "new_pools_1h",
  "avg_safety",
  "lowest_safety",
  "top_stock_move",
] as const;
export type BriefStatId = (typeof BRIEF_STAT_IDS)[number];

export interface BriefStat {
  id: BriefStatId;
  label: string;
  value: string;
  /** Plain context for the value, used as the note if the model's is rejected. */
  context: string;
  tone: "up" | "down" | "warn" | "neutral";
}

export interface BriefInput {
  stats: BriefStat[];
  /** Newest notable signals, as sentences. */
  recentSignals: { type: string; severity: string; sentence: string; metric: string; ago: string }[];
  stockMarket: "open" | "closed" | "unknown";
}

export interface BriefSource {
  runs: SignalRuns;
  counts24h: SignalCounts;
  signals: Signal[];
  now: number;
}

/** Same style as the KPI tiles ($296M, not $295.81M). */
const usdFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumSignificantDigits: 3 });
const formatUsdCompact = (n: number) => usdFormat.format(n);
const pct = (n: number, digits = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}%`;
const pts = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)} pts`;
const MAX_FIELD = 60;
const RECENT_SIGNALS = 12;

export function buildBriefInput({ runs, counts24h, signals, now }: BriefSource): BriefInput {
  const stats: BriefStat[] = [];
  const sectors = runs.sectors.stats;
  const fast = runs.fast.stats;
  const slow = runs.slow.stats;

  if (sectors && sectors.totalVolumeUsd > 0) {
    stats.push({
      id: "tracked_volume",
      label: "Tracked DEX volume · 24h",
      value: formatUsdCompact(sectors.totalVolumeUsd),
      context:
        sectors.baseline && sectors.baseline.totalVolumeUsd > 0
          ? `${pct(((sectors.totalVolumeUsd - sectors.baseline.totalVolumeUsd) / sectors.baseline.totalVolumeUsd) * 100)} vs a day earlier`
          : `across ${sectors.sectors.length} sectors`,
      tone: "neutral",
    });
    const ranked = [...sectors.sectors].sort((a, b) => b.sharePct - a.sharePct);
    const top = ranked[0];
    if (top) {
      const change = top.prevSharePct === null ? null : top.sharePct - top.prevSharePct;
      stats.push({
        id: "top_sector",
        label: "Largest sector",
        value: `${top.name} ${top.sharePct.toFixed(1)}%`,
        context: change === null ? "share of tracked volume" : `${pts(change)} of share vs a day earlier`,
        tone: "neutral",
      });
    }
    const moved = sectors.sectors
      .filter((s) => s.prevSharePct !== null)
      .map((s) => ({ s, change: s.sharePct - s.prevSharePct! }))
      .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))[0];
    if (moved && Math.abs(moved.change) >= 0.1) {
      stats.push({
        id: "sector_mover",
        label: "Biggest share shift",
        value: `${moved.s.name} ${pts(moved.change)}`,
        context: `now ${moved.s.sharePct.toFixed(1)}% of tracked volume`,
        tone: moved.change > 0 ? "up" : "down",
      });
    }
  }

  stats.push({
    id: "signals_24h",
    label: "Signals · 24h",
    value: counts24h.total.toLocaleString("en-US"),
    context: `${counts24h.high} high priority, ${counts24h.medium} medium`,
    tone: "neutral",
  });

  if (fast) {
    stats.push({
      id: "new_pools_1h",
      label: "New pools · 1h",
      value: `${fast.newPools1h}${fast.newPools1hCapped ? "+" : ""}`,
      context: `with at least ${formatUsdCompact(fast.newPoolMinLiquidityUsd)} liquidity; ${fast.newPools1hLarge} above ${formatUsdCompact(fast.newPoolLargeLiquidityUsd)}`,
      tone: "neutral",
    });
  }

  if (slow?.avgSafety != null) {
    const rating = ratingForScore(Math.round(slow.avgSafety));
    stats.push({
      id: "avg_safety",
      label: "Avg safety · trending",
      value: `${Math.round(slow.avgSafety)}/100`,
      context: `${rating === "lower" ? "lower-risk" : rating === "caution" ? "caution" : "high-risk"} band, ${slow.scoredTokens} tokens scored`,
      tone: rating === "lower" ? "up" : rating === "caution" ? "warn" : "down",
    });
  }
  const lowest = slow?.safetyWatch.find((t) => t.score !== null);
  if (lowest && lowest.score !== null) {
    stats.push({
      id: "lowest_safety",
      label: "Lowest safety · trending",
      value: `${cleanText(lowest.symbol, MAX_FIELD) ?? "?"} ${lowest.score}/100`,
      context: cleanText(lowest.honeypot ? "flagged as a honeypot" : (lowest.reasons[0] ?? "failed several checks"), 120) ?? "",
      tone: "down",
    });
  }

  const stocks = slow?.stocks;
  const mover = stocks && !stocks.marketOpen ? stocks.movers[0] : undefined;
  if (stocks && mover) {
    const day = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "America/New_York" }).format(stocks.lastClose);
    stats.push({
      id: "top_stock_move",
      label: "Biggest off-hours move",
      value: `${cleanText(mover.symbol, MAX_FIELD) ?? "?"} ${pct(mover.movePct)}`,
      context: `${cleanText(mover.assetName, MAX_FIELD) ?? mover.ticker} token vs ${day}'s close`,
      tone: mover.movePct > 0 ? "up" : "down",
    });
  }

  const recentSignals = signals
    .filter((s) => s.severity !== "low" || s.type !== "new_pool")
    .slice(0, RECENT_SIGNALS)
    .map((s) => ({
      type: s.type,
      severity: s.severity,
      sentence: cleanText(signalSentence(s), 200) ?? "",
      metric: s.metric.display,
      ago: formatAge(s.detectedAt, now),
    }));

  return {
    stats,
    recentSignals,
    stockMarket: stocks ? (stocks.marketOpen ? "open" : "closed") : "unknown",
  };
}

/** Fallback order when the model's picks can't be used. */
export const DEFAULT_STAT_ORDER: BriefStatId[] = [
  "sector_mover",
  "top_stock_move",
  "lowest_safety",
  "top_sector",
  "tracked_volume",
  "signals_24h",
  "avg_safety",
  "new_pools_1h",
];
