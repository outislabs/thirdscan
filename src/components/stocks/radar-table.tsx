"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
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
      <span className="inline-flex items-center gap-1.5 text-muted" title="Gap over 20%: the token may not equal one share, or the pairing is off.">
        {formatPercent(row.premiumPct)}
        <span className="rounded border border-border px-1 text-[10px] uppercase tracking-wide">check ratio</span>
      </span>
    );
  }
  const p = row.premiumPct!;
  const color = p > 0 ? "text-up" : p < 0 ? "text-down" : "text-muted";
  return (
    <span className={`font-medium ${color}`}>
      {formatPercent(p)}
      <span className="sr-only">
        {marketOpen
          ? p > 0 ? " premium" : p < 0 ? " discount" : ""
          : p > 0 ? " above the last close" : p < 0 ? " below the last close" : ""}
      </span>
    </span>
  );
}

const th = "px-3 py-2.5 font-medium whitespace-nowrap";
const td = "px-3 py-3 whitespace-nowrap tabular-nums";
/** Keeps the ticker visible while the rest of the table scrolls sideways on phones. */
const stickyCell = "sticky left-0 z-10 group-hover:bg-surface-2";
/** Opaque cell backgrounds (sticky cells can't be see-through); wide rows get a warn tint. */
const rowBg = "bg-surface";
const wideBg = "bg-[color-mix(in_srgb,var(--color-warn)_6%,var(--color-surface))]";

export function RadarTable({ rows, marketOpen }: { rows: RadarRow[]; marketOpen: boolean }) {
  const router = useRouter();
  const [sort, setSort] = useState<{ key: SortKey; dir: Dir }>({ key: "gap", dir: "desc" });
  const sorted = useMemo(() => sortRows(rows, sort.key, sort.dir), [rows, sort]);

  if (rows.length === 0) {
    return (
      <p className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">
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
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full text-sm">
        <thead className="border-b border-border text-left text-xs text-muted">
          <tr>
            {COLUMNS.map((c, i) => {
              const active = sort.key === c.key;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                  className={`${th} ${c.numeric ? "text-right" : ""} ${i === 0 ? "sticky left-0 z-10 bg-surface" : ""}`}
                >
                  <button
                    type="button"
                    onClick={() => onSort(c.key)}
                    className={`inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:outline focus-visible:outline-accent ${
                      active ? "text-foreground" : ""
                    }`}
                  >
                    {c.key === "gap" ? gapLabel(marketOpen) : c.label}
                    <span aria-hidden className={active ? "" : "opacity-0"}>
                      {sort.dir === "asc" ? "↑" : "↓"}
                    </span>
                  </button>
                  {c.key === "gap" && !marketOpen && (
                    <span className="block text-[10px] font-normal text-subtle">24/7 token · stock closed</span>
                  )}
                </th>
              );
            })}
            <th scope="col" className={th}>Stock market</th>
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
                className={`group cursor-pointer transition-colors hover:bg-surface-2 ${wide ? wideBg : ""}`}
              >
                <td
                  className={`${stickyCell} max-w-44 py-2.5 sm:max-w-60 ${
                    wide ? `${wideBg} shadow-[inset_3px_0_0_var(--color-warn)]` : rowBg
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <TokenAvatar src={r.imageUrl} symbol={r.ticker} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Link href={href} className="font-medium hover:underline focus-visible:outline focus-visible:outline-accent">
                          {r.ticker}
                        </Link>
                        {r.assetType === "etf" && (
                          <span className="rounded border border-border px-1 text-[10px] font-medium text-muted">ETF</span>
                        )}
                      </div>
                      <div className="truncate text-xs text-muted" title={r.assetName}>
                        {r.symbol} · {r.assetName}
                      </div>
                    </div>
                  </div>
                </td>
                <td className={`${td} text-muted`}>{r.issuer}</td>
                <td className={`${td} text-right font-mono`}>{formatPrice(r.tokenPriceUsd)}</td>
                <td className={`${td} text-right font-mono`}>{formatPrice(r.stockPriceUsd)}</td>
                <td className={`${td} text-right`}>
                  <Premium row={r} marketOpen={marketOpen} />
                </td>
                <td className={`${td} text-right`}>{formatUsdCompact(r.volume24hUsd)}</td>
                <td className={`${td} text-right`}>{formatUsdCompact(r.liquidityUsd)}</td>
                <td className={`${td} text-xs`}>
                  {marketOpen ? (
                    <span className="inline-flex items-center gap-1.5 text-up">
                      <span aria-hidden className="size-1.5 rounded-full bg-up" /> Open · live
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-muted">
                      <span aria-hidden className="size-1.5 rounded-full bg-subtle" /> Off-hours · vs last close
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="border-t border-border px-3 py-2 text-xs text-subtle">
        {marketOpen
          ? "Premium/discount = (token price − stock price) ÷ stock price."
          : "Off-hours move = (token price − stock’s last close) ÷ last close."}{" "}
        Moves of {WIDE_GAP_PCT}% or more are highlighted; over 20% are marked “check ratio”, since the token may not
        equal one share.
      </p>
    </div>
  );
}

export function RadarSkeleton({ rows = 12 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading tokenized stocks">
      <div className="h-14 animate-pulse rounded-lg border border-border bg-surface" />
      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <div className="h-10 border-b border-border" />
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3 border-b border-border px-3 py-3 last:border-0">
            <div className="size-6 animate-pulse rounded-full bg-surface-2" />
            <div className="h-3 w-24 animate-pulse rounded bg-surface-2" />
            <div className="ml-auto h-3 w-56 animate-pulse rounded bg-surface-2" />
          </div>
        ))}
      </div>
    </div>
  );
}
