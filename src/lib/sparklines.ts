import "server-only";

import { getPoolOhlcv, getTokenOhlcv } from "@/lib/coingecko";
import { mapLimit } from "@/lib/map-limit";
import type { NetworkId } from "@/lib/networks";

/**
 * 24h sparklines: 24 hourly closes per pool or token, oldest first. Cached in
 * the data cache (`ttl` seconds, at least 5 minutes) and fetched a few at a
 * time to stay well inside CoinGecko's rate limit. A sparkline that fails is
 * simply missing; this never throws.
 */

export type Sparklines = Record<string, number[]>;

export const SPARKLINE_TTL = { trending: 600, stocks: 3600 } as const;
const CONCURRENCY = 6;

type Candle = [number, number, number, number, number, number];

function closes(list: Candle[] | undefined): number[] | null {
  const pts = (list ?? [])
    .filter(([t, , , , c]) => Number.isFinite(t) && Number.isFinite(c) && c > 0)
    .sort((a, b) => a[0] - b[0])
    .map(([, , , , c]) => c);
  return pts.length >= 2 ? pts : null;
}

export interface SparklineSource {
  /** Key in the result (pool id, token address). */
  key: string;
  pool?: string;
  /** With `pool`: which side to price. Without: token OHLCV from its most liquid pool. */
  token?: string;
}

export async function loadSparklines(network: NetworkId, sources: SparklineSource[], ttl: number): Promise<Sparklines> {
  const revalidate = Math.max(ttl, 300);
  const results = await mapLimit(sources, CONCURRENCY, async ({ pool, token }) => {
    if (pool) {
      const res = await getPoolOhlcv(network, pool, { timeframe: "hour", aggregate: 1, limit: 24, token, revalidate });
      return closes(res.data?.attributes?.ohlcv_list);
    }
    if (!token) return null;
    const res = await getTokenOhlcv(network, token, { timeframe: "hour", limit: 24, revalidate });
    return closes(res.data?.attributes?.ohlcv_list);
  });
  const out: Sparklines = {};
  results.forEach((r, i) => {
    if (r.status === "fulfilled" && r.value) out[sources[i].key] = r.value;
  });
  return out;
}
