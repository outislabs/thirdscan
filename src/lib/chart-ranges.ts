/**
 * Price chart time ranges -> OHLCV request. Client-safe (no secrets).
 * The API has no weekly candle, so toggles are ranges, each with a candle
 * size that gives a readable number of bars.
 */
export const CHART_RANGES = {
  "1h": { label: "1H", timeframe: "minute", aggregate: 1, limit: 60 },
  "4h": { label: "4H", timeframe: "minute", aggregate: 5, limit: 48 },
  "1d": { label: "1D", timeframe: "minute", aggregate: 15, limit: 96 },
  "1w": { label: "1W", timeframe: "hour", aggregate: 1, limit: 168 },
} as const;

export type ChartRange = keyof typeof CHART_RANGES;

export const DEFAULT_CHART_RANGE: ChartRange = "1d";

export function isChartRange(v: string): v is ChartRange {
  return Object.prototype.hasOwnProperty.call(CHART_RANGES, v);
}

/** Candle as sent to the browser: unix seconds + numbers. */
export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}
