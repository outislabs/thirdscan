import { WIDE_GAP_PCT, type RadarRow } from "./radar";

/**
 * What the radar says as a whole, from the rows on the page (no extra
 * calls). Pure and client-safe. Only rows with a real gap count: "check
 * ratio" and quote-less rows are left out of every number.
 */

export interface RadarSummary {
  /** Rows with a stock price and a believable gap. */
  compared: number;
  /** Of those, how many are WIDE_GAP_PCT or more above / below the stock. */
  wideAbove: number;
  wideBelow: number;
  /** Median gap across compared rows, %, or null with none. */
  medianGapPct: number | null;
  /** Largest absolute gap. */
  biggest: RadarRow | null;
  /** 24h Solana DEX volume across every row on the radar. */
  volume24hUsd: number;
  /** The row with the most 24h volume. */
  busiest: RadarRow | null;
}

const hasGap = (r: RadarRow) => (r.flag === "normal" || r.flag === "wide") && r.premiumPct !== null;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function summarizeRadar(rows: RadarRow[]): RadarSummary {
  const gaps = rows.filter(hasGap);
  const biggest = gaps.reduce<RadarRow | null>((b, r) => (!b || Math.abs(r.premiumPct!) > Math.abs(b.premiumPct!) ? r : b), null);
  const busiest = rows.reduce<RadarRow | null>((b, r) => ((r.volume24hUsd ?? 0) > (b?.volume24hUsd ?? 0) ? r : b), null);
  return {
    compared: gaps.length,
    wideAbove: gaps.filter((r) => r.premiumPct! >= WIDE_GAP_PCT).length,
    wideBelow: gaps.filter((r) => r.premiumPct! <= -WIDE_GAP_PCT).length,
    medianGapPct: median(gaps.map((r) => r.premiumPct!)),
    biggest,
    volume24hUsd: rows.reduce((sum, r) => sum + (r.volume24hUsd ?? 0), 0),
    busiest,
  };
}

const pct = (n: number) => `${Math.abs(n).toFixed(1)}%`;

/**
 * One or two sentences on what the radar shows. While the market is shut,
 * gaps are moves since the last close, so they read as "Solana is pricing
 * stocks lower/higher than the close"; while it's open, they're premiums
 * and discounts against the live price.
 */
export function radarHeadline(s: RadarSummary, marketOpen: boolean): string {
  if (s.compared === 0) {
    return marketOpen ? "No live stock prices to compare with yet." : "No closing prices to compare with yet.";
  }
  const wide = s.wideAbove + s.wideBelow;
  const m = s.medianGapPct!;
  const lean =
    Math.abs(m) < 0.25
      ? marketOpen
        ? "The typical token trades in line with its stock."
        : "The typical token is close to its stock's last close."
      : marketOpen
        ? `The typical token trades at a ${pct(m)} ${m > 0 ? "premium" : "discount"} to its stock.`
        : `The typical token is ${pct(m)} ${m > 0 ? "above" : "below"} its stock's last close.`;
  const spread =
    wide === 0
      ? `None of the ${s.compared} tokens is ${WIDE_GAP_PCT}% or more away from ${marketOpen ? "the live price" : "the close"}.`
      : `${wide} of ${s.compared} tokens are ${WIDE_GAP_PCT}% or more ${marketOpen ? "off the live price" : "from the close"}: ${s.wideBelow} below, ${s.wideAbove} above.`;
  return `${lean} ${spread}`;
}
