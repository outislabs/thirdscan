import { num } from "@/lib/coingecko/normalize";
import type { JsonApiList, PoolResource, TokenResource } from "@/lib/coingecko/types";
import type { WatchlistItem } from "@/lib/user-data/validate";

/** One watchlist row: the saved token plus live market data (null where unavailable). */
export interface WatchlistRow extends WatchlistItem {
  priceUsd: number | null;
  /** 24h price change of the token's main pool, %. */
  change24hPct: number | null;
  /** Liquidity across all the token's pools. */
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  safety: { score: number | null; rating: string } | null;
}

/**
 * Saved items (in the user's order) merged with `/tokens/multi?include=top_pools`
 * responses and safety scores. Live names and images win over the ones saved
 * when the token was starred. Pure.
 */
export function watchlistRows(
  items: WatchlistItem[],
  responses: JsonApiList<TokenResource>[],
  safety: Map<string, { score: number | null; rating: string }>,
): WatchlistRow[] {
  const tokens = new Map<string, TokenResource>();
  const pools = new Map<string, PoolResource>();
  for (const r of responses) {
    for (const t of r.data) tokens.set(t.attributes.address, t);
    for (const inc of r.included ?? []) if (inc.type === "pool") pools.set(inc.id, inc as PoolResource);
  }
  return items.map((it) => {
    const t = tokens.get(it.address);
    const a = t?.attributes;
    const mainPool = t?.relationships?.top_pools?.data?.[0];
    const pool = mainPool ? pools.get(mainPool.id) : undefined;
    const image = a?.image_url && !a.image_url.includes("missing") ? a.image_url : null;
    return {
      ...it,
      symbol: a?.symbol || it.symbol,
      name: a?.name || it.name,
      imageUrl: image ?? it.imageUrl,
      priceUsd: a ? num(a.price_usd) : null,
      change24hPct: pool ? num(pool.attributes.price_change_percentage?.h24) : null,
      liquidityUsd: a ? num(a.total_reserve_in_usd) : null,
      volume24hUsd: a ? num(a.volume_usd?.h24) : null,
      safety: safety.get(it.address) ?? null,
    };
  });
}
