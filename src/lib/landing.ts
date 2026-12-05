import "server-only";

import { unstable_cache } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { TTL } from "@/lib/coingecko";
import { defaultDeps, runQuery } from "@/lib/query/execute";
import { validateFilters, type QueryFilters } from "@/lib/query/schema";
import type { ResultRow } from "@/lib/query/types";
import { SECTORS } from "@/lib/sectors/sectors";

/**
 * The landing page's live Ask Thirdscan demo: a fixed question with its
 * filters written out (no AI call), run through the query engine. The first
 * candidate with at least three results is shown; its question and chips
 * always match the filters that produced the rows.
 */
const DEMO_CANDIDATES: { question: string; raw: unknown }[] = [
  {
    question: "AI tokens up today with over $1M liquidity and a safety score of 70+",
    raw: { sectors: ["ai"], priceChange: { window: "24h", min: 0 }, liquidityUsd: { min: 1e6 }, minSafety: 70, limit: 4 },
  },
  {
    question: "AI tokens with over $250K liquidity and a safety score of 70+",
    raw: { sectors: ["ai"], liquidityUsd: { min: 250_000 }, minSafety: 70, limit: 4 },
  },
  {
    question: "Memecoins with over $1M liquidity and a safety score of 70+",
    raw: { sectors: ["memes"], liquidityUsd: { min: 1e6 }, minSafety: 70, limit: 4 },
  },
  {
    question: "The busiest Solana tokens with a safety score of 70+",
    raw: { minSafety: 70, limit: 4 },
  },
];

export const DEMO_MIN_ROWS = 3;
const DEMO_TTL_SECONDS = 30 * 60;

export interface LandingDemo {
  question: string;
  filters: QueryFilters;
  rows: ResultRow[];
  generatedAt: number;
}

/** A fallback picked because a better question failed (not because it had too few results): shown, but not cached. */
class DemoFallback extends Error {
  constructor(readonly demo: LandingDemo | null) {
    super("landing demo fell back after an error");
  }
}

async function loadDemo(): Promise<LandingDemo | null> {
  let fallback: LandingDemo | null = null;
  let failed = false;
  for (const c of DEMO_CANDIDATES) {
    const { filters } = validateFilters(c.raw);
    try {
      const r = await runQuery(filters);
      const demo = { question: c.question, filters, rows: r.rows, generatedAt: r.generatedAt };
      if (r.rows.length >= DEMO_MIN_ROWS) {
        if (failed) throw new DemoFallback(demo);
        return demo;
      }
      if (!fallback || r.rows.length > fallback.rows.length) fallback = demo;
    } catch (err) {
      unstable_rethrow(err);
      if (err instanceof DemoFallback) throw err;
      failed = true;
      console.error("[landing] demo query failed:", (err as Error)?.message);
    }
  }
  const best = fallback && fallback.rows.length > 0 ? fallback : null;
  if (failed) throw new DemoFallback(best);
  return best;
}

const cachedDemo = unstable_cache(loadDemo, ["landing-demo-v3"], { revalidate: DEMO_TTL_SECONDS });

/**
 * Cached 30 minutes for everyone: a few CoinGecko calls per half hour at most.
 * After an error the fallback is shown but not cached, so the next visit tries
 * the better question again (each query is itself cached for 10 minutes).
 */
export async function getLandingDemo(): Promise<LandingDemo | null> {
  try {
    return await cachedDemo();
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof DemoFallback) return err.demo;
    console.error("[landing] demo unavailable:", (err as Error)?.message);
    return null;
  }
}

export interface LandingStats {
  /** Distinct tokens across the sector lists; null if they didn't load in time. */
  tokensTracked: number | null;
  /** Tokenized stocks and ETFs on the radar; null if it didn't load in time. */
  stocksMapped: number | null;
  sectors: number;
  refreshSeconds: number;
}

const STAT_WAIT_MS = 4_000;

async function within<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    const p = load();
    p.catch(() => {}); // a slow load keeps filling its cache in the background
    return await Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), STAT_WAIT_MS))]);
  } catch (err) {
    unstable_rethrow(err);
    return null;
  }
}

/** Real counts for the stats strip, from the same caches the app uses (no extra CoinGecko calls when warm). */
export async function loadLandingStats(): Promise<LandingStats> {
  const [members, radar] = await Promise.all([within(defaultDeps.sectorMembers), within(defaultDeps.stockRadar)]);
  return {
    tokensTracked: members ? new Set(Object.values(members).flatMap((list) => list.map((m) => m.address))).size : null,
    stocksMapped: radar ? radar.rows.length : null,
    sectors: SECTORS.length,
    refreshSeconds: TTL.onchain,
  };
}
