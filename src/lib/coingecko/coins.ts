import "server-only";

import { getNetwork, type NetworkId } from "@/lib/networks";
import { cgFetch, TTL } from "./client";
import type { Coin } from "./types";

/**
 * Aggregated CoinGecko coin data. Tickers, localization, community and
 * developer data are off by default: they bloat the payload (the Next.js
 * data cache skips entries over 2 MB) and aren't needed yet.
 */
const LEAN_COIN_PARAMS = {
  localization: false,
  tickers: false,
  community_data: false,
  developer_data: false,
  market_data: true,
} as const;

/** Coin by CoinGecko ID (`/coins/{id}`). */
export function getCoin(id: string) {
  return cgFetch<Coin>(`/coins/${encodeURIComponent(id)}`, {
    params: LEAN_COIN_PARAMS,
    revalidate: TTL.coin,
    tags: [`coin:${id}`],
  });
}

/**
 * Coin by token contract address on a network
 * (`/coins/{platform}/contract/{address}`). This endpoint takes no query
 * params, so it always returns the full payload (~100 KB incl. tickers).
 * Throws NotFoundError if CoinGecko has no coin for that contract.
 */
export function getCoinByContract(network: NetworkId, address: string) {
  const { assetPlatformId } = getNetwork(network);
  return cgFetch<Coin>(
    `/coins/${assetPlatformId}/contract/${encodeURIComponent(address)}`,
    { revalidate: TTL.coin, tags: [`coin:${network}:${address}`] },
  );
}
