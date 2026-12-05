import "server-only";

import { unstable_cache } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { TTL } from "@/lib/coingecko";
import { usMarketStatus } from "@/lib/market-hours";
import type { NetworkId } from "@/lib/networks";
import { getStockQuotes } from "@/lib/stock-quotes";
import { loadStockUniverse } from "./load-universe";
import { loadTokenMarkets } from "@/lib/token-markets";
import { buildRadarRow, compareByGap, MIN_LIQUIDITY_USD, type RadarData } from "./radar";

/** The liquidity screen over every stock token runs at most every 30 minutes. */
export const STOCK_SCREEN_TTL = 1800;

/** Solana DEX data for every stock token (shared with the sectors page). */
export function loadStockScreen(network: NetworkId, universe: { address: string }[]) {
  return loadTokenMarkets(network, universe.map((t) => t.address), STOCK_SCREEN_TTL);
}

/**
 * Build the radar:
 * 1. the stock token list (hourly cache),
 * 2. a liquidity screen over all of them (30-minute cache, ~45 calls),
 * 3. fresh prices for the tokens with at least $10K liquidity (~4 calls, 30s cache),
 * 4. stock quotes for their tickers (2 min open / 30 min closed, per ticker).
 */
export async function loadStockRadar(network: NetworkId, now: number): Promise<RadarData> {
  const universe = await loadStockUniverse(network);
  const screen = await loadStockScreen(network, universe);
  const active = universe.filter((t) => (screen.get(t.address)?.liquidityUsd ?? 0) >= MIN_LIQUIDITY_USD);

  const fresh = await loadTokenMarkets(network, active.map((t) => t.address), TTL.onchain).catch((err) => {
    unstable_rethrow(err);
    return screen; // fall back to the screen's (older) prices
  });

  const market = usMarketStatus(now);
  const batch = await getStockQuotes(active.map((t) => t.ticker), market.isOpen);
  if (batch.error) {
    const e = batch.error as Error;
    console.error(`[stocks] ${batch.failed.length} quotes failed:`, e?.name, e?.message);
  }

  const rows = active
    .map((t) => {
      const m = fresh.get(t.address) ?? screen.get(t.address)!;
      return buildRadarRow(t, m, batch.quotes.get(t.ticker) ?? null);
    })
    // A token can fall under the threshold between the screen and the fresh pass.
    .filter((r) => (r.liquidityUsd ?? 0) >= MIN_LIQUIDITY_USD)
    .sort(compareByGap);

  return {
    rows,
    market,
    reference: market.isOpen ? "live" : "last_close",
    missingQuotes: rows.filter((r) => r.stockPriceUsd === null).length,
    quotesNotice: !batch.error ? null : batch.quotes.size === 0 ? "unavailable" : "partial",
    generatedAt: now,
  };
}

/** How long the radar snapshot counts as fresh; after that it's served while a refresh runs. */
export const RADAR_SNAPSHOT_SECONDS = 120;

/**
 * The whole radar as one cache entry, for readers that must answer fast
 * (Ask Thirdscan). Once filled it's never waited on: a stale snapshot is
 * served while a fresh one is built in the background. The signals job reads
 * it after every slow run (every 30 minutes), so it exists and its inputs are
 * warm even when nobody has asked about stocks.
 */
export const loadStockRadarSnapshot = unstable_cache(
  (network: NetworkId) => loadStockRadar(network, Date.now()),
  ["stock-radar-snapshot-v1"],
  { revalidate: RADAR_SNAPSHOT_SECONDS, tags: ["stock-radar"] },
);
