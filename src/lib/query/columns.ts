import type { QueryFilters } from "./schema";

/**
 * The one extra results column a query earns, beside the standard ones
 * (price, change, liquidity, volume, safety): whatever the question filtered
 * or sorted on that those don't show. Pure and client-safe.
 */
export type ContextColumn = "pressure" | "vs_close" | "age" | "fdv" | "market_cap" | null;

export function contextColumn(f: QueryFilters): ContextColumn {
  if (f.universe === "stocks") return "vs_close";
  if (f.pressure || f.sort.key === "pressure") return "pressure";
  if (f.ageHours || f.sort.key === "newest") return "age";
  if (f.marketCapUsd || f.sort.key === "market_cap") return "market_cap";
  if (f.fdvUsd || f.sort.key === "fdv") return "fdv";
  return null;
}
