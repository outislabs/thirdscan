import "server-only";

import { unstable_cache } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getPoolsMegafilter, TTL } from "@/lib/coingecko";
import type { PoolRow } from "@/lib/coingecko/normalize";
import { DEFAULT_NETWORK, getNetwork } from "@/lib/networks";
import { computeSafety, type Rating } from "@/lib/safety";
import { loadSectorMembers } from "@/lib/sectors/load-sectors";
import { SECTORS, type SectorId, type SectorMember } from "@/lib/sectors/sectors";
import { SIGNALS_CONFIG } from "@/lib/signals/config";
import { projectedShare } from "@/lib/signals/schedule";
import { readRuns } from "@/lib/signals/store";
import { loadStockRadarSnapshot } from "@/lib/stocks/load-radar";
import type { RadarData } from "@/lib/stocks/radar";
import { loadSafetyInput } from "@/lib/token-data";
import { loadTokenMarkets, type TokenMarket } from "@/lib/token-markets";
import {
  applyFilters,
  collapseCopycats,
  MAX_SECTOR_CANDIDATES,
  megafilterParams,
  MIN_POOL_LIQUIDITY_USD,
  needsMatureChange,
  PRESSURE_SHARE,
  MAX_TOPUP_PAGES,
  needsMorePages,
  poolPages,
  sortsBusiest,
  rankSectorMembers,
  rowsFromPools,
  rowsFromSector,
  rowsFromStocks,
  sortRows,
} from "./rank";
import { canonicalKey, changeWindowOf, type QueryFilters } from "./schema";
import type { QueryResult, QueryRoute, ResultRow } from "./types";

/**
 * Runs a validated filter set against CoinGecko data, server-side:
 * - pools: the onchain pool megafilter (1-3 calls), for most questions;
 * - sector: cached sector membership + one `/tokens/multi` call per 30 members;
 * - stocks: the stocks radar (cached and shared with /stocks).
 * Then the safety score for the top results (3 calls per token, cached 1 h).
 * Identical queries are cached for 10 minutes (`runQuery`).
 */

export const QUERY_TTL_SECONDS = 10 * 60;
const SAFETY_TTL_SECONDS = 60 * 60;
const MEMBERS_TTL_SECONDS = 6 * 60 * 60;
/** Results that get a safety score; fewer when the CoinGecko budget is running hot. */
export const SAFETY_TOP = 10;
export const SAFETY_TOP_LOW_BUDGET = 5;
/** Extra candidates scored when the question sets a safety minimum, to fill the list. */
const SAFETY_EXTRA = 5;
const LOW_BUDGET_SHARE = 0.8;

export interface SafetyLite {
  score: number | null;
  rating: Rating;
}

export interface QueryDeps {
  megafilter(params: Record<string, string | number | undefined>): Promise<PoolRow[]>;
  sectorMembers(): Promise<Record<SectorId, SectorMember[]>>;
  tokenMarkets(addresses: string[]): Promise<Map<string, TokenMarket>>;
  stockRadar(): Promise<RadarData>;
  safety(address: string): Promise<SafetyLite>;
  /** Projected share of the monthly CoinGecko budget, or null if unknown. */
  budgetShare(): Promise<number | null>;
  now(): number;
}

const network = DEFAULT_NETWORK;

/** Who's in each sector, cached 6 hours (membership changes slowly). */
const cachedSectorMembers = unstable_cache(() => loadSectorMembers(network), ["query-sector-members-v1"], {
  revalidate: MEMBERS_TTL_SECONDS,
});

/** One token's safety score, cached 1 hour per token. */
const cachedSafety = unstable_cache(
  async (address: string): Promise<SafetyLite> => {
    const r = computeSafety(await loadSafetyInput(network, address, Date.now()));
    return { score: r.score, rating: r.rating };
  },
  ["query-safety-v1"],
  { revalidate: SAFETY_TTL_SECONDS },
);

/** The same cached score, for the watchlist. */
export const tokenSafety = (address: string) => cachedSafety(address);

export const defaultDeps: QueryDeps = {
  megafilter: (params) => getPoolsMegafilter(params, TTL.onchain),
  sectorMembers: cachedSectorMembers,
  tokenMarkets: (addresses) => loadTokenMarkets(network, addresses, 120),
  // The snapshot the signals job keeps filled: never a cold radar build on a question.
  stockRadar: () => loadStockRadarSnapshot(network),
  safety: cachedSafety,
  async budgetShare() {
    try {
      const b = (await readRuns({ timeoutMs: 2_000 })).budget.stats;
      if (!b) return null;
      return projectedShare(b, b.monthlyCredits ?? SIGNALS_CONFIG.budget.monthlyCredits);
    } catch (err) {
      unstable_rethrow(err);
      return null;
    }
  },
  now: Date.now,
};

const compact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumSignificantDigits: 3 });
const sectorName = (id: SectorId) => SECTORS.find((s) => s.id === id)!.name;

/** How long a pool query waits for sector labels; a cold membership load keeps going in the background. */
const LABEL_WAIT_MS = 2_500;

/** Membership as a lookup, tolerating a failed or slow load (sector labels are optional on pool queries). */
async function memberIndex(deps: QueryDeps, waitMs?: number) {
  try {
    const load = deps.sectorMembers();
    const members =
      waitMs === undefined
        ? await load
        : await Promise.race([load, new Promise<null>((resolve) => setTimeout(() => resolve(null), waitMs))]);
    if (!members) {
      load.catch(() => {}); // finishes in the background and fills the cache
      return null;
    }
    const sectorOf = new Map<string, SectorId>();
    // Crypto sectors first so a token in two keeps its crypto sector; stocks last.
    for (const s of [...SECTORS].sort((a, b) => Number(a.id === "stocks") - Number(b.id === "stocks"))) {
      for (const m of members[s.id] ?? []) if (!sectorOf.has(m.address)) sectorOf.set(m.address, s.id);
    }
    return { members, sectorOf, stocks: new Set((members.stocks ?? []).map((m) => m.address)) };
  } catch (err) {
    unstable_rethrow(err);
    return null;
  }
}

async function poolRoute(f: QueryFilters, deps: QueryDeps, now: number, notes: string[]): Promise<ResultRow[]> {
  const { onchainId } = getNetwork(network);
  const planned = poolPages(f);
  const fetchPages = (from: number, count: number) =>
    Promise.all(Array.from({ length: count }, (_, i) => deps.megafilter(megafilterParams(f, onchainId, from + i))));
  const [index, first] = await Promise.all([memberIndex(deps, LABEL_WAIT_MS), fetchPages(1, planned)]);
  const pools = first.flat();
  const sectorOf = (a: string) => index?.sectorOf.get(a) ?? null;
  let fetched = planned;
  let lastPageSize = first.at(-1)?.length ?? 0;
  let rows = applyFilters(rowsFromPools(pools, f, sectorOf, now), f, index?.stocks);
  // Top up two pages at a time while filtering leaves too few rows.
  while (needsMorePages(rows.length, f, fetched, lastPageSize)) {
    const more = await fetchPages(fetched + 1, Math.max(1, Math.min(2, MAX_TOPUP_PAGES - fetched)));
    fetched += more.length;
    lastPageSize = more.at(-1)?.length ?? 0;
    pools.push(...more.flat());
    rows = applyFilters(rowsFromPools(pools, f, sectorOf, now), f, index?.stocks);
  }
  notes.push(
    f.liquidityUsd
      ? "Only pools with real two-way trading."
      : `Only pools with at least ${compact.format(MIN_POOL_LIQUIDITY_USD)} liquidity and real two-way trading.`,
  );
  if (sortsBusiest(f)) notes.push(`Ranked by ${f.sort.key === "fdv" ? "FDV" : "liquidity"} among the ${fetched * 20} busiest pools: the deepest pools by raw numbers are mostly lookalike tokens with fake liquidity.`);
  if (f.pressure) {
    notes.push(
      `Ranked by ${f.pressure.side === "buy" ? "buyers'" : "sellers'"} share of unique wallets over the last ${f.pressure.window === "1h" ? "hour" : "24 hours"}, among the ${fetched * 20} busiest pools with at least 100 trades. "Strong" means ${PRESSURE_SHARE}% or more.`,
    );
  }
  if (needsMatureChange(f)) notes.push(`Pools younger than ${changeWindowOf(f) === "24h" ? "a day" : changeWindowOf(f)} are left out: their change is since launch.`);
  if (!index) notes.push(f.universe === "crypto" ? "Sector data is loading, so stock tokens may appear and sectors aren't labelled." : "Sector data is loading, so sectors aren't labelled.");
  return rows;
}

async function sectorRoute(f: QueryFilters, deps: QueryDeps, notes: string[]): Promise<ResultRow[]> {
  const members = await deps.sectorMembers();
  const tagged = f.sectors.flatMap((sector) => (members[sector] ?? []).map((member) => ({ member, sector })));
  const ranked = rankSectorMembers(tagged, f);
  const candidates = ranked.slice(0, MAX_SECTOR_CANDIDATES);
  if (ranked.length > candidates.length) {
    notes.push(`Looked at the top ${candidates.length} of ${ranked.length} ${f.sectors.map(sectorName).join(" and ")} tokens by ${f.sort.key === "change" ? "price change" : "market cap"}.`);
  }
  const markets = await deps.tokenMarkets(candidates.map((c) => c.member.address));
  if (!f.liquidityUsd) notes.push(`Only tokens with at least ${compact.format(MIN_POOL_LIQUIDITY_USD)} liquidity.`);
  return applyFilters(rowsFromSector(candidates, markets, f), { ...f, liquidityUsd: f.liquidityUsd ?? { min: MIN_POOL_LIQUIDITY_USD } });
}

async function stockRoute(f: QueryFilters, deps: QueryDeps, notes: string[]): Promise<ResultRow[]> {
  const radar = await deps.stockRadar();
  notes.push(
    radar.reference === "live"
      ? "Stock tokens are compared with the live stock price."
      : "The US market is closed: stock tokens are compared with the last close.",
  );
  return applyFilters(rowsFromStocks(radar.rows), f);
}

/** Score the top results and apply the safety filter or sort. */
async function scoreSafety(rows: ResultRow[], f: QueryFilters, deps: QueryDeps, notes: string[]): Promise<ResultRow[]> {
  const share = await deps.budgetShare();
  const top = share !== null && share > LOW_BUDGET_SHARE ? SAFETY_TOP_LOW_BUDGET : SAFETY_TOP;
  const wantsSafety = f.minSafety !== undefined || f.sort.key === "safety";
  const n = Math.min(rows.length, wantsSafety ? top + SAFETY_EXTRA : Math.min(top, f.limit));
  const scored = await Promise.all(
    rows.slice(0, n).map(async (r) => {
      try {
        return { ...r, safety: await deps.safety(r.address) };
      } catch (err) {
        unstable_rethrow(err);
        return r; // unscored: shown as "—"
      }
    }),
  );
  if (!wantsSafety) {
    if (rows.length > n) notes.push(`Safety scored for the top ${n} results.`);
    return [...scored, ...rows.slice(n)];
  }
  notes.push(`Safety is scored for the first ${n} matches only (each score costs 3 data calls).`);
  let out = scored;
  if (f.minSafety !== undefined) out = out.filter((r) => r.safety?.score != null && r.safety.score >= f.minSafety!);
  return sortRows(out, f);
}

export async function executeQuery(f: QueryFilters, deps: QueryDeps = defaultDeps): Promise<QueryResult> {
  const now = deps.now();
  const notes: string[] = [];
  const route: QueryRoute = f.universe === "stocks" ? "stocks" : f.sectors.length > 0 ? "sector" : "pools";
  const matchedRows =
    route === "stocks" ? await stockRoute(f, deps, notes) : route === "sector" ? await sectorRoute(f, deps, notes) : await poolRoute(f, deps, now, notes);

  let rows = sortRows(matchedRows, f);
  if (route === "pools") {
    const c = collapseCopycats(rows);
    rows = c.rows;
    if (c.hidden > 0) notes.push(`Hid ${c.hidden} copycat ${c.hidden === 1 ? "token" : "tokens"} sharing a symbol with a result shown.`);
  }
  const matched = rows.length;
  if (route !== "stocks" && rows.length > 0) rows = await scoreSafety(rows, f, deps, notes);
  return { filters: f, route, rows: rows.slice(0, f.limit), matched: f.minSafety !== undefined ? rows.length : matched, notes, generatedAt: now };
}

/**
 * Cached for 10 minutes per filter set (errors aren't cached). The canonical
 * key is the only argument, so equal filters always share an entry.
 */
const cachedQuery = unstable_cache((key: string) => executeQuery(JSON.parse(key) as QueryFilters), ["ask-query-v1"], {
  revalidate: QUERY_TTL_SECONDS,
});

export function runQuery(f: QueryFilters): Promise<QueryResult> {
  return cachedQuery(canonicalKey(f));
}
