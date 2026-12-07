import "server-only";

import { connection } from "next/server";
import { cache } from "react";
import { lastGoodCache } from "@/lib/last-good";
import { isMissingTable, SupabaseNotConfiguredError } from "@/lib/supabase/server";
import type { SignalRuns } from "./stats";
import { countSignalsSince, listSignals, READ_TIMEOUT_MS, readRuns, type SignalCounts } from "./store";
import { FEED_FETCH } from "./feed";
import type { Signal } from "./types";

/**
 * Everything the Pulse page shows, from Supabase only: the detector runs'
 * stats, 24h signal counts and the newest signals. No CoinGecko calls on a
 * page view; the cron job keeps this fresh.
 *
 * Reads give up after 4s. If Supabase is slow or down, the page gets the last
 * good load from this server instance (marked with `staleSince`) instead of an
 * error.
 */

/** Signals the AI brief reads. The Pulse feed reads FEED_FETCH and compacts them to 8 rows. */
export const FEED_PAGE_SIZE = 20;

export interface PulseData {
  runs: SignalRuns;
  counts24h: SignalCounts;
  signals: Signal[];
  now: number;
  /** Set when Supabase didn't answer and this is the last good load (epoch ms). */
  staleSince: number | null;
}

export type PulseResult =
  | { ok: true; data: PulseData }
  | { ok: false; reason: "not_configured" | "missing_table" | "unavailable" };

type Loaded = Pick<PulseData, "runs" | "counts24h" | "signals">;
const lastGood = lastGoodCache<Loaded>(1);
const isSetupProblem = (err: unknown) => err instanceof SupabaseNotConfiguredError || isMissingTable(err);

/** One load per request, shared by every Pulse section. Never throws. */
export const loadPulse = cache(async (): Promise<PulseResult> => {
  await connection();
  const now = Date.now();
  try {
    const timeoutMs = READ_TIMEOUT_MS;
    const { value, staleSince } = await lastGood(
      "pulse",
      async () => {
        const [runs, counts24h, signals] = await Promise.all([
          readRuns({ timeoutMs }),
          countSignalsSince(now - 24 * 3_600_000, { timeoutMs }),
          listSignals({ limit: FEED_FETCH, timeoutMs }),
        ]);
        return { runs, counts24h, signals };
      },
      { canFallBack: (err) => !isSetupProblem(err) },
    );
    if (staleSince !== null) console.warn(`[pulse] Supabase didn't answer; serving the load from ${new Date(staleSince).toISOString()}`);
    return { ok: true, data: { ...value, now, staleSince } };
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError) return { ok: false, reason: "not_configured" };
    if (isMissingTable(err)) return { ok: false, reason: "missing_table" };
    console.error("[pulse]", err instanceof Error ? err.message : err);
    return { ok: false, reason: "unavailable" };
  }
});
