import { CATEGORY_BY_TYPE, type SignalCategory, type SignalType } from "./types";

/**
 * Filters for the /signals history page, kept in the URL so a view can be
 * linked: ?category=tokens&type=whale_trade&priority=high. A type implies its
 * category. Client-safe.
 */

export type Priority = "medium" | "high";

export interface SignalFilters {
  category: SignalCategory | null;
  type: SignalType | null;
  priority: Priority | null;
  /** Only the signed-in user's watchlist tokens (?mine=1; loaded in the browser from /api/me/signals). */
  mine: boolean;
}

export const CATEGORY_FILTERS: { id: SignalCategory | null; label: string }[] = [
  { id: null, label: "All" },
  { id: "tokens", label: "Tokens" },
  { id: "stocks", label: "Stocks" },
  { id: "risk", label: "Risk" },
  { id: "market", label: "Market" },
];

export const PRIORITY_FILTERS: { id: Priority | null; label: string }[] = [
  { id: null, label: "Any priority" },
  { id: "medium", label: "Medium+" },
  { id: "high", label: "High" },
];

/** Plural names for each type, in display order. */
export const TYPE_FILTERS: { id: SignalType; label: string; hint: string }[] = [
  { id: "volume_spike", label: "Volume spikes", hint: "Hourly volume far above its average" },
  { id: "pressure", label: "Buy/sell pressure", hint: "One side dominating trades" },
  { id: "whale_trade", label: "Whale trades", hint: "Single trades large for the pool" },
  { id: "new_pool", label: "New pools", hint: "New pools with real liquidity" },
  { id: "holder_surge", label: "Holder surges", hint: "Holder count jumping" },
  { id: "off_hours_move", label: "Off-hours moves", hint: "Stock tokens moving while the market is shut" },
  { id: "liquidity_pulled", label: "Liquidity pulled", hint: "Liquidity leaving a pool fast" },
  { id: "risk", label: "Risk flags", hint: "Trending tokens failing safety checks" },
  { id: "sector_shift", label: "Sector shifts", hint: "Volume share moving between sectors" },
];

const CATEGORIES = new Set(CATEGORY_FILTERS.map((c) => c.id).filter(Boolean));

type Params = Record<string, string | string[] | undefined> | URLSearchParams;
const get = (p: Params, k: string) => {
  const v = p instanceof URLSearchParams ? p.get(k) : p[k];
  return (Array.isArray(v) ? v[0] : v) ?? null;
};

export function parseFilters(params: Params): SignalFilters {
  const rawType = get(params, "type");
  const type = rawType && rawType in CATEGORY_BY_TYPE ? (rawType as SignalType) : null;
  const rawCategory = get(params, "category");
  const category = type ? CATEGORY_BY_TYPE[type] : CATEGORIES.has(rawCategory as SignalCategory) ? (rawCategory as SignalCategory) : null;
  const rawPriority = get(params, "priority");
  const priority = rawPriority === "medium" || rawPriority === "high" ? rawPriority : null;
  return { category, type, priority, mine: get(params, "mine") === "1" };
}

/** The /signals URL for these filters (only what's set). */
export function filtersHref(f: SignalFilters): string {
  const q = new URLSearchParams();
  if (f.type) q.set("type", f.type);
  else if (f.category) q.set("category", f.category);
  if (f.priority) q.set("priority", f.priority);
  if (f.mine) q.set("mine", "1");
  const s = q.toString();
  return s ? `/signals?${s}` : "/signals";
}

/** Query string for /api/signals with these filters. */
export function apiQuery(f: SignalFilters): string {
  const q = new URLSearchParams();
  if (f.category) q.set("category", f.category);
  if (f.type) q.set("type", f.type);
  if (f.priority) q.set("severity", f.priority);
  return q.toString();
}

/** Stable id for a filter set (React key, cache key). */
export const filtersKey = (f: SignalFilters) => `${f.category ?? "all"}:${f.type ?? "any"}:${f.priority ?? "any"}${f.mine ? ":mine" : ""}`;

/** "high-priority whale trades", "stocks signals", "signals". */
export function describeFilters(f: SignalFilters): string {
  const what = f.type
    ? TYPE_FILTERS.find((t) => t.id === f.type)!.label.toLowerCase()
    : f.category
      ? `${f.category} signals`
      : "signals";
  const pri = f.priority === "high" ? "high-priority " : f.priority === "medium" ? "medium- or high-priority " : "";
  return `${pri}${what}${f.mine ? " for your watchlist" : ""}`;
}
