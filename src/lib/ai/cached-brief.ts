import "server-only";

import { unstable_cache } from "next/cache";
import { lastGoodCache } from "@/lib/last-good";
import { FEED_PAGE_SIZE } from "@/lib/signals/pulse";
import { countSignalsSince, listSignals, READ_TIMEOUT_MS, readRuns } from "@/lib/signals/store";
import { buildBriefInput, type BriefStat } from "./brief-input";
import { SUMMARY_MODEL } from "./client";
import { generateMarketBrief } from "./market-brief";

/** One brief for everyone, reused for 30 minutes. */
export const BRIEF_TTL_SECONDS = 30 * 60;
/** After a failure, don't call Claude again from this instance for 2 minutes. */
const FAILURE_PAUSE_MS = 2 * 60_000;

export interface MarketBrief {
  lead: string;
  stats: (BriefStat & { note: string })[];
  generatedAt: string;
  model: string;
}

/**
 * Cached across requests (and instances, via the Next data cache). The input
 * is read inside so the cache key stays constant. A throw is never cached.
 */
export const loadCachedBrief = unstable_cache(
  async (): Promise<MarketBrief> => {
    const now = Date.now();
    const timeoutMs = READ_TIMEOUT_MS;
    const [runs, counts24h, signals] = await Promise.all([
      readRuns({ timeoutMs }),
      countSignalsSince(now - 24 * 3_600_000, { timeoutMs }),
      listSignals({ limit: FEED_PAGE_SIZE, timeoutMs }),
    ]);
    const input = buildBriefInput({ runs, counts24h, signals, now });
    if (input.stats.length < 3) throw new Error("Not enough market data for a brief yet");
    const out = await generateMarketBrief(input);
    return {
      lead: out.lead,
      stats: out.stats.map((p) => ({ ...input.stats.find((s) => s.id === p.id)!, note: p.note })),
      generatedAt: new Date(now).toISOString(),
      model: SUMMARY_MODEL,
    };
  },
  ["market-brief-v3"],
  { revalidate: BRIEF_TTL_SECONDS, tags: ["market-brief"] },
);

export class BriefPausedError extends Error {
  constructor() {
    super("Market brief paused after a recent failure");
    this.name = "BriefPausedError";
  }
}

/**
 * A brief getter with its own fallback, in-flight and pause state. The app
 * uses one per server instance (`getMarketBrief`); tests make a fresh one.
 */
export function createBriefGetter(load: () => Promise<MarketBrief>) {
  const lastGood = lastGoodCache<MarketBrief>(1);
  let inflight: Promise<{ value: MarketBrief; staleSince: number | null }> | null = null;
  let pausedUntil = 0;

  return function get(): Promise<{ value: MarketBrief; staleSince: number | null }> {
    inflight ??= lastGood("brief", async () => {
      if (Date.now() < pausedUntil) throw new BriefPausedError();
      try {
        return await load();
      } catch (err) {
        pausedUntil = Date.now() + FAILURE_PAUSE_MS;
        throw err;
      }
    }).finally(() => {
      inflight = null;
    });
    return inflight;
  };
}

/**
 * The current brief. If generation fails, the last good brief from this
 * instance is returned (with `staleSince`); with none, it throws.
 */
export const getMarketBrief = createBriefGetter(loadCachedBrief);
