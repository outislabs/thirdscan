import "server-only";

import { connection } from "next/server";
import { cache } from "react";
import {
  getToken,
  getTokenInfo,
  getTokenPools,
  getTopHolders,
  NotFoundError,
  num,
  type PoolRow,
  type TokenInfoAttributes,
  type TopHolder,
} from "@/lib/coingecko";
import type { NetworkId } from "@/lib/networks";
import { isPumpFunLaunch, type SafetyInput } from "@/lib/safety";

/**
 * Per-request loaders for the token page. Wrapped in React `cache()` so each
 * section can call them independently and share one result per request (the
 * CoinGecko fetch cache dedupes across requests on top of that).
 */

export interface TokenCore {
  address: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  totalReserveUsd: number | null;
  coingeckoId: string | null;
  launchpad: { completed: boolean; graduationPercentage: number | null } | null;
}

/** Token data, or null if CoinGecko doesn't know the token. */
export const loadToken = cache(async (network: NetworkId, address: string): Promise<TokenCore | null> => {
  try {
    const { data } = await getToken(network, address);
    const a = data.attributes as typeof data.attributes & {
      launchpad_details?: { completed: boolean; graduation_percentage: number | null } | null;
    };
    return {
      address: a.address,
      name: a.name,
      symbol: a.symbol,
      imageUrl: a.image_url?.startsWith("http") ? a.image_url : null,
      priceUsd: num(a.price_usd),
      fdvUsd: num(a.fdv_usd),
      marketCapUsd: num(a.market_cap_usd),
      volume24hUsd: num(a.volume_usd?.h24),
      totalReserveUsd: num(a.total_reserve_in_usd),
      coingeckoId: a.coingecko_coin_id,
      launchpad: a.launchpad_details
        ? { completed: a.launchpad_details.completed, graduationPercentage: a.launchpad_details.graduation_percentage }
        : null,
    };
  } catch (err) {
    if (err instanceof NotFoundError) return null;
    throw err;
  }
});

export const loadTokenInfo = cache(async (network: NetworkId, address: string): Promise<TokenInfoAttributes> => {
  const { data } = await getTokenInfo(network, address);
  return data.attributes;
});

export const loadTokenPools = cache((network: NetworkId, address: string): Promise<PoolRow[]> =>
  getTokenPools(network, address),
);

/** Top 20 holders, so the top 10 is still full after removing LP wallets. */
export const loadTopHolders = cache(async (network: NetworkId, address: string): Promise<TopHolder[]> => {
  const { data } = await getTopHolders(network, address, 20);
  return data.attributes.holders ?? [];
});

/** The token's main pool: the top-ranked pool where it is the base token. */
export function pickMainPool(pools: PoolRow[], address: string): PoolRow | null {
  return pools.find((p) => p.baseToken?.address === address) ?? pools[0] ?? null;
}

/** Creation time of the oldest pool among the top pools. */
export function oldestPoolCreatedAt(pools: PoolRow[]): string | null {
  let oldest: number | null = null;
  for (const p of pools) {
    const t = p.createdAt ? Date.parse(p.createdAt) : NaN;
    if (!Number.isNaN(t) && (oldest === null || t < oldest)) oldest = t;
  }
  return oldest === null ? null : new Date(oldest).toISOString();
}

/**
 * Everything the safety score needs. Each source may have failed; missing
 * data becomes "unknown" checks rather than an error.
 */
export async function loadSafetyInput(network: NetworkId, address: string, now: number): Promise<SafetyInput> {
  const [info, pools, holders] = await Promise.allSettled([
    loadTokenInfo(network, address),
    loadTokenPools(network, address),
    loadTopHolders(network, address),
  ]);
  const i = info.status === "fulfilled" ? info.value : null;
  const p = pools.status === "fulfilled" ? pools.value : [];
  const h = holders.status === "fulfilled" ? holders.value : null;
  return {
    mintAuthority: i?.mint_authority ?? null,
    freezeAuthority: i?.freeze_authority ?? null,
    isHoneypot: i?.is_honeypot ?? null,
    topHolders: h?.map((x) => ({ percentage: num(x.percentage), label: x.label })) ?? null,
    mainPoolLiquidityUsd: pickMainPool(p, address)?.liquidityUsd ?? null,
    oldestPoolCreatedAt: oldestPoolCreatedAt(p),
    gtScore: i?.gt_score ?? null,
    pumpFunLaunch: isPumpFunLaunch({
      address,
      hasLaunchpad: !!i?.launchpad_details,
      poolDexIds: p.map((x) => x.dex?.id),
    }),
    now,
  };
}

/**
 * Request timestamp for age calculations. Awaits `connection()` so the value
 * is read at request time, never baked into a prerender, and stays out of
 * component bodies for render purity.
 */
export async function requestNow(): Promise<number> {
  await connection();
  return Date.now();
}
