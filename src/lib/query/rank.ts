import type { PoolRow } from "@/lib/coingecko/normalize";
import type { SectorId, SectorMember } from "@/lib/sectors/sectors";
import { SIGNALS_CONFIG } from "@/lib/signals/config";
import type { RadarRow } from "@/lib/stocks/radar";
import type { TokenMarket } from "@/lib/token-markets";
import { changeWindowOf, type QueryFilters, type Range } from "./schema";
import type { ResultRow } from "./types";

/**
 * The pure half of the query engine: CoinGecko parameters for a filter set,
 * mapping each data source to result rows, the filters CoinGecko can't apply
 * itself, and ranking. No I/O, so all of it is unit tested.
 */

/** Pools below this are mostly noise (dust pools with absurd % moves); applied unless the question sets liquidity. */
export const MIN_POOL_LIQUIDITY_USD = 10_000;
/** Real two-way trading: at least this many sells in 24h (dead or one-sided pools fake their liquidity). */
export const MIN_SELLS_24H = 10;
/** Token page pools: a pool under this age holding more than YOUNG_POOL_MAX_LIQUIDITY_USD is treated as a lookalike. */
export const MIN_POOL_AGE_HOURS = 24;
export const YOUNG_POOL_MAX_LIQUIDITY_USD = 1_000_000;
/** And 24h volume of at least this share of liquidity: untraded "liquidity" is usually a parked supply at a made-up price. */
export const MIN_VOLUME_TO_LIQUIDITY = 0.01;
/** "Strong" pressure: the same bar as the pressure signal (70% of unique wallets on one side). */
export const PRESSURE_SHARE = SIGNALS_CONFIG.pressure.severity[0] * 100;
export const PRESSURE_MIN_TRADES = SIGNALS_CONFIG.pressure.minH1Trades;
/** Megafilter pages per query (20 pools each). */
export const MAX_POOL_PAGES = 3;
/**
 * Pages a pool query may grow to when filtering leaves fewer rows than the
 * limit: the busiest pools are mostly SOL, stablecoin and LST pairs that
 * aren't results, so one page can yield 3 tokens.
 */
export const MAX_TOPUP_PAGES = 6;
/** Pressure questions rank the busiest 120 pools by buy (or sell) share, so there's always an answer. */
export const PRESSURE_POOL_PAGES = 6;
/** Sector members looked up per query, by market cap (30 per call, so 5 calls). */
export const MAX_SECTOR_CANDIDATES = 150;

/**
 * Not answers to "which tokens…": quote and major tokens (the base of
 * SOL/USDC-type pools), stablecoins and yield-bearing dollars, and liquid
 * staking tokens (SOL with a staking wrapper).
 */
const EXCLUDED_SYMBOLS = new Set([
  "SOL", "WSOL", "BTC", "WBTC", "CBBTC", "ETH", "WETH",
  "USDC", "USDT", "PYUSD", "USDS", "USDG", "USD1", "EURC", "FDUSD", "DAI", "USDE", "SUSDE", "USDY", "USDH", "UXD", "SYRUPUSDC", "ONYC",
  "JITOSOL", "MSOL", "BSOL", "JUPSOL", "INF", "HSOL", "BNSOL", "DSOL", "VSOL", "STSOL", "JSOL", "PICOSOL", "BBSOL", "HUBSOL", "LAINESOL", "STRONGSOL",
]);

export const isExcludedSymbol = (symbol: string | null | undefined) => EXCLUDED_SYMBOLS.has((symbol ?? "").trim().toUpperCase());

const MEGAFILTER_WINDOW = { "5m": "m5", "1h": "h1", "6h": "h6", "24h": "h24" } as const;
/** A pool younger than the window reports its move since launch, not over the window. */
const WINDOW_HOURS = { "5m": 1, "1h": 1, "6h": 6, "24h": 24 } as const;

/** Whether price change drives this query (filter or sort), so young pools must be left out. */
export function needsMatureChange(f: QueryFilters): boolean {
  return Boolean((f.priceChange || f.sort.key === "change") && !f.ageHours && changeWindowOf(f) !== "7d");
}
const DURATION = { "5m": "5m", "1h": "1h", "6h": "6h", "24h": "24h" } as const;

type Params = Record<string, string | number | undefined>;

function rangeParams(prefix: string, r: Range | undefined): Params {
  return r ? { [`${prefix}_min`]: r.min, [`${prefix}_max`]: r.max } : {};
}

/** Filters only we can apply, or sorts CoinGecko doesn't have: scan more pages. */
export function poolPages(f: QueryFilters): number {
  if (f.pressure) return PRESSURE_POOL_PAGES;
  const postFiltered = Boolean(f.pressure || f.marketCapUsd || f.minSafety !== undefined || f.universe === "crypto");
  const clientSort = ["market_cap", "safety", "pressure"].includes(f.sort.key) || sortsBusiest(f);
  // One token can have several pools on a page, so ask for ~1.4× the limit.
  const base = Math.ceil((f.limit * 1.4) / 20);
  return Math.min(Math.max(base + (postFiltered || clientSort ? 2 : 0), 1), MAX_POOL_PAGES);
}

/**
 * Highest liquidity or FDV first is ranked here from the busiest pools: the
 * megafilter's own top by reserve or FDV is lookalike tokens with fake
 * liquidity (none of 200 pools survived the noise guards in Dec 2026).
 */
export const sortsBusiest = (f: QueryFilters) => (f.sort.key === "liquidity" || f.sort.key === "fdv") && f.sort.dir === "desc";

/** Whether to fetch more pages: too few rows so far, the last page was full, and the cap isn't reached. */
export function needsMorePages(rows: number, f: QueryFilters, fetched: number, lastPageSize: number): boolean {
  return rows < f.limit && lastPageSize >= 20 && fetched < MAX_TOPUP_PAGES;
}

/** `/onchain/pools/megafilter` parameters for page `page` (Solana only). */
export function megafilterParams(f: QueryFilters, onchainId: string, page: number): Params {
  const params: Params = {
    networks: onchainId,
    include: "base_token,quote_token,dex",
    page: page > 1 ? page : undefined,
    ...rangeParams("h24_volume_usd", f.volume24hUsd),
    ...rangeParams("reserve_in_usd", f.liquidityUsd ?? { min: MIN_POOL_LIQUIDITY_USD }),
    ...rangeParams("fdv_usd", f.fdvUsd),
    ...rangeParams("pool_created_hour", f.ageHours ?? (needsMatureChange(f) ? { min: WINDOW_HOURS[changeWindowOf(f) as keyof typeof WINDOW_HOURS] } : undefined)),
    sells_min: MIN_SELLS_24H,
    holder_count_min: f.minHolders,
    top_10_holders_percentage_max: f.maxTop10HoldersPct,
  };
  const pc = f.priceChange;
  if (pc && pc.window !== "7d") {
    Object.assign(params, rangeParams("price_change_percentage", pc), { price_change_percentage_duration: DURATION[pc.window] });
  }
  if (f.pressure) {
    params.tx_count_min = PRESSURE_MIN_TRADES;
    params.tx_count_duration = f.pressure.window;
  }
  params.sort = megafilterSort(f);
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined));
}

function megafilterSort(f: QueryFilters): string {
  const { key, dir } = f.sort;
  if (sortsBusiest(f)) return "h24_volume_usd_desc";
  switch (key) {
    case "volume":
      return `h24_volume_usd_${dir}`;
    case "liquidity":
      return `reserve_in_usd_${dir}`;
    case "fdv":
      return `fdv_usd_${dir}`;
    case "change": {
      const w = changeWindowOf(f);
      return w === "7d" ? "h24_volume_usd_desc" : `${MEGAFILTER_WINDOW[w]}_price_change_percentage_${dir}`;
    }
    case "newest":
      return "pool_created_at_desc";
    case "trending":
      return "h6_trending";
    default:
      // market cap, safety, pressure: sorted here, from the busiest pools.
      return "h24_volume_usd_desc";
  }
}

/** Which side has at least 70% of the wallets, if either. */
export function strongSide(buyerSharePct: number | null): "buy" | "sell" | null {
  if (buyerSharePct === null) return null;
  if (buyerSharePct >= PRESSURE_SHARE) return "buy";
  if (buyerSharePct <= 100 - PRESSURE_SHARE) return "sell";
  return null;
}

/** Buyers' share of unique wallets, %, when there were enough trades to mean something. */
export function buyerShare(t: PoolRow["txns1h"]): number | null {
  if (!t || t.buys + t.sells < PRESSURE_MIN_TRADES) return null;
  const wallets = t.buyers + t.sellers;
  return wallets > 0 ? (t.buyers / wallets) * 100 : null;
}

const hoursSince = (iso: string | null, now: number) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? Math.max((now - t) / 3_600_000, 0) : null;
};

/**
 * Leaves out pools whose numbers can't be real: liquidity above the token's
 * whole FDV (wash-traded or a parked supply), or liquidity nobody trades.
 */
/**
 * A pool holding liquidity worth nearly the token's whole FDV is a lookalike
 * with made-up reserves ("Nervos Network" with $57.3M liquidity on a $57.5M
 * FDV). Real deep tokens sit far lower (OUSD 9%, Fartcoin 6%, RAY under 1%).
 */
export const MAX_LIQUIDITY_TO_FDV = 0.9;

export function isRealPool(p: PoolRow): boolean {
  const liq = p.liquidityUsd ?? 0;
  if (liq <= 0) return true;
  if (p.fdvUsd !== null && p.fdvUsd > 0 && liq > p.fdvUsd * MAX_LIQUIDITY_TO_FDV) return false;
  return (p.volume24hUsd ?? 0) >= liq * MIN_VOLUME_TO_LIQUIDITY;
}

/**
 * The query engine's noise filters for one pool: liquidity near or above the
 * FDV, liquidity nobody trades, or (when trades are known) too few sells in
 * 24h. Used to keep lookalike pools out of a token's pool list. With `now`,
 * a pool younger than MIN_POOL_AGE_HOURS holding over $1M is one too
 * (real liquidity that size rarely appears within a day).
 */
export function isLookalikePool(p: PoolRow, now?: number): boolean {
  if (!isRealPool(p)) return true;
  if (p.txns24h !== null && (p.liquidityUsd ?? 0) > 0 && p.txns24h.sells < MIN_SELLS_24H) return true;
  if (now === undefined || !p.createdAt || (p.liquidityUsd ?? 0) <= YOUNG_POOL_MAX_LIQUIDITY_USD) return false;
  const created = Date.parse(p.createdAt);
  return Number.isFinite(created) && now - created < MIN_POOL_AGE_HOURS * 3_600_000;
}

/**
 * Copycats: several tokens with one symbol (a launch copied within hours).
 * Keeps the first of each symbol (rows are already ranked) and counts the rest.
 */
export function collapseCopycats(rows: ResultRow[]): { rows: ResultRow[]; hidden: number } {
  const seen = new Set<string>();
  const out = rows.filter((r) => {
    const k = r.symbol.trim().toUpperCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { rows: out, hidden: rows.length - out.length };
}

/** Pools -> one row per base token (its deepest pool on the page), in the API's order. */
export function rowsFromPools(pools: PoolRow[], f: QueryFilters, sectorOf: (address: string) => SectorId | null, now: number): ResultRow[] {
  const window = changeWindowOf(f);
  const pressureWindow = f.pressure?.window ?? "1h";
  const byToken = new Map<string, { row: ResultRow; liquidity: number }>();
  for (const p of pools) {
    const t = p.baseToken;
    if (!t?.address || isExcludedSymbol(t.symbol)) continue;
    if (!isRealPool(p)) continue;
    const pct = window === "7d" ? null : p.priceChange[MEGAFILTER_WINDOW[window]];
    const share = buyerShare(pressureWindow === "1h" ? p.txns1h : p.txns24h);
    const row: ResultRow = {
      address: t.address,
      symbol: t.symbol,
      name: t.name,
      imageUrl: t.imageUrl,
      sector: sectorOf(t.address),
      priceUsd: p.priceUsd,
      change: pct === null ? null : { window, pct },
      liquidityUsd: p.liquidityUsd,
      volume24hUsd: p.volume24hUsd,
      fdvUsd: p.fdvUsd,
      marketCapUsd: p.marketCapUsd,
      ageHours: hoursSince(p.createdAt, now),
      buyerSharePct: share,
      strongPressure: strongSide(share),
      vsClosePct: null,
      ticker: null,
      safety: null,
    };
    const liquidity = p.liquidityUsd ?? 0;
    const seen = byToken.get(t.address);
    if (!seen) byToken.set(t.address, { row, liquidity });
    else if (liquidity > seen.liquidity) byToken.set(t.address, { row, liquidity }); // Map keeps the first position
  }
  return [...byToken.values()].map((v) => v.row);
}

/** Sector members with their DEX data -> rows (24h or 7d change from CoinGecko). */
export function rowsFromSector(
  members: { member: SectorMember; sector: SectorId }[],
  markets: Map<string, TokenMarket>,
  f: QueryFilters,
): ResultRow[] {
  const window = changeWindowOf(f) === "7d" ? "7d" : "24h";
  const out: ResultRow[] = [];
  const seen = new Set<string>();
  for (const { member: m, sector } of members) {
    const mk = markets.get(m.address);
    if (!mk || seen.has(m.address) || isExcludedSymbol(mk.symbol)) continue;
    if (mk.liquidityUsd !== null && mk.fdvUsd !== null && mk.fdvUsd > 0 && mk.liquidityUsd > mk.fdvUsd * MAX_LIQUIDITY_TO_FDV) continue; // see isRealPool
    seen.add(m.address);
    const pct = window === "7d" ? m.change7dPct : m.change24hPct;
    out.push({
      address: m.address,
      symbol: mk.symbol ?? "?",
      name: mk.name ?? mk.symbol ?? "",
      imageUrl: mk.imageUrl,
      sector,
      priceUsd: mk.priceUsd,
      change: pct === null ? null : { window, pct },
      liquidityUsd: mk.liquidityUsd,
      volume24hUsd: mk.volume24hUsd,
      fdvUsd: mk.fdvUsd,
      marketCapUsd: m.marketCapUsd ?? mk.marketCapUsd,
      ageHours: null,
      buyerSharePct: null,
      strongPressure: null,
      vsClosePct: null,
      ticker: null,
      safety: null,
    });
  }
  return out;
}

/**
 * Order sector members before the DEX lookup, so the most relevant ones get
 * looked up: by the requested sort when CoinGecko's data has it (change,
 * market cap), else by market cap. Members failing a change or market cap
 * filter are dropped here already.
 */
export function rankSectorMembers<T extends { member: SectorMember }>(members: T[], f: QueryFilters): T[] {
  const window = changeWindowOf(f) === "7d" ? "7d" : "24h";
  const change = (m: SectorMember) => (window === "7d" ? m.change7dPct : m.change24hPct);
  const kept = members.filter(({ member: m }) => {
    if (f.priceChange && !inRange(change(m), f.priceChange)) return false;
    if (f.marketCapUsd && m.marketCapUsd !== null && !inRange(m.marketCapUsd, f.marketCapUsd)) return false;
    return true;
  });
  const key = f.sort.key === "change" ? (m: SectorMember) => change(m) : (m: SectorMember) => m.marketCapUsd;
  const dir = f.sort.key === "change" ? f.sort.dir : "desc";
  return [...kept].sort((a, b) => compare(key(a.member), key(b.member), dir));
}

/** Stock radar rows -> results. */
export function rowsFromStocks(rows: RadarRow[]): ResultRow[] {
  return rows.map((r) => ({
    address: r.address,
    symbol: r.symbol,
    name: r.name,
    imageUrl: r.imageUrl,
    sector: "stocks",
    priceUsd: r.tokenPriceUsd,
    change: null,
    liquidityUsd: r.liquidityUsd,
    volume24hUsd: r.volume24hUsd,
    fdvUsd: null,
    marketCapUsd: null,
    ageHours: null,
    buyerSharePct: null,
    strongPressure: null,
    vsClosePct: r.flag === "check_ratio" ? null : r.premiumPct,
    ticker: r.ticker,
    safety: null,
  }));
}

export function inRange(v: number | null, r: Range): boolean {
  if (v === null) return false;
  return (r.min === undefined || v >= r.min) && (r.max === undefined || v <= r.max);
}

/**
 * Everything CoinGecko didn't filter (or that this route reads from other
 * data): ranges re-checked on the row, measurable pressure, market cap,
 * crypto only.
 * `stockAddresses` excludes tokenized stocks from crypto-only queries.
 */
export function applyFilters(rows: ResultRow[], f: QueryFilters, stockAddresses: Set<string> = new Set()): ResultRow[] {
  return rows.filter((r) => {
    if (f.universe === "crypto" && (stockAddresses.has(r.address) || r.sector === "stocks")) return false;
    if (f.volume24hUsd && !inRange(r.volume24hUsd, f.volume24hUsd)) return false;
    if (f.liquidityUsd && !inRange(r.liquidityUsd, f.liquidityUsd)) return false;
    if (f.fdvUsd && !inRange(r.fdvUsd, f.fdvUsd)) return false;
    if (f.marketCapUsd && !inRange(r.marketCapUsd, f.marketCapUsd)) return false;
    if (f.priceChange && !inRange(r.change?.pct ?? null, f.priceChange)) return false;
    if (f.vsClosePct && !inRange(r.vsClosePct, f.vsClosePct)) return false;
    // Pressure ranks rather than filters (sortRows); it only needs enough trades to measure.
    if (f.pressure && r.buyerSharePct === null) return false;
    return true;
  });
}

function compare(a: number | null, b: number | null, dir: "asc" | "desc"): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1; // missing values last, either direction
  if (b === null) return -1;
  return dir === "asc" ? a - b : b - a;
}

/** Sort for the query. "trending" and "newest" keep the source's order (stable). */
export function sortRows(rows: ResultRow[], f: QueryFilters): ResultRow[] {
  const { key, dir } = f.sort;
  const value: Partial<Record<typeof key, (r: ResultRow) => number | null>> = {
    volume: (r) => r.volume24hUsd,
    liquidity: (r) => r.liquidityUsd,
    fdv: (r) => r.fdvUsd,
    market_cap: (r) => r.marketCapUsd,
    change: (r) => r.change?.pct ?? null,
    safety: (r) => r.safety?.score ?? null,
    // Toward the asked side: most buyer-heavy first for buy, most seller-heavy for sell.
    pressure: (r) => (r.buyerSharePct === null ? null : f.pressure?.side === "sell" ? 100 - r.buyerSharePct : r.buyerSharePct),
    vs_close: (r) => r.vsClosePct,
  };
  const fn = value[key];
  if (!fn || key === "newest") return rows;
  return [...rows].sort((a, b) => compare(fn(a), fn(b), key === "pressure" ? "desc" : dir));
}
