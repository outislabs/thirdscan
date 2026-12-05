import type { Rating } from "@/lib/safety";
import type { SectorId } from "@/lib/sectors/sectors";
import type { ChangeWindow, QueryFilters } from "./schema";

/** One ranked result. Client-safe. */
export interface ResultRow {
  address: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  sector: SectorId | null;
  priceUsd: number | null;
  /** Price change over the query's window (or 24h). Null when not available. */
  change: { window: ChangeWindow; pct: number } | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  /** Hours since the token's pool was created (pool queries only). */
  ageHours: number | null;
  /** Share of unique wallets buying, 0-100, over the pressure window (pool queries only). */
  buyerSharePct: number | null;
  /** The side with at least 70% of wallets ("strong" badge), if either. */
  strongPressure: "buy" | "sell" | null;
  /** Tokenized stocks: % from the stock's price. */
  vsClosePct: number | null;
  /** Ticker of the underlying stock, for tokenized stocks. */
  ticker: string | null;
  /** Null when not scored (outside the top results, or a tokenized stock). */
  safety: { score: number | null; rating: Rating } | null;
}

export type QueryRoute = "pools" | "sector" | "stocks";

export interface QueryResult {
  filters: QueryFilters;
  route: QueryRoute;
  rows: ResultRow[];
  /** How many matched before the limit (within what was scanned). */
  matched: number;
  /** Plain notes on how the query ran, e.g. "Safety scored for the top 10 only." */
  notes: string[];
  generatedAt: number;
}
