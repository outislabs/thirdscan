import type { PoolRow, TradeRow } from "@/lib/coingecko/normalize";

/** Shared builders for signal tests. */

export const NOW = Date.parse("2026-12-04T15:00:00Z");
export const MIN = 60_000;
export const HOUR = 3_600_000;
export const ago = (ms: number) => new Date(NOW - ms).toISOString();

export function pool(over: Partial<PoolRow> = {}): PoolRow {
  return {
    id: "solana_POOL1",
    address: "POOL1",
    name: "FIONA / SOL",
    dex: { id: "raydium", name: "Raydium" },
    baseToken: { id: "solana_TOKEN1", address: "TOKEN1", name: "Fiona", symbol: "FIONA", imageUrl: null, coingeckoId: null },
    quoteToken: { id: "solana_SOL", address: "SOL", name: "Wrapped SOL", symbol: "SOL", imageUrl: null, coingeckoId: null },
    priceUsd: 0.01,
    quotePriceUsd: 150,
    priceChange: { m5: null, h1: 4, h6: null, h24: null },
    volume24hUsd: 240_000,
    volume1hUsd: 10_000,
    liquidityUsd: 500_000,
    fdvUsd: 5_000_000,
    marketCapUsd: null,
    txns24h: { buys: 1000, sells: 1000, buyers: 400, sellers: 400 },
    txns1h: { buys: 100, sells: 100, buyers: 50, sellers: 50 },
    createdAt: ago(30 * 24 * HOUR),
    ...over,
  };
}

export function trade(over: Partial<TradeRow> = {}): TradeRow {
  return {
    txHash: "TX1",
    timestamp: NOW - 5 * MIN,
    kind: "buy",
    volumeUsd: 50_000,
    wallet: "7xKpAbCdEfGhQm2A",
    isAnomalous: false,
    ...over,
  };
}
