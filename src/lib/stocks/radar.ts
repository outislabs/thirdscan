import type { MarketStatus } from "@/lib/market-hours";
import type { StockAssetType, StockToken } from "./universe";

/**
 * Tokenized stock radar rows: how each token trades on Solana versus the
 * real stock. Pure and client-safe; the server loader supplies the data.
 */

/** Gap (absolute %) at which a row is highlighted. */
export const WIDE_GAP_PCT = 1;
/** Gap beyond which the pairing or share ratio is suspect, not a real premium. */
export const CHECK_RATIO_PCT = 20;
/** Tokens below this Solana liquidity (USD) are left off the radar. */
export const MIN_LIQUIDITY_USD = 10_000;

export type GapFlag = "normal" | "wide" | "check_ratio" | "no_quote";

export interface RadarRow {
  address: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  ticker: string;
  assetName: string;
  assetType: StockAssetType;
  issuer: string;
  /** Token price on Solana DEXs (USD). */
  tokenPriceUsd: number | null;
  /** Real stock price: live while open, last close while shut. */
  stockPriceUsd: number | null;
  /** Epoch ms of the stock price. */
  stockAsOf: number | null;
  /** (token - stock) / stock, in %. null without both prices. */
  premiumPct: number | null;
  flag: GapFlag;
  volume24hUsd: number | null;
  liquidityUsd: number | null;
}

/** The subset of onchain token data the radar uses (see lib/token-markets). */
export interface TokenMarket {
  /** Onchain symbol, e.g. "NVDAx" (the RWA list lowercases it). */
  symbol?: string | null;
  priceUsd: number | null;
  volume24hUsd: number | null;
  liquidityUsd: number | null;
  imageUrl: string | null;
}

export interface RadarData {
  rows: RadarRow[];
  market: MarketStatus;
  /** "live" while the market is open, else "last_close". */
  reference: "live" | "last_close";
  /** Rows without a stock quote this time. */
  missingQuotes: number;
  /** Stock quotes failed: for every ticker ("unavailable") or some ("partial"). */
  quotesNotice: "unavailable" | "partial" | null;
  generatedAt: number;
}

export function premiumPct(tokenPrice: number | null, stockPrice: number | null): number | null {
  if (tokenPrice === null || stockPrice === null || !(stockPrice > 0) || !(tokenPrice > 0)) return null;
  return ((tokenPrice - stockPrice) / stockPrice) * 100;
}

export function gapFlag(premium: number | null): GapFlag {
  if (premium === null) return "no_quote";
  const abs = Math.abs(premium);
  if (abs > CHECK_RATIO_PCT) return "check_ratio";
  return abs >= WIDE_GAP_PCT ? "wide" : "normal";
}

export function buildRadarRow(
  token: StockToken,
  market: TokenMarket,
  quote: { price: number; asOf: number } | null,
): RadarRow {
  const premium = premiumPct(market.priceUsd, quote?.price ?? null);
  return {
    address: token.address,
    symbol: market.symbol || token.symbol,
    name: token.name,
    imageUrl: market.imageUrl,
    ticker: token.ticker,
    assetName: token.assetName,
    assetType: token.assetType,
    issuer: token.issuer.name,
    tokenPriceUsd: market.priceUsd,
    stockPriceUsd: quote?.price ?? null,
    stockAsOf: quote?.asOf ?? null,
    premiumPct: premium,
    flag: gapFlag(premium),
    volume24hUsd: market.volume24hUsd,
    liquidityUsd: market.liquidityUsd,
  };
}

/**
 * Default order: largest absolute gap first. "check ratio" and quote-less
 * rows go last (by liquidity), so a broken pairing never tops the radar.
 */
export function compareByGap(a: RadarRow, b: RadarRow): number {
  const rank = (r: RadarRow) => (r.flag === "check_ratio" || r.flag === "no_quote" ? 1 : 0);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (rank(a) === 0) return Math.abs(b.premiumPct!) - Math.abs(a.premiumPct!);
  return (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0);
}
