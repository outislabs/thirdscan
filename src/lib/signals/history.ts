import "server-only";

import { connection } from "next/server";
import { lastGoodCache } from "@/lib/last-good";
import { isMissingTable, SupabaseNotConfiguredError } from "@/lib/supabase/server";
import { filtersKey, type SignalFilters } from "./filters";
import { countSignalsSince, cursorFor, listSignals, READ_TIMEOUT_MS, type SignalCounts } from "./store";
import type { Signal } from "./types";

/** Signals per page on /signals. */
export const HISTORY_PAGE_SIZE = 50;

export interface HistoryData {
  signals: Signal[];
  nextCursor: string | null;
  counts24h: SignalCounts;
  /** Newest high-priority signals from the last 24 hours (unfiltered), up to HIGHLIGHTS. */
  highlights: Signal[];
  now: number;
  /** Set when Supabase didn't answer and this is the last good load (epoch ms). */
  staleSince: number | null;
}

export type HistoryResult = { ok: true; data: HistoryData } | { ok: false; reason: "not_configured" | "missing_table" | "unavailable" };

type Loaded = Pick<HistoryData, "signals" | "counts24h" | "highlights">;

/** High-priority signals shown above the history. */
export const HIGHLIGHTS = 3;
const lastGood = lastGoodCache<Loaded>();
const isSetupProblem = (err: unknown) => err instanceof SupabaseNotConfiguredError || isMissingTable(err);

/**
 * First page of signal history for these filters, plus 24h counts by type
 * (unfiltered, for the summary). Supabase only; reads give up after 4s and
 * fall back to this instance's last good load. Never throws.
 */
export async function loadSignalHistory(filters: SignalFilters): Promise<HistoryResult> {
  await connection();
  const now = Date.now();
  try {
    const timeoutMs = READ_TIMEOUT_MS;
    const { value, staleSince } = await lastGood(
      filtersKey(filters),
      async () => {
        const [signals, counts24h, high] = await Promise.all([
          listSignals({
            category: filters.category ?? undefined,
            type: filters.type ?? undefined,
            minSeverity: filters.priority ?? undefined,
            limit: HISTORY_PAGE_SIZE,
            timeoutMs,
          }),
          countSignalsSince(now - 24 * 3_600_000, { timeoutMs }),
          listSignals({ minSeverity: "high", limit: HIGHLIGHTS, timeoutMs }),
        ]);
        const since = now - 24 * 3_600_000;
        return { signals, counts24h, highlights: high.filter((x) => Date.parse(x.detectedAt) >= since) };
      },
      { canFallBack: (err) => !isSetupProblem(err) },
    );
    if (staleSince !== null) console.warn(`[signals] Supabase didn't answer; serving the load from ${new Date(staleSince).toISOString()}`);
    const last = value.signals.at(-1);
    return {
      ok: true,
      data: {
        ...value,
        nextCursor: last && value.signals.length === HISTORY_PAGE_SIZE ? cursorFor(last) : null,
        now,
        staleSince,
      },
    };
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError) return { ok: false, reason: "not_configured" };
    if (isMissingTable(err)) return { ok: false, reason: "missing_table" };
    console.error("[signals] history load failed", err);
    return { ok: false, reason: "unavailable" };
  }
}
