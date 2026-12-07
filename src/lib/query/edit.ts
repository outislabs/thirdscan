import { isDefaultSort } from "./chips";
import { validateFilters, type QueryFilters, type ValidatedFilters } from "./schema";

/**
 * Chip edits on the Ask page: remove a filter or replace its value, then
 * validate again (no AI call). Pure and client-safe; the server validates
 * the URL once more when the page loads.
 */

/**
 * The filters without `field`. When the sort was only the one the filters
 * implied (e.g. "change" for a price-change filter), it's dropped too, so
 * the validator picks the default for what's left.
 */
export function removeFilter(f: QueryFilters, field: keyof QueryFilters): ValidatedFilters {
  const raw: Record<string, unknown> = { ...f };
  if (field === "universe") raw.universe = "all";
  else if (field === "sectors") raw.sectors = [];
  else delete raw[field];
  if (field !== "sort" && isDefaultSort(f)) delete raw.sort;
  return validateFilters(raw);
}

/** The filters with `field` set to `value` (anything the validator accepts for it). */
export function editFilter(f: QueryFilters, field: keyof QueryFilters, value: unknown): ValidatedFilters {
  const raw: Record<string, unknown> = { ...f, [field]: value };
  // A filter that implies its own sort brings that sort along when the old sort was implied too.
  if (field !== "sort" && isDefaultSort(f)) delete raw.sort;
  return validateFilters(raw);
}

const SUFFIX: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 };

/**
 * A typed amount: "1.5M", "$250k", "2,000", "-10", "20%". Empty is
 * undefined (no bound); anything else unreadable is NaN.
 */
export function parseAmount(input: string): number | undefined {
  const s = input.trim().toLowerCase().replace(/[$,%\s]/g, "");
  if (!s) return undefined;
  const m = /^(-?\d*\.?\d+)([kmbt]?)$/.exec(s);
  if (!m) return Number.NaN;
  return Number(m[1]) * (m[2] ? SUFFIX[m[2]] : 1);
}
