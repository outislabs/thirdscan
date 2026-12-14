"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CloseIcon } from "@/components/icons";
import { filterChips } from "@/lib/query/chips";
import { editFilter, parseAmount, removeFilter } from "@/lib/query/edit";
import {
  CHANGE_WINDOWS,
  encodeFilters,
  PRESSURE_WINDOWS,
  SORT_KEYS,
  SORT_LABELS,
  type QueryFilters,
  type Range,
  type ValidatedFilters,
} from "@/lib/query/schema";
import { SECTORS } from "@/lib/sectors/sectors";

type Field = keyof QueryFilters;

const RANGES: Partial<Record<Field, { label: string; unit: string }>> = {
  priceChange: { label: "Price change", unit: "%" },
  volume24hUsd: { label: "24h volume", unit: "$" },
  liquidityUsd: { label: "Liquidity", unit: "$" },
  fdvUsd: { label: "FDV", unit: "$" },
  marketCapUsd: { label: "Market cap", unit: "$" },
  ageHours: { label: "Pool age", unit: "hours" },
  vsClosePct: { label: "Vs last close", unit: "%" },
};

const SINGLES: Partial<Record<Field, { label: string; placeholder: string }>> = {
  minHolders: { label: "At least this many holders", placeholder: "e.g. 1000" },
  maxTop10HoldersPct: { label: "Top 10 wallets hold at most (%)", placeholder: "e.g. 30" },
  minSafety: { label: "Safety score at least (0–100)", placeholder: "e.g. 70" },
};

const inputCls =
  "num h-9 w-full rounded-lg border border-white/10 bg-background px-3 text-sm placeholder:text-subtle focus:border-white/25 focus:outline-none";
const selectCls = "h-9 rounded-lg border border-white/10 bg-background px-2.5 text-sm focus:border-white/25 focus:outline-none";

const fmt = (n: number | undefined) => (n === undefined ? "" : String(n));

/**
 * "Understood as": the filters as chips. Remove one with ×, or click it to
 * edit the value. Either re-runs the query from the URL (`f=`) with no AI
 * call; edits are validated here first so a bad value is explained in place.
 */
export function FilterChips({ question, filters, edited }: { question: string; filters: QueryFilters; edited: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState<Field | null>(null);
  const [error, setError] = useState<string | null>(null);
  const chips = filterChips(filters);

  function go(next: ValidatedFilters) {
    if (next.issues.length > 0) {
      setError(next.issues.map((i) => i.message).join(" "));
      return;
    }
    setOpen(null);
    setError(null);
    const params = new URLSearchParams();
    if (question) params.set("q", question);
    params.set("f", encodeFilters(next.filters));
    router.push(`/ask?${params}`, { scroll: false });
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-subtle">Understood as</span>
        {chips.length === 0 && <span className="text-xs text-muted">the busiest Solana tokens, no filters</span>}
        {chips.map((c) => (
          <span
            key={c.field}
            className={`inline-flex items-center rounded-md border text-[12px] tabular-nums transition-colors ${
              open === c.field ? "border-white/25 bg-surface-3 text-foreground" : "border-border-strong bg-surface-2 text-muted"
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setError(null);
                setOpen(open === c.field ? null : c.field);
              }}
              aria-expanded={open === c.field}
              aria-label={`Edit filter: ${c.label}`}
              className="py-1 pr-1 pl-2.5 hover:text-foreground"
            >
              {c.label}
            </button>
            <button
              type="button"
              onClick={() => go(removeFilter(filters, c.field))}
              aria-label={`Remove filter: ${c.label}`}
              className="grid size-6 place-items-center rounded-r-md text-subtle hover:text-foreground"
            >
              <CloseIcon size={12} />
            </button>
          </span>
        ))}
        {edited && question && (
          <Link href={`/ask?q=${encodeURIComponent(question)}`} scroll={false} className="ml-1 text-xs text-subtle underline-offset-2 hover:text-foreground hover:underline">
            Reset to the question
          </Link>
        )}
      </div>
      {open && (
        <ChipEditor
          key={open}
          field={open}
          filters={filters}
          error={error}
          onCancel={() => {
            setOpen(null);
            setError(null);
          }}
          onApply={(value) => go(editFilter(filters, open, value))}
          onInvalid={setError}
        />
      )}
    </div>
  );
}

function ChipEditor({
  field,
  filters,
  error,
  onApply,
  onCancel,
  onInvalid,
}: {
  field: Field;
  filters: QueryFilters;
  error: string | null;
  onApply: (value: unknown) => void;
  onCancel: () => void;
  onInvalid: (message: string) => void;
}) {
  const range = RANGES[field];
  const single = SINGLES[field];
  const current = filters[field];

  const [min, setMin] = useState(range ? fmt((current as Range | undefined)?.min) : "");
  const [max, setMax] = useState(range ? fmt((current as Range | undefined)?.max) : "");
  const [value, setValue] = useState(single ? fmt(current as number | undefined) : "");
  const [window, setWindow] = useState<string>(filters.priceChange?.window ?? "24h");
  const [universe, setUniverse] = useState<string>(filters.universe);
  const [sectors, setSectors] = useState<string[]>(filters.sectors);
  const [side, setSide] = useState<string>(filters.pressure?.side ?? "buy");
  const [pWindow, setPWindow] = useState<string>(filters.pressure?.window ?? "1h");
  const [sortKey, setSortKey] = useState<string>(filters.sort.key);
  const [sortDir, setSortDir] = useState<string>(filters.sort.dir);
  const [sortWindow, setSortWindow] = useState<string>(filters.sort.window ?? "24h");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (range) {
      const lo = parseAmount(min);
      const hi = parseAmount(max);
      if (Number.isNaN(lo) || Number.isNaN(hi)) return onInvalid("Use numbers like 250000, 250K or 1.5M.");
      if (lo === undefined && hi === undefined) return onInvalid("Set a minimum, a maximum or both, or remove the filter with ×.");
      return onApply({ min: lo, max: hi, ...(field === "priceChange" ? { window } : {}) });
    }
    if (single) {
      const n = parseAmount(value);
      if (n === undefined || Number.isNaN(n)) return onInvalid("Enter a number, or remove the filter with ×.");
      return onApply(n);
    }
    if (field === "universe") return onApply(universe);
    if (field === "sectors") {
      if (sectors.length === 0) return onInvalid("Pick at least one sector, or remove the filter with ×.");
      return onApply(sectors);
    }
    if (field === "pressure") return onApply({ side, window: pWindow });
    if (field === "sort") return onApply({ key: sortKey, dir: sortDir, ...(sortKey === "change" ? { window: sortWindow } : {}) });
  }

  return (
    <form onSubmit={submit} className="mt-3 rounded-xl border border-border-strong bg-surface p-3.5 sm:max-w-[520px]">
      <div className="flex flex-wrap items-end gap-2.5">
        {range && (
          <>
            <label className="min-w-[110px] flex-1 text-xs text-muted">
              Min{range.unit !== "hours" && ` (${range.unit})`}
              <input autoFocus value={min} onChange={(e) => setMin(e.target.value)} inputMode="decimal" placeholder="none" className={`${inputCls} mt-1`} />
            </label>
            <label className="min-w-[110px] flex-1 text-xs text-muted">
              Max{range.unit !== "hours" && ` (${range.unit})`}
              <input value={max} onChange={(e) => setMax(e.target.value)} inputMode="decimal" placeholder="none" className={`${inputCls} mt-1`} />
            </label>
            {field === "ageHours" && <span className="pb-2 text-xs text-subtle">hours</span>}
            {field === "priceChange" && (
              <label className="text-xs text-muted">
                Over
                <select value={window} onChange={(e) => setWindow(e.target.value)} className={`${selectCls} mt-1 block`}>
                  {CHANGE_WINDOWS.map((w) => (
                    <option key={w}>{w}</option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
        {single && (
          <label className="min-w-[200px] flex-1 text-xs text-muted">
            {single.label}
            <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" placeholder={single.placeholder} className={`${inputCls} mt-1`} />
          </label>
        )}
        {field === "universe" && (
          <label className="text-xs text-muted">
            Tokens
            <select value={universe} onChange={(e) => setUniverse(e.target.value)} className={`${selectCls} mt-1 block`}>
              <option value="all">All</option>
              <option value="crypto">Crypto only</option>
              <option value="stocks">Tokenized stocks</option>
            </select>
          </label>
        )}
        {field === "sectors" && (
          <fieldset className="flex flex-wrap gap-1.5">
            <legend className="mb-1.5 text-xs text-muted">Any of these sectors</legend>
            {SECTORS.filter((s) => s.id !== "stocks").map((s) => {
              const on = sectors.includes(s.id);
              return (
                <label
                  key={s.id}
                  className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs ${on ? "border-white/25 bg-surface-3 text-foreground" : "border-border-strong text-muted"}`}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => setSectors(on ? sectors.filter((x) => x !== s.id) : [...sectors, s.id])}
                    className="sr-only"
                  />
                  <span aria-hidden className="size-2 rounded-full" style={{ background: s.color }} />
                  {s.name}
                </label>
              );
            })}
          </fieldset>
        )}
        {field === "pressure" && (
          <>
            <label className="text-xs text-muted">
              Side
              <select value={side} onChange={(e) => setSide(e.target.value)} className={`${selectCls} mt-1 block`}>
                <option value="buy">Buy pressure</option>
                <option value="sell">Sell pressure</option>
              </select>
            </label>
            <label className="text-xs text-muted">
              Over
              <select value={pWindow} onChange={(e) => setPWindow(e.target.value)} className={`${selectCls} mt-1 block`}>
                {PRESSURE_WINDOWS.map((w) => (
                  <option key={w}>{w}</option>
                ))}
              </select>
            </label>
          </>
        )}
        {field === "sort" && (
          <>
            <label className="text-xs text-muted">
              Sort by
              <select value={sortKey} onChange={(e) => setSortKey(e.target.value)} className={`${selectCls} mt-1 block`}>
                {SORT_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {SORT_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
            {sortKey === "change" && (
              <label className="text-xs text-muted">
                Over
                <select value={sortWindow} onChange={(e) => setSortWindow(e.target.value)} className={`${selectCls} mt-1 block`}>
                  {CHANGE_WINDOWS.map((w) => (
                    <option key={w}>{w}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="text-xs text-muted">
              Order
              <select value={sortDir} onChange={(e) => setSortDir(e.target.value)} className={`${selectCls} mt-1 block`}>
                <option value="desc">Highest first</option>
                <option value="asc">Lowest first</option>
              </select>
            </label>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2.5 text-xs text-warn">
          {error}
        </p>
      )}
      <div className="mt-3 flex items-center gap-2">
        <button type="submit" className="btn-primary !px-3.5 !py-1.5 !text-[13px]">
          Apply
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg px-3 py-1.5 text-[13px] text-muted hover:text-foreground">
          Cancel
        </button>
        <span className="ml-auto hidden text-[11px] text-subtle sm:inline">Re-runs the search, no AI call</span>
      </div>
    </form>
  );
}
