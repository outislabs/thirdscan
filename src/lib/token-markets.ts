import "server-only";

import { unstable_rethrow } from "next/navigation";
import { getTokens, num } from "@/lib/coingecko";
import type { TokenResource } from "@/lib/coingecko/types";
import type { NetworkId } from "@/lib/networks";

/** Solana DEX data for one token, from `/tokens/multi`. */
export interface TokenMarket {
  symbol: string | null;
  name: string | null;
  priceUsd: number | null;
  volume24hUsd: number | null;
  liquidityUsd: number | null;
  fdvUsd: number | null;
  /** Null for tokens CoinGecko hasn't verified. */
  marketCapUsd: number | null;
  imageUrl: string | null;
}

const MULTI_MAX = 30;

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function toTokenMarket(t: TokenResource): TokenMarket {
  const a = t.attributes;
  return {
    symbol: a.symbol || null,
    name: a.name || null,
    priceUsd: num(a.price_usd),
    volume24hUsd: num(a.volume_usd?.h24),
    liquidityUsd: num(a.total_reserve_in_usd),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    imageUrl: a.image_url && !a.image_url.includes("missing") ? a.image_url : null,
  };
}

/**
 * Onchain data for many tokens, 30 per call, all in parallel. Addresses are
 * de-duplicated and sorted first so the same set always produces the same
 * requests, and therefore the same cache entries (the stock radar and the
 * sectors page share them). Failed chunks are skipped; throws only if every
 * chunk failed.
 */
export async function loadTokenMarkets(
  network: NetworkId,
  addresses: string[],
  revalidate: number,
): Promise<Map<string, TokenMarket>> {
  const sorted = [...new Set(addresses)].sort();
  const results = await Promise.allSettled(
    chunks(sorted, MULTI_MAX).map((c) => getTokens(network, c, { revalidate })),
  );
  const out = new Map<string, TokenMarket>();
  let firstError: unknown = null;
  for (const r of results) {
    if (r.status === "rejected") {
      unstable_rethrow(r.reason);
      firstError ??= r.reason;
      continue;
    }
    for (const t of r.value.data) out.set(t.attributes.address, toTokenMarket(t));
  }
  if (firstError && out.size === 0) throw firstError;
  return out;
}
