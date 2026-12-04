import "server-only";

import { connection } from "next/server";
import { cache } from "react";
import { isMissingTable, SupabaseNotConfiguredError } from "@/lib/supabase/server";
import type { SignalRuns } from "./stats";
import { countSignalsSince, listSignals, readRuns, type SignalCounts } from "./store";
import type { Signal } from "./types";

/**
 * Everything the Pulse page shows, from Supabase only: the detector runs'
 * stats, 24h signal counts and the newest signals. No CoinGecko calls on a
 * page view; the cron job keeps this fresh.
 */

export const FEED_PAGE_SIZE = 20;

export interface PulseData {
  runs: SignalRuns;
  counts24h: SignalCounts;
  signals: Signal[];
  now: number;
}

export type PulseResult =
  | { ok: true; data: PulseData }
  | { ok: false; reason: "not_configured" | "missing_table" | "unavailable" };

/** One load per request, shared by every Pulse section. Never throws. */
export const loadPulse = cache(async (): Promise<PulseResult> => {
  await connection();
  const now = Date.now();
  try {
    const [runs, counts24h, signals] = await Promise.all([
      readRuns(),
      countSignalsSince(now - 24 * 3_600_000),
      listSignals({ limit: FEED_PAGE_SIZE }),
    ]);
    return { ok: true, data: { runs, counts24h, signals, now } };
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError) return { ok: false, reason: "not_configured" };
    if (isMissingTable(err)) return { ok: false, reason: "missing_table" };
    console.error("[pulse]", err instanceof Error ? err.message : err);
    return { ok: false, reason: "unavailable" };
  }
});
