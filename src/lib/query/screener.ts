import { isDefaultSort } from "./chips";
import { parseAmount } from "./edit";
import {
  canonicalKey,
  routeOf,
  SORT_SUPPORT,
  validateFilters,
  type ChangeWindow,
  type FilterIssue,
  type PressureWindow,
  type QueryFilters,
  type QueryRoute,
  type SortKey,
  type Universe,
} from "./schema";
import type { SectorId } from "@/lib/sectors/sectors";

/**
 * The Screener's filter form. Pure and client-safe. The form holds what the
 * user typed (strings, so "250K" survives a round trip); `filtersFromForm`
 * turns it into QueryFilters through the same validator Ask uses, and
 * `formFromFilters` fills the form back from a URL's `f=`.
 */

export type RangeField = "priceChange" | "volume24hUsd" | "liquidityUsd" | "fdvUsd" | "marketCapUsd" | "ageHours" | "vsClosePct";
export type SingleField = "minHolders" | "maxTop10HoldersPct" | "minSafety";

export interface ScreenerForm {
  universe: Universe;
  sectors: SectorId[];
  changeWindow: ChangeWindow;
  /** Typed range bounds, e.g. { min: "250K", max: "" }. */
  ranges: Record<RangeField, { min: string; max: string }>;
  /** "" for no pressure filter. */
  pressureSide: "" | "buy" | "sell";
  pressureWindow: PressureWindow;
  singles: Record<SingleField, string>;
  /** "" for the default sort the filters imply. */
  sortKey: "" | SortKey;
  sortDir: "asc" | "desc";
  limit: number;
}

export const RANGE_FIELDS: RangeField[] = ["priceChange", "volume24hUsd", "liquidityUsd", "fdvUsd", "marketCapUsd", "ageHours", "vsClosePct"];
export const SINGLE_FIELDS: SingleField[] = ["minHolders", "maxTop10HoldersPct", "minSafety"];

export const LIMIT_OPTIONS = [10, 25] as const;

/** Which form fields the filter set's data route can answer; the rest are disabled with a reason. */
export function fieldAvailability(route: QueryRoute): Record<RangeField | SingleField | "pressure", string | null> {
  const sector = "Not available with a sector filter yet.";
  const stocks = "Not tracked for tokenized stocks.";
  const cryptoOnly = route === "stocks" ? stocks : null;
  return {
    priceChange: route === "stocks" ? "Stocks are compared with their stock price instead (vs last close)." : null,
    volume24hUsd: null,
    liquidityUsd: null,
    fdvUsd: cryptoOnly,
    marketCapUsd: cryptoOnly,
    ageHours: route === "stocks" ? stocks : route === "sector" ? sector : null,
    vsClosePct: route === "stocks" ? null : "Only for tokenized stocks.",
    pressure: route === "stocks" ? stocks : route === "sector" ? sector : null,
    minHolders: route === "stocks" ? stocks : route === "sector" ? sector : null,
    maxTop10HoldersPct: route === "stocks" ? stocks : route === "sector" ? sector : null,
    minSafety: route === "stocks" ? "Not computed for tokenized stocks." : null,
  };
}

/** Price-change windows the route offers (sector data has 24h and 7d; pools everything but 7d). */
export function changeWindows(route: QueryRoute): ChangeWindow[] {
  if (route === "sector") return ["24h", "7d"];
  return ["5m", "1h", "6h", "24h"];
}

/** Sorts the route supports, for the sort select ("trending" only means something on the default pools list). */
export const sortOptions = (route: QueryRoute): SortKey[] => SORT_SUPPORT[route].filter((k) => k !== "trending");

const compact = (n: number) =>
  new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(n);
const plain = (n: number) => String(n);
/** "48" hours reads back as "2d"; anything else as "6h". */
const hoursText = (h: number) => (h >= 48 && h % 24 === 0 ? `${h / 24}d` : `${h}h`);

const FORMAT: Record<RangeField, (n: number) => string> = {
  priceChange: plain,
  volume24hUsd: compact,
  liquidityUsd: compact,
  fdvUsd: compact,
  marketCapUsd: compact,
  ageHours: hoursText,
  vsClosePct: plain,
};

/** A typed duration in hours: "6", "6h", "2d", "1w". Empty is undefined; unreadable is NaN. */
export function parseHours(input: string): number | undefined {
  const s = input.trim().toLowerCase().replace(/\s+/g, "");
  if (!s) return undefined;
  const m = /^(\d*\.?\d+)(h|hr|hrs|hours?|d|days?|w|weeks?)?$/.exec(s);
  if (!m) return Number.NaN;
  const n = Number(m[1]);
  const unit = m[2]?.[0] ?? "h";
  return unit === "d" ? n * 24 : unit === "w" ? n * 168 : n;
}

export const emptyForm = (): ScreenerForm => formFromFilters(validateFilters({}).filters);

export function formFromFilters(f: QueryFilters): ScreenerForm {
  const ranges = Object.fromEntries(
    RANGE_FIELDS.map((k) => {
      const r = f[k];
      return [k, { min: r?.min === undefined ? "" : FORMAT[k](r.min), max: r?.max === undefined ? "" : FORMAT[k](r.max) }];
    }),
  ) as ScreenerForm["ranges"];
  const singles = Object.fromEntries(SINGLE_FIELDS.map((k) => [k, f[k] === undefined ? "" : String(f[k])])) as ScreenerForm["singles"];
  return {
    universe: f.universe,
    sectors: [...f.sectors],
    changeWindow: f.priceChange?.window ?? f.sort.window ?? "24h",
    ranges,
    pressureSide: f.pressure?.side ?? "",
    pressureWindow: f.pressure?.window ?? "1h",
    singles,
    sortKey: isDefaultSort(f) ? "" : f.sort.key,
    sortDir: f.sort.dir,
    limit: f.limit,
  };
}

export interface FormResult {
  /** Null when a field couldn't be read; see `fieldErrors`. */
  filters: QueryFilters | null;
  /** Typing problems, keyed by form field ("liquidityUsd.min", "minSafety"). */
  fieldErrors: Record<string, string>;
  /** What the validator dropped or changed (e.g. a field the route can't answer). */
  issues: FilterIssue[];
}

/**
 * The form as filters. Fields the route can't answer are left out rather
 * than reported, since the form already shows them as unavailable.
 */
export function filtersFromForm(form: ScreenerForm): FormResult {
  const fieldErrors: Record<string, string> = {};
  const route = routeOf(form);
  const off = fieldAvailability(route);
  // A window the route doesn't offer (1h after picking a sector) falls back to 24h, as the select does.
  const window = changeWindows(route).includes(form.changeWindow) ? form.changeWindow : "24h";
  const raw: Record<string, unknown> = { universe: form.universe, sectors: route === "stocks" ? [] : form.sectors, limit: form.limit };

  for (const k of RANGE_FIELDS) {
    if (off[k]) continue;
    const parse = k === "ageHours" ? parseHours : parseAmount;
    const bounds: { min?: number; max?: number } = {};
    for (const side of ["min", "max"] as const) {
      const v = parse(form.ranges[k][side]);
      if (v === undefined) continue;
      if (Number.isNaN(v)) {
        fieldErrors[`${k}.${side}`] = k === "ageHours" ? "Use hours or days, like 6h or 2d." : "Use a number like 250K, 1.5M or -10.";
        continue;
      }
      bounds[side] = v;
    }
    if (bounds.min === undefined && bounds.max === undefined) continue;
    if (bounds.min !== undefined && bounds.max !== undefined && bounds.min > bounds.max) {
      fieldErrors[`${k}.min`] = "The minimum is above the maximum.";
      continue;
    }
    raw[k] = k === "priceChange" ? { ...bounds, window } : bounds;
  }
  for (const k of SINGLE_FIELDS) {
    if (off[k]) continue;
    const v = parseAmount(form.singles[k]);
    if (v === undefined) continue;
    if (Number.isNaN(v)) fieldErrors[k] = "Enter a number.";
    else raw[k] = v;
  }
  if (form.pressureSide && !off.pressure) raw.pressure = { side: form.pressureSide, window: form.pressureWindow };
  if (form.sortKey && sortOptions(route).includes(form.sortKey)) {
    raw.sort = { key: form.sortKey, dir: form.sortDir, ...(form.sortKey === "change" && !raw.priceChange ? { window } : {}) };
  }

  if (Object.keys(fieldErrors).length > 0) return { filters: null, fieldErrors, issues: [] };
  const { filters, issues } = validateFilters(raw);
  return { filters, fieldErrors, issues };
}

export interface ScreenerPreset {
  id: string;
  label: string;
  /** One line on what it finds. */
  description: string;
  filters: QueryFilters;
}

const preset = (id: string, label: string, description: string, raw: Record<string, unknown>): ScreenerPreset => ({
  id,
  label,
  description,
  filters: validateFilters({ limit: 25, ...raw }).filters,
});

/** Starting points, each tuned to return matches on a normal day. */
export const SCREENER_PRESETS: ScreenerPreset[] = [
  preset("fresh-buy", "Fresh pools with buy pressure", "Pools under 24 hours old with $10K+ liquidity where buyers lead the last hour.", {
    ageHours: { max: 24 },
    liquidityUsd: { min: 10_000 },
    pressure: { side: "buy", window: "1h" },
  }),
  preset("ai-up", "AI tokens up today", "AI-sector tokens with a positive 24h price change.", {
    sectors: ["ai"],
    priceChange: { window: "24h", min: 0 },
  }),
  preset("liquid-large", "Liquid large caps", "Tokens with $1M+ liquidity and a $100M+ FDV, deepest first.", {
    liquidityUsd: { min: 1_000_000 },
    fdvUsd: { min: 100_000_000 },
    sort: { key: "liquidity", dir: "desc" },
  }),
  preset("stocks-below", "Stocks below their close", "Tokenized stocks trading under the stock's last close, furthest first.", {
    universe: "stocks",
    vsClosePct: { max: 0 },
  }),
  preset("safe-memes", "Memes with safety 70+", "Meme tokens with a Thirdscan safety score of 70 or more.", {
    sectors: ["memes"],
    minSafety: 70,
  }),
];

/** The preset these filters are exactly, if any (to mark it active). */
export function matchingPreset(f: QueryFilters): ScreenerPreset | null {
  const k = canonicalKey(f);
  return SCREENER_PRESETS.find((p) => canonicalKey(p.filters) === k) ?? null;
}

/**
 * The filters re-sorted by a results column: a new column sorts highest
 * first, the active one flips. Null when the data route can't sort by it.
 */
export function resortFilters(f: QueryFilters, key: SortKey): QueryFilters | null {
  if (!sortOptions(routeOf(f)).includes(key)) return null;
  const dir = f.sort.key === key ? (f.sort.dir === "desc" ? "asc" : "desc") : "desc";
  const window = key === "change" && !f.priceChange ? (f.sort.window ?? "24h") : undefined;
  const r = validateFilters({ ...f, sort: { key, dir, ...(window ? { window } : {}) } });
  return r.issues.length > 0 ? null : r.filters;
}
