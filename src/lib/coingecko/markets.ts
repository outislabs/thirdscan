import "server-only";

import { unstable_cache } from "next/cache";
import { getNetwork, type NetworkId } from "@/lib/networks";
import { cgFetch, TTL } from "./client";
import type { CoinListItem, CoinMarketRow, JsonApiList, PoolResource } from "./types";

/** Coins in a CoinGecko category with 24h/7d price change, 250 per page (`/coins/markets`). */
export function getCategoryCoins(category: string, page = 1) {
  return cgFetch<CoinMarketRow[]>("/coins/markets", {
    params: {
      vs_currency: "usd",
      category,
      per_page: 250,
      page,
      price_change_percentage: "24h,7d",
    },
    revalidate: TTL.categoryMarkets,
    tags: [`coins:markets:${category}`],
  });
}

/** Up to `maxPages` pages of a category, stopping at the first short page. */
export async function getCategoryCoinsAll(category: string, maxPages = 4): Promise<CoinMarketRow[]> {
  const out: CoinMarketRow[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const rows = await getCategoryCoins(category, page);
    out.push(...rows);
    if (rows.length < 250) break;
  }
  return out;
}

/**
 * CoinGecko coin ID -> contract address on one network, for every coin.
 * `/coins/list?include_platform=true` is ~4 MB, over the 2 MB fetch cache
 * limit, so it's fetched uncached and only the small per-network map is
 * cached (a day).
 */
export const getCoinContractMap = unstable_cache(
  async (network: NetworkId): Promise<Record<string, string>> => {
    const { assetPlatformId } = getNetwork(network);
    const list = await cgFetch<CoinListItem[]>("/coins/list", {
      params: { include_platform: true },
      revalidate: 0,
    });
    const map: Record<string, string> = {};
    for (const c of list) {
      const address = c.platforms?.[assetPlatformId];
      if (address) map[c.id] = address;
    }
    return map;
  },
  ["coin-contract-map-v1"],
  { revalidate: 86_400, tags: ["coins:list"] },
);

/**
 * Pools in a GeckoTerminal category, 20 per page (`/onchain/categories/{id}/pools`).
 * Categories span networks; pool IDs are prefixed with the network
 * (`solana_…`), which callers filter on.
 */
export function getOnchainCategoryPools(categoryId: string, page = 1) {
  return cgFetch<JsonApiList<PoolResource>>(
    `/onchain/categories/${encodeURIComponent(categoryId)}/pools`,
    {
      params: { page, sort: "h24_volume_usd_desc", include: "base_token" },
      revalidate: TTL.sectorVolumes,
      tags: [`onchain-category:${categoryId}`],
    },
  );
}
