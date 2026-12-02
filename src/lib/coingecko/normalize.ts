import type {
  DexResource,
  IncludedResource,
  JsonApiList,
  NumStr,
  PoolResource,
  TokenResource,
} from "./types";

/** Flat, numeric view of a pool for UI tables. Safe to pass to the client. */
export interface PoolRow {
  id: string;
  address: string;
  name: string;
  dex: { id: string; name: string } | null;
  baseToken: TokenRef | null;
  quoteToken: TokenRef | null;
  priceUsd: number | null;
  priceChange: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
  volume24hUsd: number | null;
  liquidityUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  txns24h: { buys: number; sells: number } | null;
  createdAt: string | null;
}

export interface TokenRef {
  id: string;
  address: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  coingeckoId: string | null;
}

export function num(v: NumStr | number | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function indexIncluded(included: IncludedResource[] | undefined) {
  const map = new Map<string, IncludedResource>();
  for (const r of included ?? []) map.set(`${r.type}:${r.id}`, r);
  return map;
}

/** Strip the `{network}_` prefix GeckoTerminal puts on resource IDs. */
function addressFromId(id: string): string {
  const i = id.indexOf("_");
  return i === -1 ? id : id.slice(i + 1);
}

function toTokenRef(id: string, res: TokenResource | undefined): TokenRef {
  return {
    id,
    address: res?.attributes.address ?? addressFromId(id),
    name: res?.attributes.name ?? "",
    symbol: res?.attributes.symbol ?? "",
    imageUrl: res?.attributes.image_url ?? null,
    coingeckoId: res?.attributes.coingecko_coin_id ?? null,
  };
}

export function normalizePools(res: JsonApiList<PoolResource>): PoolRow[] {
  const inc = indexIncluded(res.included);

  return res.data.map((p) => {
    const a = p.attributes;
    const rel = p.relationships ?? {};

    const tokenRef = (ref?: { data: { id: string } | null }) => {
      if (!ref?.data) return null;
      return toTokenRef(ref.data.id, inc.get(`token:${ref.data.id}`) as TokenResource | undefined);
    };

    const dexId = rel.dex?.data?.id;
    const dexRes = dexId ? (inc.get(`dex:${dexId}`) as DexResource | undefined) : undefined;
    const tx = a.transactions?.h24;

    return {
      id: p.id,
      address: a.address,
      name: a.name,
      dex: dexId ? { id: dexId, name: dexRes?.attributes.name ?? dexId } : null,
      baseToken: tokenRef(rel.base_token),
      quoteToken: tokenRef(rel.quote_token),
      priceUsd: num(a.base_token_price_usd),
      priceChange: {
        m5: num(a.price_change_percentage?.m5),
        h1: num(a.price_change_percentage?.h1),
        h6: num(a.price_change_percentage?.h6),
        h24: num(a.price_change_percentage?.h24),
      },
      volume24hUsd: num(a.volume_usd?.h24),
      liquidityUsd: num(a.reserve_in_usd),
      fdvUsd: num(a.fdv_usd),
      marketCapUsd: num(a.market_cap_usd),
      txns24h: tx ? { buys: tx.buys, sells: tx.sells } : null,
      createdAt: a.pool_created_at,
    };
  });
}
