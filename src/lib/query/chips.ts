import { SECTORS } from "@/lib/sectors/sectors";
import { SORT_LABELS, type QueryFilters, type Range } from "./schema";

/** One "Understood as" chip: the filter it shows and how it reads. Client-safe. */
export interface FilterChip {
  /** The QueryFilters field this chip stands for (removing the chip drops it). */
  field: keyof QueryFilters;
  label: string;
}

const usd = (n: number) => `$${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n)}`;
const pct = (n: number) => `${n}%`;
const hours = (h: number) => (h < 48 ? `${h}h` : `${Math.round(h / 24)}d`);

function rangeLabel(name: string, r: Range, fmt: (n: number) => string): string {
  if (r.min !== undefined && r.max !== undefined) return `${name} ${fmt(r.min)}–${fmt(r.max)}`;
  if (r.min !== undefined) return `${name} > ${fmt(r.min)}`;
  return `${name} < ${fmt(r.max!)}`;
}

/** The filters as short chips, in reading order. The sort chip only shows when it isn't the default. */
export function filterChips(f: QueryFilters): FilterChip[] {
  const chips: FilterChip[] = [];
  if (f.universe === "stocks") chips.push({ field: "universe", label: "tokenized stocks" });
  if (f.universe === "crypto") chips.push({ field: "universe", label: "crypto only" });
  if (f.sectors.length) {
    const names = f.sectors.map((id) => SECTORS.find((s) => s.id === id)?.name ?? id);
    chips.push({ field: "sectors", label: `sector = ${names.join(" or ")}` });
  }
  if (f.priceChange) chips.push({ field: "priceChange", label: rangeLabel(`${f.priceChange.window} change`, f.priceChange, pct) });
  if (f.volume24hUsd) chips.push({ field: "volume24hUsd", label: rangeLabel("24h volume", f.volume24hUsd, usd) });
  if (f.liquidityUsd) chips.push({ field: "liquidityUsd", label: rangeLabel("liquidity", f.liquidityUsd, usd) });
  if (f.fdvUsd) chips.push({ field: "fdvUsd", label: rangeLabel("FDV", f.fdvUsd, usd) });
  if (f.marketCapUsd) chips.push({ field: "marketCapUsd", label: rangeLabel("market cap", f.marketCapUsd, usd) });
  if (f.ageHours) chips.push({ field: "ageHours", label: rangeLabel("pool age", f.ageHours, hours) });
  if (f.pressure) chips.push({ field: "pressure", label: `${f.pressure.side} pressure, ${f.pressure.window}` });
  if (f.minHolders !== undefined) chips.push({ field: "minHolders", label: `holders > ${f.minHolders.toLocaleString("en-US")}` });
  if (f.maxTop10HoldersPct !== undefined) chips.push({ field: "maxTop10HoldersPct", label: `top 10 hold < ${f.maxTop10HoldersPct}%` });
  if (f.minSafety !== undefined) chips.push({ field: "minSafety", label: `safety ≥ ${f.minSafety}` });
  if (f.vsClosePct) chips.push({ field: "vsClosePct", label: rangeLabel("vs close", f.vsClosePct, pct) });
  if (!isDefaultSort(f)) {
    const name = f.sort.key === "change" && f.sort.window ? `${f.sort.window} change` : SORT_LABELS[f.sort.key];
    chips.push({ field: "sort", label: `sort: ${name} ${f.sort.dir === "desc" ? "↓" : "↑"}` });
  }
  return chips;
}

/** Whether the sort is the one the filters imply on their own (what the validator would pick). */
export function isDefaultSort(f: QueryFilters): boolean {
  const { key, dir, window } = f.sort;
  if (window) return false;
  if (f.universe === "stocks") return key === (f.vsClosePct ? "vs_close" : "volume");
  if (f.priceChange) return key === "change";
  if (f.pressure) return key === "pressure";
  if (f.ageHours?.max !== undefined) return key === "newest";
  return key === "volume" && dir === "desc";
}
