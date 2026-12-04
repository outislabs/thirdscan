"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Skeleton } from "@/components/ui/card";
import { StreamedSparkline } from "@/components/ui/sparkline";
import { TokenAvatar } from "@/components/ui/token-avatar";
import { formatPercent, formatPrice, formatUsdCompact } from "@/lib/format";
import { compareByGap, WIDE_GAP_PCT, type RadarRow } from "@/lib/stocks/radar";

type SortKey = "ticker" | "issuer" | "token" | "stock" | "gap" | "volume" | "liquidity";
type Dir = "asc" | "desc";

const COLUMNS: { key: SortKey; label: string; numeric: boolean; firstDir: Dir }[] = [
  { key: "ticker", label: "Ticker", numeric: false, firstDir: "asc" },
  { key: "issuer", label: "Issuer", numeric: false, firstDir: "asc" },
  { key: "token", label: "Token price", numeric: true, firstDir: "desc" },
  { key: "stock", label: "Stock price", numeric: true, firstDir: "desc" },
  { key: "gap", label: "Premium / discount", numeric: true, firstDir: "desc" }, // renamed while the market is shut
  { key: "volume", label: "Volume 24h", numeric: true, firstDir: "desc" },
  { key: "liquidity", label: "Liquidity", numeric: true, firstDir: "desc" },
];

/** A broken pairing or a missing quote has no meaningful gap. */
const hasGap = (r: RadarRow) => r.flag === "normal" || r.flag === "wide";

function sortValue(r: RadarRow, key: SortKey): string | number | null {
  switch (key) {
    case "ticker": return r.ticker;
    case "issuer": return r.issuer;
    case "token": return r.tokenPriceUsd;
    case "stock": return r.stockPriceUsd;
    case "gap": return hasGap(r) ? Math.abs(r.premiumPct!) : null;
    case "volume": return r.volume24hUsd;
    case "liquidity": return r.liquidityUsd;
  }
}

function sortRows(rows: RadarRow[], key: SortKey, dir: Dir): RadarRow[] {
  if (key === "gap" && dir === "desc") return [...rows].sort(compareByGap);
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = sortValue(a, key);
    const vb = sortValue(b, key);
    // Empty values sort last in both directions.
    if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1;
    const c = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
    return c * sign || a.ticker.localeCompare(b.ticker);
  });
}

/** While the stock market is shut the gap is the token's move since the last close. */
const gapLabel = (marketOpen: boolean) => (marketOpen ? "Premium / discount" : "Off-hours move");

function Premium({ row, marketOpen }: { row: RadarRow; marketOpen: boolean }) {
  if (row.flag === "no_quote") return <span className="text-subtle">—</span>;
  if (row.flag === "check_ratio") {
    return (
      <span className="num inline-flex items-center gap-1.5 text-muted" title="Gap over 20%: the token may not equal one share, or the pairing is off.">
        {formatPercent(row.premiumPct)}
        <span className="rounded-md border border-border-strong px-1.5 py-0.5 text-[10px] tracking-wide uppercase">check ratio</span>
      </span>
    );
  }
  const p = row.premiumPct!;
  const color = p > 0 ? "text-up" : p < 0 ? "text-down" : "text-muted";
  return (
    <span className={`num ${color}`}>
      {formatPercent(p)}
      <span className="sr-only">
        {marketOpen
          ? p > 0 ? " premium" : p < 0 ? " discount" : ""
          : p > 0 ? " above the last close" : p < 0 ? " below the last close" : ""}
      </span>
    </span>
  );
}

const th = "px-3 pt-1 pb-3 font-normal whitespace-nowrap last:pr-5";
const td = "px-3 py-3.5 whitespace-nowrap last:pr-5";
/** Keeps the ticker visible while the rest of the table scrolls sideways on phones. */
const stickyCell = "sticky left-0 z-10 pl-4 sm:pl-5 group-hover:bg-[#1c1d24]";
/** Opaque cell backgrounds (sticky cells can't be see-through); wide rows get a warn tint. */
const rowBg = "bg-surface";
const wideBg = "bg-[color-mix(in_srgb,var(--color-warn)_4.5%,var(--color-surface))]";

function SortIcon({ dir, active }: { dir: Dir; active: boolean }) {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className={`${active ? "" : "opacity-0"} ${dir === "asc" ? "rotate-180" : ""}`}>
      <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function RadarTable({
  rows,
  marketOpen,
  sparklines,
}: {
  rows: RadarRow[];
  marketOpen: boolean;
  /** 24h hourly closes by token address; streams in after the table. */
  sparklines: Promise<Record<string, number[]>>;
}) {
  const router = useRouter();
  const [sort, setSort] = useState<{ key: SortKey; dir: Dir }>({ key: "gap", dir: "desc" });
  const sorted = useMemo(() => sortRows(rows, sort.key, sort.dir), [rows, sort]);

  if (rows.length === 0) {
    return (
      <p role="status" className="card px-6 py-14 text-center text-sm text-muted">
        No tokenized stocks with at least $10K of liquidity on Solana right now.
      </p>
    );
  }

  const onSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : { key, dir: COLUMNS.find((c) => c.key === key)!.firstDir },
    );

  return (
    <div className="card overflow-hidden bg-surface bg-none pt-4">
      {/* relative: contains the absolutely positioned sr-only labels, so they can't widen the page. */}
      <div className="relative overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-subtle">
          <tr className="border-b border-border">
            {COLUMNS.flatMap((c, i) => {
              const active = sort.key === c.key;
              const spark =
                c.key === "token" ? [<th key="spark" scope="col" className={`${th} text-center`}>Last 24h</th>] : [];
              return [
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                  className={`${th} ${c.numeric ? "text-right" : ""} ${i === 0 ? "sticky left-0 z-10 bg-surface pl-4 sm:pl-5" : ""}`}
                >
                  <button
                    type="button"
                    onClick={() => onSort(c.key)}
                    className={`inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:outline focus-visible:outline-accent ${
                      active ? "text-foreground" : ""
                    }`}
                  >
                    {c.key === "gap" ? gapLabel(marketOpen) : c.label}
                    <SortIcon dir={sort.dir} active={active} />
                  </button>
                  {c.key === "gap" && !marketOpen && (
                    <span className="block text-[10px] font-normal text-subtle">24/7 token · stock closed</span>
                  )}
                </th>,
                ...spark,
              ];
            })}
            <th scope="col" className={th}>Market</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {sorted.map((r) => {
            const wide = r.flag === "wide";
            const href = `/token/${r.address}`;
            return (
              <tr
                key={r.address}
                onClick={(e) => {
                  // Let real links (and modifier-clicks on them) behave normally.
                  if ((e.target as HTMLElement).closest("a")) return;
                  router.push(href);
                }}
                className={`group cursor-pointer transition-colors hover:bg-[#1c1d24] ${wide ? wideBg : ""}`}
              >
                <td
                  className={`${stickyCell} max-w-44 py-2.5 sm:max-w-56 ${
                    wide ? `${wideBg} shadow-[inset_3px_0_0_var(--color-warn)]` : rowBg
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <TokenAvatar src={r.imageUrl} symbol={r.ticker} size={32} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Link href={href} className="font-medium hover:underline focus-visible:outline focus-visible:outline-accent">
                          {r.ticker}
                        </Link>
                        {r.assetType === "etf" && (
                          <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent">ETF</span>
                        )}
                      </div>
                      <div className="truncate text-xs text-muted" title={r.assetName}>
                        {r.symbol} · {r.assetName}
                      </div>
                    </div>
                  </div>
                </td>
                <td className={td}>
                  <span className="rounded-lg border border-border bg-surface-2/60 px-2 py-1 text-xs text-muted">{r.issuer}</span>
                </td>
                <td className={`${td} num text-right`}>{formatPrice(r.tokenPriceUsd)}</td>
                <td className={td}>
                  <div className="flex justify-center">
                    <StreamedSparkline data={sparklines} k={r.address} width={88} height={28} />
                  </div>
                </td>
                <td className={`${td} num text-right`}>{formatPrice(r.stockPriceUsd)}</td>
                <td className={`${td} text-right`}>
                  <Premium row={r} marketOpen={marketOpen} />
                </td>
                <td className={`${td} num text-right`}>{formatUsdCompact(r.volume24hUsd)}</td>
                <td className={`${td} num text-right`}>{formatUsdCompact(r.liquidityUsd)}</td>
                <td className={`${td} text-xs`}>
                  {marketOpen ? (
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-up/10 px-2 py-1 text-up" title="Live stock price">
                      <span aria-hidden className="size-1.5 rounded-full bg-up" /> Open
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface-2 px-2 py-1 text-muted" title="Compared with the last close">
                      <span aria-hidden className="size-1.5 rounded-full bg-subtle" /> Off-hours
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
      <p className="border-t border-border px-5 py-3.5 text-xs leading-relaxed text-subtle">
        {marketOpen
          ? "Premium/discount = (token price − stock price) ÷ stock price."
          : "Off-hours move = (token price − stock’s last close) ÷ last close."}{" "}
        Moves of {WIDE_GAP_PCT}% or more are highlighted; over 20% are marked “check ratio”, since the token may not
        equal one share. xStocks, Ondo, Backpack and Securitize tokens; token prices from Solana DEXs, stock prices
        from Finnhub.
      </p>
    </div>
  );
}

export function RadarSkeleton({ rows = 12 }: { rows?: number }) {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading tokenized stocks">
      <div className="card flex items-center gap-4 p-6">
        <Skeleton className="size-10 rounded-xl" />
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-56" />
          <Skeleton className="h-3 w-40" />
        </div>
        <Skeleton className="ml-auto hidden h-16 w-[420px] rounded-[14px] lg:block" />
      </div>
      <div className="card overflow-hidden">
        <div className="h-11 border-b border-border" />
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3 border-b border-border px-5 py-4 last:border-0">
            <Skeleton className="size-8 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-2.5 w-28" />
            </div>
            <Skeleton className="ml-auto h-6 w-24" />
            <Skeleton className="hidden h-3 w-72 md:block" />
          </div>
        ))}
      </div>
    </div>
  );
}
