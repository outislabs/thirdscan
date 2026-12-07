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

/** One brief per 30-minute slot. */
export const BRIEF_SLOT_MS = BRIEF_TTL_SECONDS * 1000;
export const briefSlot = (now: number) => Math.floor(now / BRIEF_SLOT_MS);

/**
 * One brief per 30-minute slot, shared through the Next data cache. A new
 * slot is a cache miss, so the first read in it generates the brief in the
 * foreground (the card streams in its own Suspense boundary) and the write
 * lands while the page is still streaming.
 *
 * Why not one key with `revalidate: 1800`: past 30 minutes that serves the
 * old brief and regenerates in the background, and Next only keeps the
 * function alive for background work queued before a page starts streaming
 * or a route handler returns. The brief is read later, in a streamed Suspense
 * boundary, so its regeneration was dropped and production showed
 * "Updated 15h ago" until a deploy changed the key. Entries here live 90
 * minutes, longer than any read of them (their slot, then as the fallback for
 * the next), so they never go stale and never take that path.
 *
 * The key includes the compiled callback (`cb.toString()`), which differs
 * between the page bundle and route bundles: only Pulse itself can warm or
 * read this entry. The signals cron warms it by loading /pulse
 * (`checkPulseBrief`).
 */
const briefForSlot = unstable_cache(
  async (slot: number) => {
    void slot; // only part of the cache key
    return generateBrief();
  },
  ["market-brief-v4"],
  {
    revalidate: 3 * BRIEF_TTL_SECONDS,
    tags: ["market-brief"],
  },
);

/** This slot's brief; if generating it fails, the previous slot's. */
export async function loadCachedBrief(now = Date.now()): Promise<MarketBrief> {
  const slot = briefSlot(now);
  try {
    return await briefForSlot(slot);
  } catch (err) {
    try {
      return await briefForSlot(slot - 1);
    } catch {
      throw err;
    }
  }
}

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
export const getMarketBrief = createBriefGetter(() => loadCachedBrief());

/** A brief older than this is logged as stale (an error, for log alerts). */
export const STALE_ALERT_MS = 60 * 60_000;

export const briefAgeMs = (b: Pick<MarketBrief, "generatedAt">, now = Date.now()) => now - Date.parse(b.generatedAt);

let lastStaleLog = 0;
/** Logs "[market-brief] STALE" when the brief is over an hour old, at most every 10 minutes per instance. */
export function reportBriefAge(b: Pick<MarketBrief, "generatedAt">, where: string, now = Date.now()): boolean {
  const age = briefAgeMs(b, now);
  if (age <= STALE_ALERT_MS) return false;
  if (now - lastStaleLog >= 10 * 60_000) {
    lastStaleLog = now;
    console.error(`[market-brief] STALE: ${Math.round(age / 60_000)} min old (generated ${b.generatedAt}), seen by ${where}`);
  }
  return true;
}

/** The brief's time on a rendered Pulse page (`<time dateTime>` in the brief card), or null. */
export function briefTimeFromHtml(html: string): string | null {
  const card = html.indexOf("AI market brief");
  if (card < 0) return null;
  const m = /<time[^>]*date[tT]ime="([^"]+)"/.exec(html.slice(card));
  return m && Number.isFinite(Date.parse(m[1])) ? m[1] : null;
}

/**
 * Loads /pulse the way a visitor does and checks the brief it shows: warms
 * the brief's cache entry at the start of each slot (so visitors don't wait
 * for generation) and logs STALE past an hour. Called by the signals cron.
 */
export async function checkPulseBrief(origin: string): Promise<{ generatedAt: string | null; ageMin: number | null }> {
  try {
    const res = await fetch(new URL("/pulse", origin), { cache: "no-store", signal: AbortSignal.timeout(60_000) });
    const generatedAt = briefTimeFromHtml(await res.text());
    if (!generatedAt) {
      console.error(`[market-brief] STALE check: no brief on /pulse (HTTP ${res.status})`);
      return { generatedAt: null, ageMin: null };
    }
    reportBriefAge({ generatedAt }, "cron check of /pulse");
    return { generatedAt, ageMin: Math.round(briefAgeMs({ generatedAt }) / 60_000) };
  } catch (err) {
    console.error("[market-brief] STALE check failed:", err instanceof Error ? `${err.name}: ${err.message}` : err);
    return { generatedAt: null, ageMin: null };
  }
}
