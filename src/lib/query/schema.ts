import { SECTOR_IDS, type SectorId } from "@/lib/sectors/sectors";

/**
 * The query schema shared by Ask Thirdscan and the Screener: what a question
 * can filter and sort on. Pure and client-safe. Every query, whether it comes
 * from Claude, a URL or a chip edit, goes through `validateFilters`, which
 * keeps what's valid and explains what it dropped.
 */

export const UNIVERSES = ["all", "crypto", "stocks"] as const;
export type Universe = (typeof UNIVERSES)[number];

export const CHANGE_WINDOWS = ["5m", "1h", "6h", "24h", "7d"] as const;
export type ChangeWindow = (typeof CHANGE_WINDOWS)[number];

export const PRESSURE_WINDOWS = ["1h", "24h"] as const;
export type PressureWindow = (typeof PRESSURE_WINDOWS)[number];

export const SORT_KEYS = ["volume", "liquidity", "fdv", "market_cap", "change", "newest", "trending", "safety", "pressure", "vs_close"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export interface Range {
  min?: number;
  max?: number;
}

export interface QueryFilters {
  /** Crypto tokens, tokenized stocks, or both. */
  universe: Universe;
  /** Any of these sectors; empty for no sector filter. */
  sectors: SectorId[];
  /** Price change, %, over a window. */
  priceChange?: Range & { window: ChangeWindow };
  volume24hUsd?: Range;
  liquidityUsd?: Range;
  fdvUsd?: Range;
  marketCapUsd?: Range;
  /** Age of the token's pool, in hours. */
  ageHours?: Range;
  /** Rank by one side's share of unique wallets; 70%+ is badged "strong" (same bar as the signals). */
  pressure?: { side: "buy" | "sell"; window: PressureWindow };
  minHolders?: number;
  /** Top 10 wallets hold at most this % of supply. */
  maxTop10HoldersPct?: number;
  /** Thirdscan safety score 0-100, computed for the top results only. */
  minSafety?: number;
  /** Tokenized stocks: % away from the stock's price (last close when the market is shut). */
  vsClosePct?: Range;
  /** `window` only for the change sort without a change filter ("biggest 1h gainers"). */
  sort: { key: SortKey; dir: "asc" | "desc"; window?: ChangeWindow };
  limit: number;
}

export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 25;

/** Bounds for each numeric field; values outside are dropped with an issue. */
const BOUNDS = {
  pct: { min: -100, max: 100_000 },
  usd: { min: 0, max: 1e13 },
  hours: { min: 0, max: 24 * 365 * 10 },
  count: { min: 0, max: 1e9 },
} as const;

export interface FilterIssue {
  /** The field it concerns, e.g. "priceChange". */
  field: string;
  /** Plain sentence for the page, e.g. "7-day change only works with a sector." */
  message: string;
}

export interface ValidatedFilters {
  filters: QueryFilters;
  issues: FilterIssue[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

function finite(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

const LABELS: Record<string, string> = {
  priceChange: "price change",
  volume24hUsd: "24h volume",
  liquidityUsd: "liquidity",
  fdvUsd: "FDV",
  marketCapUsd: "market cap",
  ageHours: "pool age",
  vsClosePct: "move vs last close",
};

/** A {min, max} pair within bounds, or undefined (with an issue) if unusable. */
function range(field: string, v: unknown, bounds: { min: number; max: number }, issues: FilterIssue[]): Range | undefined {
  if (v === undefined || v === null) return undefined;
  if (!isObj(v)) {
    issues.push({ field, message: `Ignored the ${LABELS[field] ?? field} filter: it wasn't a range.` });
    return undefined;
  }
  const out: Range = {};
  for (const k of ["min", "max"] as const) {
    if (v[k] === undefined || v[k] === null) continue;
    const n = finite(v[k]);
    if (n === undefined || n < bounds.min || n > bounds.max) {
      issues.push({ field, message: `Ignored a ${LABELS[field] ?? field} ${k} of ${String(v[k])}: it's out of range.` });
      continue;
    }
    out[k] = n;
  }
  if (out.min !== undefined && out.max !== undefined && out.min > out.max) {
    issues.push({ field, message: `Ignored the ${LABELS[field] ?? field} filter: the minimum is above the maximum.` });
    return undefined;
  }
  return out.min === undefined && out.max === undefined ? undefined : out;
}

function single(field: string, v: unknown, bounds: { min: number; max: number }, issues: FilterIssue[], label: string): number | undefined {
  if (v === undefined || v === null) return undefined;
  const n = finite(v);
  if (n === undefined || n < bounds.min || n > bounds.max) {
    issues.push({ field, message: `Ignored ${label} of ${String(v)}: it's out of range.` });
    return undefined;
  }
  return n;
}

/**
 * Turn untrusted input (Claude's JSON, a URL, a chip edit) into valid
 * filters. Unknown fields are ignored; bad values are dropped with an issue;
 * combinations the engine can't run are resolved and explained.
 */
export function validateFilters(raw: unknown): ValidatedFilters {
  const issues: FilterIssue[] = [];
  const r = isObj(raw) ? raw : {};
  if (!isObj(raw)) issues.push({ field: "query", message: "The query wasn't readable, so no filters were applied." });

  let universe: Universe = oneOf(UNIVERSES, r.universe) ? r.universe : "all";
  let sectors: SectorId[] = Array.isArray(r.sectors) ? [...new Set(r.sectors.filter((s): s is SectorId => oneOf(SECTOR_IDS, s)))] : [];
  if (Array.isArray(r.sectors) && r.sectors.some((s) => !oneOf(SECTOR_IDS, s))) {
    issues.push({ field: "sectors", message: `Ignored unknown sectors. Known sectors: ${SECTOR_IDS.join(", ")}.` });
  }

  // Stocks are their own universe; they can't be mixed with crypto sectors.
  if (sectors.includes("stocks")) {
    if (sectors.length > 1) issues.push({ field: "sectors", message: "Tokenized stocks can't be mixed with other sectors in one query yet, so only stocks are shown." });
    if (universe === "crypto") issues.push({ field: "universe", message: "The question asked for both crypto only and tokenized stocks; showing stocks." });
    universe = "stocks";
    sectors = [];
  }
  if (universe === "stocks" && sectors.length > 0) {
    issues.push({ field: "sectors", message: "Sectors don't apply to tokenized stocks, so the sector filter was dropped." });
    sectors = [];
  }

  const f: QueryFilters = {
    universe,
    sectors,
    sort: { key: "volume", dir: "desc" },
    limit: DEFAULT_LIMIT,
  };

  if (r.priceChange !== undefined && r.priceChange !== null) {
    const pc = isObj(r.priceChange) ? r.priceChange : {};
    const window = oneOf(CHANGE_WINDOWS, pc.window) ? pc.window : "24h";
    const rg = range("priceChange", pc, BOUNDS.pct, issues);
    if (rg) f.priceChange = { ...rg, window };
  }
  f.volume24hUsd = range("volume24hUsd", r.volume24hUsd, BOUNDS.usd, issues);
  f.liquidityUsd = range("liquidityUsd", r.liquidityUsd, BOUNDS.usd, issues);
  f.fdvUsd = range("fdvUsd", r.fdvUsd, BOUNDS.usd, issues);
  f.marketCapUsd = range("marketCapUsd", r.marketCapUsd, BOUNDS.usd, issues);
  f.ageHours = range("ageHours", r.ageHours, BOUNDS.hours, issues);
  f.vsClosePct = range("vsClosePct", r.vsClosePct, BOUNDS.pct, issues);
  if (isObj(r.pressure) && oneOf(["buy", "sell"] as const, r.pressure.side)) {
    f.pressure = { side: r.pressure.side, window: oneOf(PRESSURE_WINDOWS, r.pressure.window) ? r.pressure.window : "1h" };
  } else if (r.pressure !== undefined && r.pressure !== null) {
    issues.push({ field: "pressure", message: "Ignored the pressure filter: it needs a side, buy or sell." });
  }
  f.minHolders = single("minHolders", r.minHolders, BOUNDS.count, issues, "a holder minimum");
  f.maxTop10HoldersPct = single("maxTop10HoldersPct", r.maxTop10HoldersPct, { min: 0, max: 100 }, issues, "a top-10 holder share");
  f.minSafety = single("minSafety", r.minSafety, { min: 0, max: 100 }, issues, "a safety minimum");

  const limit = finite(r.limit);
  if (limit !== undefined) f.limit = Math.min(Math.max(Math.round(limit), 1), MAX_LIMIT);

  // What each data route can answer (see execute.ts).
  const drop = (field: keyof QueryFilters, message: string) => {
    if (f[field] === undefined) return;
    delete f[field];
    issues.push({ field, message });
  };
  if (f.universe === "stocks") {
    if (f.priceChange) drop("priceChange", "Stock tokens are compared with the stock's own price, not by price change; try \"above their last close\".");
    drop("fdvUsd", "FDV isn't tracked for tokenized stocks.");
    drop("marketCapUsd", "Market cap isn't tracked for tokenized stocks.");
    drop("ageHours", "Pool age isn't tracked for tokenized stocks.");
    drop("pressure", "Buy and sell pressure isn't tracked for tokenized stocks yet.");
    drop("minHolders", "Holder counts aren't tracked for tokenized stocks.");
    drop("maxTop10HoldersPct", "Holder concentration isn't tracked for tokenized stocks.");
    drop("minSafety", "Safety scores aren't computed for tokenized stocks: the issuer controls the token by design.");
  } else {
    drop("vsClosePct", "\"Vs last close\" only applies to tokenized stocks.");
    if (f.sectors.length > 0) {
      if (f.priceChange && f.priceChange.window !== "24h" && f.priceChange.window !== "7d") {
        drop("priceChange", `${f.priceChange.window} price change isn't available with a sector filter yet; 24h and 7d are.`);
      }
      drop("ageHours", "Pool age isn't available with a sector filter yet.");
      drop("pressure", "Buy and sell pressure isn't available with a sector filter yet.");
      drop("minHolders", "Holder counts aren't available with a sector filter yet.");
      drop("maxTop10HoldersPct", "Holder concentration isn't available with a sector filter yet.");
    } else if (f.priceChange?.window === "7d") {
      drop("priceChange", "7-day change only works with a sector (e.g. \"AI tokens up this week\"), or ask about 24 hours.");
    }
  }

  f.sort = sortFor(r.sort, f, issues);
  return { filters: stripUndefined(f), issues };
}

/** The requested sort if this route can do it, else a sensible default for the filters. */
function sortFor(raw: unknown, f: QueryFilters, issues: FilterIssue[]): QueryFilters["sort"] {
  const s = isObj(raw) ? raw : {};
  const dir = s.dir === "asc" ? "asc" : "desc";
  if (oneOf(SORT_KEYS, s.key)) {
    const ok = SORT_SUPPORT[routeOf(f)];
    if (s.key === "change" && !f.priceChange && f.universe !== "stocks") {
      const window = oneOf(CHANGE_WINDOWS, s.window) ? s.window : "24h";
      const ok = f.sectors.length > 0 ? window === "24h" || window === "7d" : window !== "7d";
      if (!ok) {
        issues.push({
          field: "sort",
          message: f.sectors.length > 0 ? `Sorted by 24h change: ${window} change isn't available with a sector filter yet.` : "Sorted by 24h change: 7-day change only works with a sector.",
        });
      }
      return ok && window !== "24h" ? { key: "change", dir, window } : { key: "change", dir };
    }
    if (ok.includes(s.key)) return { key: s.key, dir };
    // "Trending" is a soft ask: where the route has no trending order, busiest first is the honest stand-in.
    if (s.key === "trending") return { key: "volume", dir: "desc" };
    issues.push({ field: "sort", message: `Can't sort by ${SORT_LABELS[s.key]} here; sorted by ${SORT_LABELS[defaultSort(f).key]} instead.` });
  } else if (raw !== undefined && raw !== null) {
    issues.push({ field: "sort", message: "Ignored an unknown sort." });
  }
  return defaultSort(f);
}

export const SORT_LABELS: Record<SortKey, string> = {
  volume: "24h volume",
  liquidity: "liquidity",
  fdv: "FDV",
  market_cap: "market cap",
  change: "price change",
  newest: "newest",
  trending: "trending",
  safety: "safety score",
  pressure: "buy/sell pressure",
  vs_close: "move vs last close",
};

/** Which data route a filter set runs on (see execute.ts); each supports different sorts and filters. */
export type QueryRoute = "pools" | "sector" | "stocks";
export function routeOf(f: Pick<QueryFilters, "universe" | "sectors">): QueryRoute {
  return f.universe === "stocks" ? "stocks" : f.sectors.length > 0 ? "sector" : "pools";
}

export const SORT_SUPPORT: Record<QueryRoute, SortKey[]> = {
  pools: ["volume", "liquidity", "fdv", "market_cap", "change", "newest", "trending", "safety", "pressure"],
  sector: ["volume", "liquidity", "fdv", "market_cap", "change", "safety"],
  stocks: ["volume", "liquidity", "vs_close"],
};

function defaultSort(f: QueryFilters): QueryFilters["sort"] {
  if (f.universe === "stocks") return { key: f.vsClosePct ? "vs_close" : "volume", dir: f.vsClosePct?.max !== undefined && f.vsClosePct.min === undefined ? "asc" : "desc" };
  if (f.priceChange) return { key: "change", dir: f.priceChange.max !== undefined && f.priceChange.min === undefined ? "asc" : "desc" };
  if (f.pressure) return { key: "pressure", dir: "desc" };
  if (f.ageHours?.max !== undefined) return { key: "newest", dir: "desc" };
  return { key: "volume", dir: "desc" };
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/** Stable string for a filter set: the cache key, and equal for equal queries. */
export function canonicalKey(f: QueryFilters): string {
  const sortKeys = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(sortKeys) : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v;
  return JSON.stringify(sortKeys({ ...f, sectors: [...f.sectors].sort() }));
}

/** Filters for a URL (`&f=`). Decoding goes back through `validateFilters`. */
export function encodeFilters(f: QueryFilters): string {
  return canonicalKey(f);
}

export function decodeFilters(param: string | null | undefined): ValidatedFilters | null {
  if (!param) return null;
  try {
    return validateFilters(JSON.parse(param));
  } catch {
    return null;
  }
}

/** The window whose change a result shows: the filter's, or 24h. */
export const changeWindowOf = (f: QueryFilters): ChangeWindow => f.priceChange?.window ?? f.sort.window ?? "24h";
