import "server-only";

import { getPoolOhlcv } from "@/lib/coingecko";
import { CHART_RANGES, type Candle, type ChartRange } from "@/lib/chart-ranges";
import type { NetworkId } from "@/lib/networks";

/**
 * Candles for a chart range, oldest first (the API returns newest first).
 * `token` prices that side of the pool, so the chart is always the token
 * being viewed even when it's the pool's quote token.
 */
export async function getChartCandles(
  network: NetworkId,
  pool: string,
  range: ChartRange,
  token?: string,
): Promise<Candle[]> {
  const r = CHART_RANGES[range];
  const res = await getPoolOhlcv(network, pool, {
    timeframe: r.timeframe,
    aggregate: r.aggregate,
    limit: r.limit,
    token,
  });
  const seen = new Set<number>();
  return (res.data?.attributes?.ohlcv_list ?? [])
    .filter(([t, o, h, l, c]) => [t, o, h, l, c].every(Number.isFinite) && !seen.has(t) && seen.add(t))
    .map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume: volume ?? 0 }))
    .sort((a, b) => a.time - b.time);
}
