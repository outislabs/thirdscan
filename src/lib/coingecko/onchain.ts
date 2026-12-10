import "server-only";

import { getNetwork, type NetworkId } from "@/lib/networks";
import { cgFetch, TTL } from "./client";
import {
  normalizePools,
  normalizeSearchTokens,
  normalizeTrades,
  type PoolRow,
  type TokenSearchResult,
  type TradeRow,
} from "./normalize";
import type {
  JsonApiList,
  JsonApiOne,
  OhlcvResponse,
  OhlcvTimeframe,
  PoolInclude,
  PoolResource,
  TokenInfoResource,
  TokenResource,
  TopHoldersResource,
  TradeResource,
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
export function getTokens(
  network: NetworkId,
  addresses: string[],
  opts: { revalidate?: number; includeTopPools?: boolean } = {},
) {
  const { onchainId } = getNetwork(network);
  if (addresses.length === 0) return Promise.resolve({ data: [] } as JsonApiList<TokenResource>);
  if (addresses.length > 30) throw new RangeError("getTokens accepts at most 30 addresses");
  const joined = addresses.map(encodeURIComponent).join(",");
  return cgFetch<JsonApiList<TokenResource>>(
    `/onchain/networks/${onchainId}/tokens/multi/${joined}`,
    {
      // top_pools adds each token's main pool (with its price change) to `included`.
      ...(opts.includeTopPools ? { params: { include: "top_pools" } } : {}),
      revalidate: opts.revalidate ?? TTL.onchain,
      tags: [`tokens:${network}`],
    },
  );
}

/**
 * Token metadata: socials, GT score, holders summary, mint/freeze authority,
 * honeypot flag (`/onchain/networks/{network}/tokens/{address}/info`).
 */
export function getTokenInfo(network: NetworkId, address: string) {
  const { onchainId } = getNetwork(network);
  return cgFetch<JsonApiOne<TokenInfoResource>>(
    `/onchain/networks/${onchainId}/tokens/${encodeURIComponent(address)}/info`,
    { revalidate: TTL.tokenInfo, tags: [`token-info:${network}:${address}`] },
  );
}

/** Top pools for a token, ranked by liquidity + 24h volume (`/tokens/{address}/pools`). */
export async function getTokenPools(
  network: NetworkId,
  address: string,
  opts: PoolListOptions = {},
): Promise<PoolRow[]> {
  const { onchainId } = getNetwork(network);
  const res = await cgFetch<JsonApiList<PoolResource>>(
    `/onchain/networks/${onchainId}/tokens/${encodeURIComponent(address)}/pools`,
    {
      params: poolParams(opts),
      revalidate: TTL.onchain,
      tags: [`token-pools:${network}:${address}`],
    },
  );
  return normalizePools(res);
}

/** Top holders, with labels such as "LP" (Analyst plan+, beta). Max 40 on Solana. */
export function getTopHolders(network: NetworkId, address: string, count = 20) {
  const { onchainId } = getNetwork(network);
  const holders = Math.max(1, Math.min(count, network === "solana" ? 40 : 50));
  return cgFetch<JsonApiOne<TopHoldersResource>>(
    `/onchain/networks/${onchainId}/tokens/${encodeURIComponent(address)}/top_holders`,
    {
      params: { holders },
      revalidate: TTL.holders,
      tags: [`token-holders:${network}:${address}`],
    },
  );
}

export interface OhlcvOptions {
  timeframe: OhlcvTimeframe;
  aggregate: number;
  limit: number;
  /** Which side of the pool to price: "base", "quote", or a token address. */
  token?: string;
  /** Data cache seconds (default TTL.ohlcv). */
  revalidate?: number;
}

/** Pool OHLCV candles in USD, newest first (`/pools/{pool}/ohlcv/{timeframe}`). */
export function getPoolOhlcv(network: NetworkId, pool: string, opts: OhlcvOptions) {
  const { onchainId } = getNetwork(network);
  return cgFetch<OhlcvResponse>(
    `/onchain/networks/${onchainId}/pools/${encodeURIComponent(pool)}/ohlcv/${opts.timeframe}`,
    {
      params: {
        aggregate: opts.aggregate,
        limit: opts.limit,
        currency: "usd",
        token: opts.token,
      },
      revalidate: opts.revalidate ?? TTL.ohlcv,
      tags: [`ohlcv:${network}:${pool}`],
    },
  );
}

/**
 * Token OHLCV in USD from the token's most liquid pool, newest first
 * (`/tokens/{address}/ohlcv/{timeframe}`). Uncached by default: callers
 * that use it (the sector backfill) run once.
 */
export function getTokenOhlcv(
  network: NetworkId,
  address: string,
  opts: { timeframe: OhlcvTimeframe; limit: number; revalidate?: number },
) {
  const { onchainId } = getNetwork(network);
  return cgFetch<OhlcvResponse>(
    `/onchain/networks/${onchainId}/tokens/${encodeURIComponent(address)}/ohlcv/${opts.timeframe}`,
    {
      params: { aggregate: 1, limit: opts.limit, currency: "usd" },
      revalidate: opts.revalidate ?? 0,
      tags: [`token-ohlcv:${network}:${address}`],
    },
  );
}

/**
 * Search tokens by name, symbol or address on one network, via pool search
 * (`/onchain/search/pools`). Returns unique tokens that match the query.
 */
export async function searchTokens(
  network: NetworkId,
  query: string,
  limit = 8,
): Promise<TokenSearchResult[]> {
  const { onchainId } = getNetwork(network);
  const res = await cgFetch<JsonApiList<PoolResource>>("/onchain/search/pools", {
    params: { query, network: onchainId, include: "base_token,quote_token" },
    revalidate: TTL.search,
    tags: [`search:${network}`],
  });
  return normalizeSearchTokens(res, query, limit);
}

/**
 * Pools created in the last `maxAgeHours` with at least `minLiquidityUsd`,
 * newest first, via the pool megafilter (`/onchain/pools/megafilter`). One
 * call covers what would take dozens of `/new_pools` pages on Solana.
 */
export async function getRecentPoolsWithLiquidity(
  network: NetworkId,
  opts: { minLiquidityUsd: number; maxAgeHours: number; page?: number },
): Promise<PoolRow[]> {
  const { onchainId } = getNetwork(network);
  const res = await cgFetch<JsonApiList<PoolResource>>("/onchain/pools/megafilter", {
    params: {
      networks: onchainId,
      reserve_in_usd_min: opts.minLiquidityUsd,
      pool_created_hour_max: opts.maxAgeHours,
      sort: "pool_created_at_desc",
      include: DEFAULT_POOL_INCLUDE.join(","),
      page: opts.page && opts.page > 1 ? opts.page : undefined,
    },
    revalidate: TTL.onchain,
    tags: [`pools:megafilter:${network}`],
  });
  return normalizePools(res);
}

/**
 * One page (20 pools) of the pool megafilter with arbitrary filters, for the
 * query engine. Callers build `params` (see lib/query/rank.ts); the network
 * is part of them.
 */
export async function getPoolsMegafilter(
  params: Record<string, string | number | undefined>,
  revalidate: number = TTL.onchain,
): Promise<PoolRow[]> {
  const res = await cgFetch<JsonApiList<PoolResource>>("/onchain/pools/megafilter", {
    params,
    revalidate,
    tags: ["pools:megafilter:query"],
  });
  return normalizePools(res);
}

/**
 * A pool's trades in the last 24h (up to 300) of at least `minUsd`, newest
 * first (`/onchain/networks/{network}/pools/{pool}/trades`).
 */
export async function getPoolTrades(network: NetworkId, pool: string, minUsd: number): Promise<TradeRow[]> {
  const { onchainId } = getNetwork(network);
  const res = await cgFetch<JsonApiList<TradeResource>>(
    `/onchain/networks/${onchainId}/pools/${encodeURIComponent(pool)}/trades`,
    {
      params: { trade_volume_in_usd_greater_than: minUsd },
      revalidate: TTL.onchain,
      tags: [`trades:${network}:${pool}`],
    },
  );
  return normalizeTrades(res);
}
