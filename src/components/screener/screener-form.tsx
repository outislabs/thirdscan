"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CloseIcon } from "@/components/icons";
import { filterChips } from "@/lib/query/chips";
import {
  changeWindows,
  fieldAvailability,
  filtersFromForm,
  formFromFilters,
  LIMIT_OPTIONS,
  sortOptions,
  type RangeField,
  type ScreenerForm as Form,
  type SingleField,
} from "@/lib/query/screener";
import { encodeFilters, PRESSURE_WINDOWS, routeOf, SORT_LABELS, type QueryFilters } from "@/lib/query/schema";
import { SECTORS } from "@/lib/sectors/sectors";

const inputCls =
  "num h-9 w-full min-w-0 rounded-lg border border-white/10 bg-background px-2.5 text-sm placeholder:text-subtle focus:border-white/25 focus:outline-none disabled:opacity-40";
const selectCls = "h-9 w-full rounded-lg border border-white/10 bg-background px-2 text-sm focus:border-white/25 focus:outline-none disabled:opacity-40";
const labelCls = "text-xs text-muted";

const RANGE_META: Record<RangeField, { label: string }> = {
  priceChange: { label: "Price change (%)" },
  volume24hUsd: { label: "24h volume ($)" },
  liquidityUsd: { label: "Liquidity ($)" },
  fdvUsd: { label: "FDV ($)" },
  marketCapUsd: { label: "Market cap ($)" },
  ageHours: { label: "Pool age" },
  vsClosePct: { label: "Vs stock price (%)" },
};

const SINGLE_META: Record<SingleField, { label: string }> = {
  minHolders: { label: "Holders at least" },
  maxTop10HoldersPct: { label: "Top 10 hold at most (%)" },
  minSafety: { label: "Safety score at least" },
};

/**
 * The Screener's filters. Applying validates here (bad values are explained
 * by the field) and puts the filters in the URL (`f=`, the same encoding as
 * Ask), so a screen can be shared, bookmarked or opened in Ask. No AI call.
 */
export function ScreenerForm({ filters }: { filters: QueryFilters }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => formFromFilters(filters));
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Phones: the form is a bottom sheet behind a "Filters" bar.
  const [sheet, setSheet] = useState(false);
  const active = filterChips(filters).filter((c) => c.field !== "sort");

  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheet(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [sheet]);
  const route = routeOf(form);
  const off = fieldAvailability(route);
  const windows = changeWindows(route);
  const sorts = sortOptions(route);

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const setRange = (k: RangeField, side: "min" | "max", v: string) =>
    setForm((f) => ({ ...f, ranges: { ...f.ranges, [k]: { ...f.ranges[k], [side]: v } } }));
  const setSingle = (k: SingleField, v: string) => setForm((f) => ({ ...f, singles: { ...f.singles, [k]: v } }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = filtersFromForm(form);
    setErrors(r.fieldErrors);
    if (!r.filters) return;
    setSheet(false);
    router.push(`/screener?f=${encodeURIComponent(encodeFilters(r.filters))}`, { scroll: false });
  }

  const range = (k: RangeField) => {
    const disabled = off[k];
    const err = errors[`${k}.min`] ?? errors[`${k}.max`];
    return (
      <div key={k} title={disabled ?? undefined}>
        <span className={labelCls}>{RANGE_META[k].label}</span>
        <div className="mt-1 grid grid-cols-2 gap-1.5">
          <input
            aria-label={`${RANGE_META[k].label}, minimum`}
            value={form.ranges[k].min}
            onChange={(e) => setRange(k, "min", e.target.value)}
            disabled={!!disabled}
            inputMode={k === "ageHours" ? "text" : "decimal"}
            placeholder={disabled ? "n/a" : "min"}
            className={`${inputCls} ${errors[`${k}.min`] ? "border-warn/60" : ""}`}
          />
          <input
            aria-label={`${RANGE_META[k].label}, maximum`}
            value={form.ranges[k].max}
            onChange={(e) => setRange(k, "max", e.target.value)}
            disabled={!!disabled}
            inputMode={k === "ageHours" ? "text" : "decimal"}
            placeholder={disabled ? "n/a" : k === "ageHours" ? "max, e.g. 24h" : "max"}
            className={`${inputCls} ${errors[`${k}.max`] ? "border-warn/60" : ""}`}
          />
        </div>
        {err ? <p className="mt-1 text-[11px] text-warn">{err}</p> : disabled ? <p className="mt-1 text-[11px] text-subtle">{disabled}</p> : null}
      </div>
    );
  };

  const single = (k: SingleField) => {
    const disabled = off[k];
    return (
      <label key={k} className="block" title={disabled ?? undefined}>
        <span className={labelCls}>{SINGLE_META[k].label}</span>
        <input
          value={form.singles[k]}
          onChange={(e) => setSingle(k, e.target.value)}
          disabled={!!disabled}
          inputMode="decimal"
          placeholder={disabled ? "n/a" : "any"}
          className={`${inputCls} mt-1 ${errors[k] ? "border-warn/60" : ""}`}
        />
        {errors[k] ? <p className="mt-1 text-[11px] text-warn">{errors[k]}</p> : disabled ? <p className="mt-1 text-[11px] text-subtle">{disabled}</p> : null}
      </label>
    );
  };

  const hasErrors = Object.keys(errors).length > 0;
  const actions = (
    <>
      <Link href="/screener" scroll={false} className="rounded-lg px-3 py-2 text-[13px] text-muted hover:text-foreground">
        Reset
      </Link>
      <button type="submit" className="btn-primary !px-4 !py-2 !text-[13px]">
        Run screen
      </button>
    </>
  );

  return (
    <>
    <button
      type="button"
      onClick={() => setSheet(true)}
      aria-haspopup="dialog"
      aria-expanded={sheet}
      className="card flex w-full items-center gap-3 px-3.75 py-3 text-left md:hidden"
    >
      <span className="text-[14px] font-medium">Filters</span>
      {active.length > 0 && <span className="num rounded-md bg-surface-3 px-1.5 text-[12px] text-foreground">{active.length}</span>}
      <span className="min-w-0 flex-1 truncate text-[13px] text-muted">{active.length ? active.map((c) => c.label).join(", ") : "None: busiest tokens"}</span>
      <span className="text-[13px] text-accent">Edit</span>
    </button>
    {sheet && <button type="button" aria-label="Close filters" onClick={() => setSheet(false)} className="fade-in fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden" />}
    <form
      onSubmit={submit}
      aria-label="Screener filters"
      role={sheet ? "dialog" : undefined}
      aria-modal={sheet ? true : undefined}
      className={`card p-3.75 sm:p-6 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-50 max-md:max-h-[88dvh] max-md:overflow-y-auto max-md:rounded-b-none max-md:bg-surface max-md:pt-0 max-md:pb-0 ${sheet ? "" : "max-md:hidden"}`}
    >
      <div className="sticky top-0 z-10 -mx-3.75 mb-1 flex items-center justify-between border-b border-border bg-surface px-3.75 py-3 md:hidden">
        <span className="text-[15px] font-medium">Filters</span>
        <button type="button" onClick={() => setSheet(false)} aria-label="Close filters" className="grid size-8 place-items-center rounded-lg text-muted hover:text-foreground">
          <CloseIcon size={16} />
        </button>
      </div>
      <div className="grid gap-x-6 gap-y-5 lg:grid-cols-3">
        <fieldset className="min-w-0 space-y-3.5">
          <legend className="mb-3 text-[13px] font-medium text-foreground">Tokens</legend>
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-background p-0.5" role="radiogroup" aria-label="Universe">
            {(
              [
                ["all", "All"],
                ["crypto", "Crypto"],
                ["stocks", "Stocks"],
              ] as const
            ).map(([id, name]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={form.universe === id}
                onClick={() => set({ universe: id })}
                className={`rounded-md py-1.5 text-[13px] transition-colors ${form.universe === id ? "bg-surface-3 text-foreground" : "text-muted hover:text-foreground"}`}
              >
                {name}
              </button>
            ))}
          </div>
          <div>
            <span className={labelCls}>Sectors {route !== "stocks" && <span className="text-subtle">(any of)</span>}</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {SECTORS.filter((s) => s.id !== "stocks").map((s) => {
                const on = form.sectors.includes(s.id);
                const disabled = form.universe === "stocks";
                return (
                  <label
                    key={s.id}
                    className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs ${disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer"} ${
                      on && !disabled ? "border-white/25 bg-surface-3 text-foreground" : "border-border-strong text-muted"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={on && !disabled}
                      disabled={disabled}
                      onChange={() => set({ sectors: on ? form.sectors.filter((x) => x !== s.id) : [...form.sectors, s.id] })}
                      className="sr-only"
                    />
                    <span aria-hidden className="size-2 rounded-full" style={{ background: s.color }} />
                    {s.name}
                  </label>
                );
              })}
            </div>
            {route === "sector" && <p className="mt-1.5 text-[11px] text-subtle">Sector screens use CoinGecko&apos;s category data: 24h or 7d change, no pool age, pressure or holders.</p>}
          </div>
          {range("vsClosePct")}
        </fieldset>

        <fieldset className="min-w-0 space-y-3.5">
          <legend className="mb-3 text-[13px] font-medium text-foreground">Market</legend>
          <div className="grid grid-cols-[1fr_auto] items-start gap-1.5">
            {range("priceChange")}
            <label className="block">
              <span className={labelCls}>Over</span>
              <select
                value={windows.includes(form.changeWindow) ? form.changeWindow : "24h"}
                onChange={(e) => set({ changeWindow: e.target.value as Form["changeWindow"] })}
                disabled={!!off.priceChange}
                className={`${selectCls} mt-1 w-[72px]`}
              >
                {windows.map((w) => (
                  <option key={w}>{w}</option>
                ))}
              </select>
            </label>
          </div>
          {range("volume24hUsd")}
          {range("liquidityUsd")}
          {range("fdvUsd")}
          {range("marketCapUsd")}
        </fieldset>

        <fieldset className="min-w-0 space-y-3.5">
          <legend className="mb-3 text-[13px] font-medium text-foreground">Activity and holders</legend>
          {range("ageHours")}
          <div title={off.pressure ?? undefined}>
            <span className={labelCls}>Buy or sell pressure</span>
            <div className="mt-1 grid grid-cols-[1fr_72px] gap-1.5">
              <select
                aria-label="Pressure side"
                value={form.pressureSide}
                onChange={(e) => set({ pressureSide: e.target.value as Form["pressureSide"] })}
                disabled={!!off.pressure}
                className={selectCls}
              >
                <option value="">Any</option>
                <option value="buy">Buyers lead</option>
                <option value="sell">Sellers lead</option>
              </select>
              <select
                aria-label="Pressure window"
                value={form.pressureWindow}
                onChange={(e) => set({ pressureWindow: e.target.value as Form["pressureWindow"] })}
                disabled={!!off.pressure || !form.pressureSide}
                className={selectCls}
              >
                {PRESSURE_WINDOWS.map((w) => (
                  <option key={w}>{w}</option>
                ))}
              </select>
            </div>
            {off.pressure && <p className="mt-1 text-[11px] text-subtle">{off.pressure}</p>}
          </div>
          {single("minHolders")}
          {single("maxTop10HoldersPct")}
          {single("minSafety")}
        </fieldset>
      </div>

      <div className="mt-5 flex flex-wrap items-end gap-2.5 border-t border-border pt-4">
        <label className="block">
          <span className={labelCls}>Sort by</span>
          <select
            value={form.sortKey && sorts.includes(form.sortKey) ? form.sortKey : ""}
            onChange={(e) => set({ sortKey: e.target.value as Form["sortKey"] })}
            className={`${selectCls} mt-1 w-[170px]`}
          >
            <option value="">Best fit for the filters</option>
            {sorts.map((k) => (
              <option key={k} value={k}>
                {k === "change" ? `Price change (${windows.includes(form.changeWindow) ? form.changeWindow : "24h"})` : SORT_LABELS[k][0].toUpperCase() + SORT_LABELS[k].slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelCls}>Order</span>
          <select
            value={form.sortDir}
            onChange={(e) => set({ sortDir: e.target.value as Form["sortDir"] })}
            disabled={!form.sortKey}
            className={`${selectCls} mt-1 w-[130px]`}
          >
            <option value="desc">Highest first</option>
            <option value="asc">Lowest first</option>
          </select>
        </label>
        <label className="block">
          <span className={labelCls}>Show</span>
          <select value={form.limit} onChange={(e) => set({ limit: Number(e.target.value) })} className={`${selectCls} mt-1 w-[72px]`}>
            {LIMIT_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <div className="ml-auto flex items-center gap-2 max-md:hidden">{actions}</div>
      </div>
      {hasErrors && (
        <p role="alert" className="mt-2.5 text-xs text-warn">
          Fix the highlighted {Object.keys(errors).length === 1 ? "field" : "fields"} to run the screen.
        </p>
      )}
      <div className="sticky bottom-0 -mx-3.75 mt-4 flex items-center justify-end gap-2 border-t border-border bg-surface px-3.75 py-3 md:hidden">{actions}</div>
    </form>
    </>
  );
}
