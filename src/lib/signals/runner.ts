import "server-only";

import { unstable_rethrow } from "next/navigation";
import {
  getApiUsage,
  getPoolTrades,
  getRecentPoolsWithLiquidity,
  getTrendingPools,
  num,
  type PoolRow,
} from "@/lib/coingecko";
import { mapLimit } from "@/lib/map-limit";
import { DEFAULT_NETWORK, type NetworkId } from "@/lib/networks";
import { computeSafety } from "@/lib/safety";
import { loadSectorOverview } from "@/lib/sectors/load-sectors";
import { readSnapshots } from "@/lib/sectors/snapshot-store";
import { utcDay } from "@/lib/sectors/history";
import { loadStockRadar, loadStockRadarSnapshot } from "@/lib/stocks/load-radar";
import { loadSafetyInput, loadTokenInfo } from "@/lib/token-data";
import { pickBaselines } from "./baseline";
import { SIGNALS_CONFIG as C } from "./config";
import { selectNew } from "./dedupe";
import { detectHolderSurges, holderReadings, type HolderReading, type HolderSample } from "./detectors/holders";
import {
  detectLiquidityPulled,
  detectNewPools,
  detectPressure,
  detectVolumeSpikes,
  poolReadings,
  type PoolReading,
} from "./detectors/pools";
import { detectRisks, topReasons, type RiskSample } from "./detectors/risk";
import { detectSectorShifts } from "./detectors/sectors";
import { detectOffHoursMoves } from "./detectors/stocks";
import { detectWhaleTrades } from "./detectors/trades";
import { budgetCheckDue, dueGroups, intervalMinutes, type BudgetUsage, type DetectorGroup } from "./schedule";
import type { BudgetStats, FastStats, SectorStats, SignalRuns, SlowStats } from "./stats";
import {
  claimRun,
  finishRun,
  insertSignals,
  pruneStorage,
  readReadings,
  readRuns,
  recentForDedupe,
  writeReadings,
} from "./store";
import type { Signal, TokenLite } from "./types";
import { largeTradeRows, pruneLargeTrades, saveLargeTrades } from "@/lib/whales/store";
import { LARGE_TRADES_DAYS } from "@/lib/whales/types";

/**
 * Runs whichever detector groups are due. Triggered by the Supabase pg_cron
 * job (every 10 minutes) and, as a fallback, by the Pulse feed being viewed.
 * Each group takes its own lock in signal_runs, so overlapping triggers do
 * the work once.
 */

/** A run that hasn't finished in this long is assumed dead and its lock can be retaken. */
const LEASE_MS = 5 * 60_000;
const CONCURRENCY = 5;
const MIN = 60_000;
const HOUR = 60 * MIN;
/** De-duplicate against signals from the longest cooldown window (24h). */
const DEDUPE_WINDOW_MS = 24 * HOUR;
/** Megafilter pages to count new pools over (20 pools per page). */
const NEW_POOL_PAGES = 3;
const PAGE_SIZE = 20;

export type GroupOutcome = "ok" | "error" | "busy";
export interface RunReport {
  trigger: "cron" | "view" | "manual";
  ranAt: string;
  fastIntervalMinutes: number;
  groups: Partial<Record<DetectorGroup, GroupOutcome>>;
  errors: Partial<Record<DetectorGroup, string>>;
}

interface RunContext {
  network: NetworkId;
  now: number;
  runs: SignalRuns;
}

const settledValues = <T>(results: PromiseSettledResult<T>[]) =>
  results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));

/** Keep the first pool per address (trending pages can overlap). */
function uniquePools(pools: PoolRow[]): PoolRow[] {
  const seen = new Set<string>();
  return pools.filter((p) => (seen.has(p.address) ? false : (seen.add(p.address), true)));
}

async function loadTrending(network: NetworkId): Promise<PoolRow[]> {
  const pages = await Promise.allSettled(
    Array.from({ length: C.scope.trendingPages }, (_, i) => getTrendingPools(network, { page: i + 1 })),
  );
  const pools = uniquePools(settledValues(pages).flat());
  if (pools.length === 0) {
    const failed = pages.find((p) => p.status === "rejected");
    throw failed && failed.status === "rejected" ? failed.reason : new Error("No trending pools returned");
  }
  return pools;
}

/** Save the signals that aren't repeats; returns how many were new. */
async function saveSignals(candidates: Signal[], now: number): Promise<number> {
  if (candidates.length === 0) return 0;
  const recent = await recentForDedupe(now - DEDUPE_WINDOW_MS);
  const fresh = selectNew(candidates, recent, now);
  await insertSignals(fresh);
  return fresh.length;
}

// ---------- fast: trending pools, new pools, whale trades, liquidity ----------

async function runFast({ network, now, runs }: RunContext): Promise<FastStats> {
  const trending = await loadTrending(network);

  // New pools: up to 3 megafilter pages, stopping at the first short page.
  const newPools: PoolRow[] = [];
  let capped = false;
  for (let page = 1; page <= NEW_POOL_PAGES; page++) {
    const rows = await getRecentPoolsWithLiquidity(network, {
      minLiquidityUsd: C.newPool.minLiquidityUsd,
      maxAgeHours: 1,
      page,
    }).catch((err) => {
      unstable_rethrow(err);
      return null;
    });
    if (!rows) break;
    newPools.push(...rows);
    if (rows.length < PAGE_SIZE) break;
    capped = page === NEW_POOL_PAGES;
  }

  // Whale trades in the busiest trending pools since the last run.
  const whalePools = [...trending]
    .filter((p) => (p.volume1hUsd ?? 0) > 0)
    .sort((a, b) => (b.volume1hUsd ?? 0) - (a.volume1hUsd ?? 0))
    .slice(0, C.scope.whalePools);
  const lastFast = runs.fast.finishedAt ? Date.parse(runs.fast.finishedAt) : NaN;
  const since = Number.isFinite(lastFast)
    ? Math.max(lastFast, now - DEDUPE_WINDOW_MS)
    : now - C.whaleTrade.lookbackMinutes * MIN;
  const trades = await mapLimit(whalePools, CONCURRENCY, (p) => getPoolTrades(network, p.address, C.whaleTrade.minUsd));

  // Liquidity vs earlier readings of the same pools.
  const lp = C.liquidityPulled;
  const earlier = await readReadings(
    "pool",
    trending.map((p) => p.address),
    now - lp.maxGapMinutes * MIN,
    now - lp.minGapMinutes * MIN,
  );
  const baselines = pickBaselines(
    earlier.map((r) => ({ ...r, poolAddress: r.subject })),
    now,
    { minGapMinutes: lp.minGapMinutes, maxGapMinutes: lp.maxGapMinutes },
  );
  const previous = new Map<string, PoolReading>(
    [...baselines].map(([k, r]) => [
      k,
      {
        poolAddress: k,
        liquidityUsd: r.value,
        basePriceUsd: r.data.basePriceUsd ?? null,
        quotePriceUsd: r.data.quotePriceUsd ?? null,
        readAt: r.readAt,
      },
    ]),
  );

  const scores = runs.slow.stats?.scores ?? {};
  const ctx = { safetyByToken: new Map(Object.entries(scores)) };
  const newPoolSignals = detectNewPools(newPools, now);
  const candidates = [
    ...detectVolumeSpikes(trending, now, ctx),
    ...detectPressure(trending, now, ctx),
    ...newPoolSignals,
    ...whalePools.flatMap((p, i) => {
      const r = trades[i];
      return r.status === "fulfilled" ? detectWhaleTrades(p, r.value, since, now) : [];
    }),
    ...detectLiquidityPulled(trending, previous, now, ctx),
  ];

  await writeReadings(
    "pool",
    poolReadings(trending, now).map((r) => ({
      subject: r.poolAddress,
      readAt: r.readAt,
      value: r.liquidityUsd,
      data: { basePriceUsd: r.basePriceUsd, quotePriceUsd: r.quotePriceUsd },
    })),
  );
  const inserted = await saveSignals(candidates, now);
  // Every large trade fetched (not only the ones that became signals) feeds the whale pages.
  await saveLargeTrades(
    whalePools.flatMap((p, i) => {
      const r = trades[i];
      return r.status === "fulfilled" ? largeTradeRows(p, r.value, C.whaleTrade.minUsd) : [];
    }),
  );

  const large = C.newPool.severity[1];
  return {
    trendingPools: trending.length,
    newPools1h: newPoolSignals.length,
    newPools1hLarge: newPoolSignals.filter((s) => s.metric.value >= large).length,
    newPoolMinLiquidityUsd: C.newPool.minLiquidityUsd,
    newPoolLargeLiquidityUsd: large,
    newPools1hCapped: capped,
    whalePoolsScanned: settledValues(trades).length,
    inserted,
  };
}

// ---------- slow: safety + holders of trending tokens, stocks, pruning ----------

function trendingTokens(pools: PoolRow[], n: number): TokenLite[] {
  const out = new Map<string, TokenLite>();
  for (const p of pools) {
    const t = p.baseToken;
    if (!t || out.has(t.address)) continue;
    out.set(t.address, { address: t.address, symbol: t.symbol, name: t.name, imageUrl: t.imageUrl });
    if (out.size >= n) break;
  }
  return [...out.values()];
}

async function runSlow({ network, now }: RunContext): Promise<SlowStats> {
  const tokens = trendingTokens(await loadTrending(network), C.scope.riskTokens);

  const checked = settledValues(
    await mapLimit(tokens, CONCURRENCY, async (token) => {
      const input = await loadSafetyInput(network, token.address, now);
      // Same request loadSafetyInput just made: served from the fetch cache.
      const info = await loadTokenInfo(network, token.address).catch((err) => {
        unstable_rethrow(err);
        return null;
      });
      return {
        token,
        safety: computeSafety(input),
        holders: info?.holders?.count ?? null,
        top10Pct: num(info?.holders?.distribution_percentage?.top_10 ?? null),
      };
    }),
  );

  const risk: RiskSample[] = checked.map(({ token, safety }) => ({ token, safety }));
  const holderSamples: HolderSample[] = checked
    .filter((c) => c.holders !== null && c.holders > 0)
    .map((c) => ({ token: c.token, holders: c.holders!, top10Pct: c.top10Pct }));

  const hs = C.holderSurge;
  const earlier = await readReadings(
    "holders",
    holderSamples.map((s) => s.token.address),
    now - hs.maxGapMinutes * MIN,
    now - hs.minGapMinutes * MIN,
  );
  const previous = new Map<string, HolderReading>(
    [...pickBaselines(earlier, now, { minGapMinutes: hs.minGapMinutes, maxGapMinutes: hs.maxGapMinutes })].map(([k, r]) => [
      k,
      { tokenAddress: k, holders: r.value, top10Pct: r.data.top10Pct ?? null, readAt: r.readAt },
    ]),
  );

  // Stocks: off-hours moves. A radar failure shouldn't sink the safety checks.
  const radar = await loadStockRadar(network, now).catch((err) => {
    unstable_rethrow(err);
    console.error("[signals] stock radar failed:", err instanceof Error ? err.message : err);
    return null;
  });
  // Keep the radar snapshot Ask Thirdscan reads filled; its inputs were just warmed above.
  if (radar) {
    await loadStockRadarSnapshot(network).catch((err) => {
      unstable_rethrow(err);
      console.error("[signals] radar snapshot failed:", err instanceof Error ? err.message : err);
    });
  }

  const candidates = [
    ...detectRisks(risk, now),
    ...detectHolderSurges(holderSamples, previous, now),
    ...(radar ? detectOffHoursMoves(radar.rows, radar.market, now) : []),
  ];

  await writeReadings(
    "holders",
    holderReadings(holderSamples, now).map((r) => ({
      subject: r.tokenAddress,
      readAt: r.readAt,
      value: r.holders,
      data: { top10Pct: r.top10Pct },
    })),
  );
  const inserted = await saveSignals(candidates, now);
  await pruneStorage(now - C.retention.signalsDays * 24 * HOUR, now - C.retention.readingsHours * HOUR);
  await pruneLargeTrades(now - LARGE_TRADES_DAYS * 24 * HOUR);

  const scored = checked.filter((c) => c.safety.score !== null);
  const isHoneypot = (c: (typeof checked)[number]) => c.safety.checks.some((x) => x.id === "honeypot" && x.status === "fail");
  const watch = [...checked]
    .filter((c) => c.safety.score !== null || isHoneypot(c))
    .sort((a, b) => Number(isHoneypot(b)) - Number(isHoneypot(a)) || (a.safety.score ?? 0) - (b.safety.score ?? 0))
    .slice(0, 5);

  return {
    tokensChecked: checked.length,
    avgSafety: scored.length ? Math.round(scored.reduce((s, c) => s + c.safety.score!, 0) / scored.length) : null,
    scoredTokens: scored.length,
    safetyWatch: watch.map((c) => ({
      ...c.token,
      score: c.safety.score,
      rating: c.safety.rating,
      honeypot: isHoneypot(c),
      reasons: topReasons(c.safety),
    })),
    scores: Object.fromEntries(scored.map((c) => [c.token.address, c.safety.score!])),
    stocks: radar
      ? {
          marketOpen: radar.market.isOpen,
          lastClose: radar.market.lastClose,
          movers: radar.rows
            .filter((r) => r.premiumPct !== null && r.flag !== "check_ratio")
            .sort((a, b) => Math.abs(b.premiumPct!) - Math.abs(a.premiumPct!))
            .slice(0, 8)
            .map((r) => ({
              address: r.address,
              symbol: r.symbol,
              ticker: r.ticker,
              assetName: r.assetName,
              imageUrl: r.imageUrl,
              movePct: r.premiumPct!,
              liquidityUsd: r.liquidityUsd,
            })),
        }
      : null,
    inserted,
  };
}

// ---------- sectors: share shifts vs the previous live snapshot ----------

async function runSectors({ network, now }: RunContext): Promise<SectorStats> {
  const overview = await loadSectorOverview(network);
  const minAge = C.sectorShift.minBaselineAgeHours * HOUR;
  const snapshots = await readSnapshots(utcDay(now - 4 * 24 * HOUR)).catch((err) => {
    unstable_rethrow(err);
    return [];
  });
  const baseline =
    [...snapshots].reverse().find((s) => !s.estimated && Date.parse(s.takenAt) <= now - minAge) ?? null;

  const shares = overview.sectors.map((s) => ({ id: s.id, name: s.name, sharePct: s.sharePct }));
  const inserted = await saveSignals(detectSectorShifts(shares, baseline, now), now);

  return {
    totalVolumeUsd: overview.totalVolume24hUsd,
    baseline: baseline ? { takenAt: baseline.takenAt, totalVolumeUsd: baseline.totalVolumeUsd } : null,
    sectors: overview.sectors.map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color,
      sharePct: s.sharePct,
      prevSharePct: baseline?.sectors[s.id]?.sharePct ?? null,
      volume24hUsd: s.volume24hUsd,
    })),
    inserted,
  };
}

const GROUPS: Record<DetectorGroup, (ctx: RunContext) => Promise<object>> = {
  fast: runFast,
  slow: runSlow,
  sectors: runSectors,
};

// ---------- entry points ----------

async function refreshBudget(runs: SignalRuns, now: number): Promise<BudgetUsage | null> {
  const stored = runs.budget.stats;
  const usage: BudgetUsage | null = stored ? { usedThisMonth: stored.usedThisMonth, readAt: stored.readAt } : null;
  if (!budgetCheckDue(usage, now)) return usage;
  try {
    const u = await getApiUsage();
    const stats: BudgetStats = { usedThisMonth: u.usedThisMonth, readAt: now, monthlyCredits: u.monthlyCredits };
    await finishRun("budget", { ok: true, stats, at: now });
    return { usedThisMonth: u.usedThisMonth, readAt: now };
  } catch (err) {
    unstable_rethrow(err);
    console.error("[signals] usage check failed:", err instanceof Error ? err.message : err);
    return usage;
  }
}

const message = (err: unknown) => (err instanceof Error ? `${err.name}: ${err.message}` : String(err));

export async function runDueSignals(trigger: RunReport["trigger"], network: NetworkId = DEFAULT_NETWORK): Promise<RunReport> {
  const now = Date.now();
  const runs = await readRuns();
  const usage = await refreshBudget(runs, now);
  const lastRuns = {
    fast: runs.fast.finishedAt ? Date.parse(runs.fast.finishedAt) : null,
    slow: runs.slow.finishedAt ? Date.parse(runs.slow.finishedAt) : null,
    sectors: runs.sectors.finishedAt ? Date.parse(runs.sectors.finishedAt) : null,
  };
  const report: RunReport = {
    trigger,
    ranAt: new Date(now).toISOString(),
    fastIntervalMinutes: intervalMinutes("fast", usage),
    groups: {},
    errors: {},
  };

  for (const group of dueGroups(lastRuns, usage, now)) {
    // Same one-minute slack as isDue, so a slightly early cron tick still claims.
    const dueBefore = now - intervalMinutes(group, usage) * MIN + MIN;
    if (!(await claimRun(group, now, dueBefore, LEASE_MS))) {
      report.groups[group] = "busy";
      continue;
    }
    try {
      const stats = await GROUPS[group]({ network, now, runs });
      await finishRun(group, { ok: true, stats, at: now });
      report.groups[group] = "ok";
    } catch (err) {
      unstable_rethrow(err);
      report.groups[group] = "error";
      report.errors[group] = message(err);
      console.error(`[signals] ${group} failed:`, message(err));
      await finishRun(group, { ok: false, error: message(err) }).catch(() => {});
    }
  }
  return report;
}

/** Per-instance throttle for the view trigger: a feed poll checks at most once a minute. */
let lastViewCheck = 0;

/**
 * Fallback trigger from page views. Never throws. Production only: a local
 * dev server usually shares the production database and shouldn't write to
 * it from unreleased code (use the cron route with ?wait=1 to run on purpose).
 */
export async function runDueSignalsOnView(): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  const now = Date.now();
  if (now - lastViewCheck < MIN) return;
  lastViewCheck = now;
  try {
    await runDueSignals("view");
  } catch (err) {
    console.error("[signals] view-triggered run failed:", message(err));
  }
}
