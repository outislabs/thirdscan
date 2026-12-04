import "server-only";

import { unstable_rethrow } from "next/navigation";
import { getTokens, num, TTL } from "@/lib/coingecko";
import type { TokenResource } from "@/lib/coingecko/types";
import { usMarketStatus } from "@/lib/market-hours";
import type { NetworkId } from "@/lib/networks";
import { getStockQuotes } from "@/lib/stock-quotes";
import { loadStockUniverse } from "./load-universe";
import { buildRadarRow, compareByGap, MIN_LIQUIDITY_USD, type RadarData, type TokenMarket } from "./radar";

/** The liquidity screen over every stock token runs at most every 30 minutes. */
const SCREEN_TTL = 1800;
const MULTI_MAX = 30;

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function toMarket(t: TokenResource): TokenMarket {
  const a = t.attributes;
  return {
    symbol: a.symbol,
    priceUsd: num(a.price_usd),
    volume24hUsd: num(a.volume_usd?.h24),
    liquidityUsd: num(a.total_reserve_in_usd),
    imageUrl: a.image_url && !a.image_url.includes("missing") ? a.image_url : null,
  };
}

/** Onchain token data for many addresses, 30 per call. Failed chunks are skipped. */
async function loadMarkets(network: NetworkId, addresses: string[], revalidate: number) {
  const sorted = [...addresses].sort(); // stable chunks -> stable cache keys
  const results = await Promise.allSettled(
    chunks(sorted, MULTI_MAX).map((c) => getTokens(network, c, { revalidate })),
  );
  const out = new Map<string, TokenMarket>();
  let failures = 0;
  for (const r of results) {
    if (r.status === "rejected") {
      unstable_rethrow(r.reason);
      failures++;
      continue;
    }
    for (const t of r.value.data) out.set(t.attributes.address, toMarket(t));
  }
  if (failures && out.size === 0) {
    const first = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    throw first.reason;
  }
  return out;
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
  const screen = await loadMarkets(network, universe.map((t) => t.address), SCREEN_TTL);
  const active = universe.filter((t) => (screen.get(t.address)?.liquidityUsd ?? 0) >= MIN_LIQUIDITY_USD);

  const fresh = await loadMarkets(network, active.map((t) => t.address), TTL.onchain).catch((err) => {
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
