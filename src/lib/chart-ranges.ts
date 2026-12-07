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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Time-axis labels (UTC, like the crosshair): "15:00" for times, "7 Dec" for
 * a new day, "Dec" for a new month, "2026" for a new year. The chart's
 * default marks a new day with a bare "7", which reads as part of the next
 * time ("15:00 7 06:00"). `type` is Lightweight Charts' TickMarkType
 * (0 year, 1 month, 2 day, 3 time, 4 time with seconds).
 */
export function chartTickLabel(timeSec: number, type: number): string {
  const d = new Date(timeSec * 1000);
  switch (type) {
    case 0:
      return String(d.getUTCFullYear());
    case 1:
      return MONTHS[d.getUTCMonth()];
    case 2:
      return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
    case 4:
      return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
    default:
      return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  }
}
