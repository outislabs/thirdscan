import type { SectorId } from "@/lib/sectors/sectors";
import type { Rating } from "@/lib/safety";

/**
 * What each detector run saves alongside its signals, for the Pulse page.
 * Pure types: the page reads these from storage and makes no CoinGecko calls.
 */

export interface FastStats {
  trendingPools: number;
  /** Pools created in the last hour with at least the new-pool liquidity floor (after sanity filters). */
  newPools1h: number;
  /** Of those, how many have at least the "medium" liquidity step. */
  newPools1hLarge: number;
  newPoolMinLiquidityUsd: number;
  newPoolLargeLiquidityUsd: number;
  /** True when the count hit the page limit we fetch, so the real number may be higher. */
  newPools1hCapped: boolean;
  whalePoolsScanned: number;
  inserted: number;
}

export interface SafetyWatchItem {
  address: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  score: number | null;
  rating: Rating;
  honeypot: boolean;
  reasons: string[];
}

export interface OffHoursMover {
  address: string;
  symbol: string;
  ticker: string;
  assetName: string;
  imageUrl: string | null;
  /** Token price vs the stock's last close (closed market) or live price (open), %. */
  movePct: number;
  liquidityUsd: number | null;
}

export interface SlowStats {
  tokensChecked: number;
  /** Mean safety score of the trending tokens that had a score. */
  avgSafety: number | null;
  scoredTokens: number;
  /** Lowest scores first. */
  safetyWatch: SafetyWatchItem[];
  /** Safety score by token address, for signal detail lines. */
  scores: Record<string, number>;
  stocks: {
    marketOpen: boolean;
    /** Epoch ms of the last US close. */
    lastClose: number;
    /** Largest moves first. */
    movers: OffHoursMover[];
  } | null;
  inserted: number;
}

export interface SectorShareStat {
  id: SectorId;
  name: string;
  color: string;
  sharePct: number;
  /** Share in the baseline snapshot, when there is one. */
  prevSharePct: number | null;
  volume24hUsd: number;
}

export interface SectorStats {
  totalVolumeUsd: number;
  /** The live snapshot compared against (about a day old), if any. */
  baseline: { takenAt: string; totalVolumeUsd: number } | null;
  sectors: SectorShareStat[];
  inserted: number;
}

export interface BudgetStats {
  usedThisMonth: number;
  /** Epoch ms. */
  readAt: number;
  monthlyCredits: number | null;
}

export interface RunInfo<T> {
  /** ISO time of the last completed run. */
  finishedAt: string | null;
  status: "ok" | "error" | null;
  stats: T | null;
}

export interface SignalRuns {
  fast: RunInfo<FastStats>;
  slow: RunInfo<SlowStats>;
  sectors: RunInfo<SectorStats>;
  budget: RunInfo<BudgetStats>;
}
