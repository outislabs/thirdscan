import "server-only";

import { unstable_cache } from "next/cache";
import { lastGoodCache } from "@/lib/last-good";
import { FEED_PAGE_SIZE } from "@/lib/signals/pulse";
import { countSignalsSince, listSignals, readRuns } from "@/lib/signals/store";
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

/** Reads for the brief run in the background, so they can wait longer than page reads (4 s). */
const BRIEF_READ_TIMEOUT_MS = 12_000;
/** One more try after a failed read, a failed Claude call or a rejected answer. */
const BRIEF_ATTEMPTS = 2;

async function generateBriefOnce(): Promise<MarketBrief> {
  const now = Date.now();
  const timeoutMs = BRIEF_READ_TIMEOUT_MS;
  const [runs, counts24h, signals] = await Promise.all([
    readRuns({ timeoutMs }),
    countSignalsSince(now - 24 * 3_600_000, { timeoutMs }),
    listSignals({ limit: FEED_PAGE_SIZE, timeoutMs }),
  ]);
  const input = buildBriefInput({ runs, counts24h, signals, now });
  if (input.stats.length < 3) throw new NotEnoughDataError();
  const out = await generateMarketBrief(input);
  return {
    lead: out.lead,
    stats: out.stats.map((p) => ({ ...input.stats.find((s) => s.id === p.id)!, note: p.note })),
    generatedAt: new Date(now).toISOString(),
    model: SUMMARY_MODEL,
  };
}

class NotEnoughDataError extends Error {
  constructor() {
    super("Not enough market data for a brief yet");
    this.name = "NotEnoughDataError";
  }
}

/** A fresh brief, retried once: a slow read or one rejected answer shouldn't leave an old brief up for another 30 minutes. */
export async function generateBrief(attempts = BRIEF_ATTEMPTS, once: () => Promise<MarketBrief> = generateBriefOnce): Promise<MarketBrief> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await once();
    } catch (err) {
      if (err instanceof NotEnoughDataError) throw err; // won't change on a retry
      last = err;
      console.error(`[market-brief] attempt ${i + 1} failed:`, err instanceof Error ? `${err.name}: ${err.message}` : err);
    }
  }
  throw last;
}

/**
 * Cached across requests (and instances, via the Next data cache) for 30
 * minutes. Past that the old brief is served while a new one is generated in
 * the background; the signals job reads it after every run (every 10
 * minutes), so that happens even when nobody opens Pulse. A throw is never
 * cached: the old brief stays until a generation succeeds.
 */
export const loadCachedBrief = unstable_cache(() => generateBrief(), ["market-brief-v3"], {
  revalidate: BRIEF_TTL_SECONDS,
  tags: ["market-brief"],
});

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
