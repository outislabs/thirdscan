import "server-only";

import { getTokenOhlcv, isRateLimitError } from "@/lib/coingecko";
import type { NetworkId } from "@/lib/networks";
import { isMissingTable, SupabaseNotConfiguredError } from "@/lib/supabase/server";
import { loadSectorData } from "./load-sectors";
import {
  applyCalibration,
  CALIBRATION_WINDOW_DAYS,
  calibrationFactors,
  estimateSnapshots,
  rotationSeries,
  SECTORS,
  snapshotFromOverview,
  topOwnedAddresses,
  type SectorId,
  type SectorOverview,
  type SectorSnapshot,
} from "./sectors";
import { readSnapshots, writeSnapshots } from "./snapshot-store";

const DAY_MS = 86_400_000;
/** How far back the rotation view (and the estimated backfill) goes. */
export const HISTORY_DAYS = 30;
/** Tokens per sector used to estimate past volume. */
const BACKFILL_TOKENS_PER_SECTOR = 30;
const BACKFILL_CONCURRENCY = 8;
/** Don't save an estimate if more than this share of the candle requests failed. */
const MAX_FAILED_SHARE = 0.1;

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Run `fn` over `items` with at most `limit` in flight. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = { status: "fulfilled", value: await fn(items[i]) };
      } catch (reason) {
        results[i] = { status: "rejected", reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export interface Calibration {
  /** The live day the estimates were scaled to match. */
  referenceDay: string;
  factors: Record<SectorId, number>;
}

export interface BackfillResult {
  /** Calibrated estimates for days with no live snapshot, oldest first. */
  snapshots: SectorSnapshot[];
  calibration: Calibration | null;
  requested: number;
  failed: number;
  rateLimited: boolean;
}

/**
 * Estimate the last `days` days of sector volume from daily candles of each
 * sector's top tokens by today's volume, marked `estimated`.
 *
 * Raw candle sums understate sectors whose volume is spread over many small
 * tokens (and candles cover each token's main pool only), which would show
 * as a jump where the live series starts. So the estimates are calibrated:
 * each sector is scaled so its average over the week before the first live
 * day (the earliest stored live snapshot, else the current overview) matches
 * that live day (see calibrationFactors). Days that already have a live
 * snapshot are left out, so saving never replaces live data.
 */
export async function buildEstimatedHistory(network: NetworkId, now: number, days = HISTORY_DAYS): Promise<BackfillResult> {
  const today = utcDay(now);
  const [{ members, activity, overview }, stored] = await Promise.all([
    loadSectorData(network),
    // If storage is unreachable, calibrate against today; the write will report the storage error.
    readSnapshots(utcDay(now - days * DAY_MS)).catch(() => [] as SectorSnapshot[]),
  ]);
  const top = topOwnedAddresses(members, activity, BACKFILL_TOKENS_PER_SECTOR);
  const jobs = SECTORS.flatMap(({ id }) => top[id].map((address) => ({ id, address })));

  const results = await mapLimit(jobs, BACKFILL_CONCURRENCY, ({ address }) =>
    // +2: the newest candle is today's (partial), and day X lands on snapshot X+1.
    getTokenOhlcv(network, address, { timeframe: "day", limit: days + 2 }),
  );

  const candles: Partial<Record<SectorId, [number, number, number, number, number, number][][]>> = {};
  let failed = 0;
  let rateLimited = false;
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      failed++;
      rateLimited ||= isRateLimitError(r.reason);
      return;
    }
    const id = jobs[i].id;
    (candles[id] ??= []).push(r.value.data.attributes.ohlcv_list);
  });

  const summary = { requested: jobs.length, failed, rateLimited };
  if (jobs.length > 0 && failed / jobs.length > MAX_FAILED_SHARE) {
    return { snapshots: [], calibration: null, ...summary };
  }

  const liveStored = rotationSeries(stored).filter((s) => !s.estimated && s.day <= today);
  const liveDays = new Set(liveStored.map((s) => s.day));
  const liveRef = liveStored[0] ?? snapshotFromOverview(overview, now);
  const raw = estimateSnapshots(candles, today, days, new Date(now).toISOString());
  const windowStart = utcDay(Date.parse(`${liveRef.day}T00:00:00Z`) - CALIBRATION_WINDOW_DAYS * DAY_MS);
  const window = raw.filter((s) => s.day >= windowStart && s.day < liveRef.day);
  const missing = raw.filter((s) => !liveDays.has(s.day));
  if (window.length === 0 || liveRef.totalVolumeUsd <= 0) {
    // Nothing to calibrate against: don't save uncalibrated estimates.
    return { snapshots: [], calibration: null, ...summary };
  }
  const factors = calibrationFactors(window, liveRef);
  return {
    snapshots: applyCalibration(missing, factors),
    calibration: { referenceDay: liveRef.day, factors },
    ...summary,
  };
}

export type HistoryStatus = "ok" | "not_configured" | "missing_table" | "unavailable";

export interface SectorHistory {
  /** Stored snapshots for the last HISTORY_DAYS days, oldest first. */
  snapshots: SectorSnapshot[];
  status: HistoryStatus;
}

/** Stored snapshots, degrading to an empty history when storage isn't ready. */
export async function loadSectorHistory(now: number): Promise<SectorHistory> {
  try {
    const snapshots = await readSnapshots(utcDay(now - HISTORY_DAYS * DAY_MS));
    return { snapshots, status: "ok" };
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError) return { snapshots: [], status: "not_configured" };
    if (isMissingTable(err)) return { snapshots: [], status: "missing_table" };
    console.error("[sectors] snapshot read failed", err);
    return { snapshots: [], status: "unavailable" };
  }
}

/**
 * Write-on-first-view: if today has no stored snapshot yet, save one from
 * the overview just rendered. Existing rows are never overwritten here, so
 * the daily cron's capture stays authoritative. Call it from `after()`.
 */
export async function ensureTodaySnapshot(history: SectorHistory, overview: SectorOverview, now: number) {
  if (history.status !== "ok" || overview.totalVolume24hUsd <= 0) return;
  const today = utcDay(now);
  if (history.snapshots.some((s) => s.day === today && !s.estimated)) return;
  try {
    await writeSnapshots([snapshotFromOverview(overview, now)], { overwrite: false });
  } catch (err) {
    console.error("[sectors] first-view snapshot failed", err);
  }
}
