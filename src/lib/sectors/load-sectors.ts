import "server-only";

import { unstable_rethrow } from "next/navigation";
import {
  getCategoryCoinsAll,
  getCoinContractMap,
  getOnchainCategoryPools,
  TTL,
  type CoinMarketRow,
} from "@/lib/coingecko";
import { getNetwork, type NetworkId } from "@/lib/networks";
import { loadStockScreen } from "@/lib/stocks/load-radar";
import { loadStockUniverse } from "@/lib/stocks/load-universe";
import { loadTokenMarkets, type TokenMarket } from "@/lib/token-markets";
import {
  buildSectorOverview,
  SECTORS,
  type SectorId,
  type SectorMember,
  type SectorOverview,
  type TokenActivity,
} from "./sectors";

/** GeckoTerminal category pages to read (20 pools each, by 24h volume). */
const ONCHAIN_CATEGORY_PAGES = 5;
/** Pages of 250 per CoinGecko category (by market cap). */
const CATEGORY_PAGES = 4;
/** tokenized-stock is a large category (~1,900 coins across chains). */
const STOCK_CATEGORY_PAGES = 8;

function toMember(address: string, coin: CoinMarketRow | null): SectorMember {
  return {
    address,
    coinId: coin?.id ?? null,
    marketCapUsd: coin?.market_cap ?? null,
    change24hPct: coin?.price_change_percentage_24h_in_currency ?? null,
    change7dPct: coin?.price_change_percentage_7d_in_currency ?? null,
  };
}

/** Coins from CoinGecko categories that have a contract on the network. */
async function categoryMembers(categories: string[], contracts: Record<string, string>, pages = CATEGORY_PAGES) {
  const lists = await Promise.all(categories.map((c) => getCategoryCoinsAll(c, pages)));
  return lists.flat().flatMap((coin) => (contracts[coin.id] ? [toMember(contracts[coin.id], coin)] : []));
}

/** Base tokens of a GeckoTerminal category's top pools on the network. */
async function onchainCategoryMembers(categoryId: string, onchainId: string): Promise<SectorMember[]> {
  const pages = await Promise.allSettled(
    Array.from({ length: ONCHAIN_CATEGORY_PAGES }, (_, i) => getOnchainCategoryPools(categoryId, i + 1)),
  );
  const out: SectorMember[] = [];
  for (const p of pages) {
    if (p.status === "rejected") {
      unstable_rethrow(p.reason);
      continue;
    }
    for (const pool of p.value.data) {
      if (!pool.id.startsWith(`${onchainId}_`)) continue;
      const ref = pool.relationships?.base_token?.data?.id;
      if (ref) out.push(toMember(ref.slice(ref.indexOf("_") + 1), null));
    }
  }
  return out;
}

const toActivity = (m: TokenMarket): TokenActivity => ({
  symbol: m.symbol ?? "?",
  name: m.name ?? m.symbol ?? "",
  imageUrl: m.imageUrl,
  volume24hUsd: m.volume24hUsd,
  liquidityUsd: m.liquidityUsd,
});

/** Who belongs to each sector. CoinGecko calls are cached 15 min-1 day. */
export async function loadSectorMembers(network: NetworkId): Promise<Record<SectorId, SectorMember[]>> {
  const { onchainId } = getNetwork(network);
  const [contracts, universe, stockCoins] = await Promise.all([
    getCoinContractMap(network),
    loadStockUniverse(network),
    getCategoryCoinsAll("tokenized-stock", STOCK_CATEGORY_PAGES),
  ]);

  const members = {} as Record<SectorId, SectorMember[]>;
  const stockCoinById = new Map(stockCoins.map((c) => [c.id, c]));
  members.stocks = universe.map((t) => toMember(t.address, stockCoinById.get(t.coinId) ?? null));

  await Promise.all(
    SECTORS.filter((s) => s.id !== "stocks").map(async (s) => {
      const [fromCategories, fromOnchain] = await Promise.all([
        categoryMembers(s.coingeckoCategories, contracts),
        Promise.all(s.onchainCategories.map((c) => onchainCategoryMembers(c, onchainId))).then((x) => x.flat()),
      ]);
      members[s.id] = [...fromCategories, ...fromOnchain];
    }),
  );
  return members;
}

export interface SectorData {
  members: Record<SectorId, SectorMember[]>;
  activity: Map<string, TokenActivity>;
  overview: SectorOverview;
}

/**
 * Today's sector data: members, then Solana DEX volume for every member
 * (stock tokens reuse the radar's cached screen; the rest are cached 30 min).
 */
export async function loadSectorData(network: NetworkId): Promise<SectorData> {
  const members = await loadSectorMembers(network);
  const stockAddresses = new Set(members.stocks.map((m) => m.address));
  const others = [
    ...new Set(
      SECTORS.filter((s) => s.id !== "stocks")
        .flatMap((s) => members[s.id])
        .map((m) => m.address)
        .filter((a) => !stockAddresses.has(a)),
    ),
  ];
  const [stockMarkets, otherMarkets] = await Promise.all([
    loadStockScreen(network, members.stocks),
    loadTokenMarkets(network, others, TTL.sectorVolumes),
  ]);
  const activity = new Map<string, TokenActivity>();
  for (const [a, m] of [...stockMarkets, ...otherMarkets]) activity.set(a, toActivity(m));
  return { members, activity, overview: buildSectorOverview(members, activity) };
}

export async function loadSectorOverview(network: NetworkId): Promise<SectorOverview> {
  return (await loadSectorData(network)).overview;
}
