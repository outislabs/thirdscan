import "server-only";

import { getNetwork, type NetworkId } from "@/lib/networks";
import { cgFetch, TTL } from "./client";
import { normalizePools, type PoolRow } from "./normalize";
import type {
  JsonApiList,
  JsonApiOne,
  PoolInclude,
  PoolResource,
  TokenResource,
  TrendingDuration,
} from "./types";

/** Onchain (GeckoTerminal) data, keyed by network. */

export interface PoolListOptions {
  include?: PoolInclude[];
  page?: number;
}

export interface TrendingPoolOptions extends PoolListOptions {
  duration?: TrendingDuration;
}

const DEFAULT_POOL_INCLUDE: PoolInclude[] = ["base_token", "quote_token", "dex"];

function poolParams({ include = DEFAULT_POOL_INCLUDE, page }: PoolListOptions) {
  return {
    include: include.length ? include.join(",") : undefined,
    page: page && page > 1 ? page : undefined,
  };
}

/** Raw trending pools on a network (`/onchain/networks/{network}/trending_pools`). */
export function getTrendingPoolsRaw(network: NetworkId, opts: TrendingPoolOptions = {}) {
  const { onchainId } = getNetwork(network);
  return cgFetch<JsonApiList<PoolResource>>(
    `/onchain/networks/${onchainId}/trending_pools`,
    {
      params: { ...poolParams(opts), duration: opts.duration },
      revalidate: TTL.onchain,
      tags: [`pools:trending:${network}`],
    },
  );
}

/** Trending pools as flat `PoolRow`s. */
export async function getTrendingPools(
  network: NetworkId,
  opts: TrendingPoolOptions = {},
): Promise<PoolRow[]> {
  return normalizePools(await getTrendingPoolsRaw(network, opts));
}

/** Raw newest pools on a network, created in the last 48h (`/new_pools`). */
export function getNewPoolsRaw(network: NetworkId, opts: PoolListOptions = {}) {
  const { onchainId } = getNetwork(network);
  return cgFetch<JsonApiList<PoolResource>>(
    `/onchain/networks/${onchainId}/new_pools`,
    {
      params: poolParams(opts),
      revalidate: TTL.onchain,
      tags: [`pools:new:${network}`],
    },
  );
}

export async function getNewPools(
  network: NetworkId,
  opts: PoolListOptions = {},
): Promise<PoolRow[]> {
  return normalizePools(await getNewPoolsRaw(network, opts));
}

/** Onchain token data by address (`/onchain/networks/{network}/tokens/{address}`). */
export function getToken(
  network: NetworkId,
  address: string,
  opts: { includeTopPools?: boolean } = {},
) {
  const { onchainId } = getNetwork(network);
  return cgFetch<JsonApiOne<TokenResource, PoolResource>>(
    `/onchain/networks/${onchainId}/tokens/${encodeURIComponent(address)}`,
    {
      params: { include: opts.includeTopPools ? "top_pools" : undefined },
      revalidate: TTL.onchain,
      tags: [`token:${network}:${address}`],
    },
  );
}

/** Up to 30 tokens in one call (`/tokens/multi/{addresses}`). */
export function getTokens(network: NetworkId, addresses: string[]) {
  const { onchainId } = getNetwork(network);
  if (addresses.length === 0) return Promise.resolve({ data: [] } as JsonApiList<TokenResource>);
  if (addresses.length > 30) throw new RangeError("getTokens accepts at most 30 addresses");
  const joined = addresses.map(encodeURIComponent).join(",");
  return cgFetch<JsonApiList<TokenResource>>(
    `/onchain/networks/${onchainId}/tokens/multi/${joined}`,
    { revalidate: TTL.onchain, tags: [`tokens:${network}`] },
  );
}
