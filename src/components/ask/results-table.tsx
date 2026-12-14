import Link from "next/link";
import { Change } from "@/components/ui/change";
import { SafetyBadge } from "@/components/ui/safety-badge";
import { TokenAvatar } from "@/components/ui/token-avatar";
import { StarButton } from "@/components/watchlist/star-button";
import { formatPercent, formatPrice, formatUsdCompact } from "@/lib/format";
import { contextColumn, type ContextColumn } from "@/lib/query/columns";
import { changeWindowOf, type QueryFilters, type SortKey } from "@/lib/query/schema";
import type { ResultRow } from "@/lib/query/types";
import { SECTORS } from "@/lib/sectors/sectors";

const sectorOf = (r: ResultRow) => (r.ticker ? "Tokenized stock" : r.sector ? (SECTORS.find((s) => s.id === r.sector)?.name ?? null) : null);
const sectorColor = (r: ResultRow) => SECTORS.find((s) => s.id === (r.ticker ? "stocks" : r.sector))?.color;

const hours = (h: number | null) => (h === null ? "—" : h < 1 ? `${Math.max(Math.round(h * 60), 1)}m` : h < 48 ? `${Math.round(h)}h` : `${Math.round(h / 24)}d`);

const CONTEXT_LABEL: Record<Exclude<ContextColumn, null>, string> = {
  pressure: "Pressure",
  vs_close: "Vs stock",
  age: "Pool age",
  fdv: "FDV",
  market_cap: "Mkt cap",
};

function ContextCell({ col, row, f }: { col: Exclude<ContextColumn, null>; row: ResultRow; f: QueryFilters }) {
  switch (col) {
    case "vs_close":
      return <Change value={row.vsClosePct} />;
    case "age":
      return <span className="num text-muted">{hours(row.ageHours)}</span>;
    case "fdv":
      return <span className="num">{formatUsdCompact(row.fdvUsd)}</span>;
    case "market_cap":
      return <span className="num">{formatUsdCompact(row.marketCapUsd)}</span>;
    case "pressure": {
      if (row.buyerSharePct === null) return <span className="text-subtle">—</span>;
      const sell = f.pressure?.side === "sell";
      const share = Math.round(sell ? 100 - row.buyerSharePct : row.buyerSharePct);
      const strong = row.strongPressure === (sell ? "sell" : "buy");
      return (
        <span className="inline-flex items-center justify-end gap-1.5">
          <span>
            <span className={`num ${strong ? (sell ? "text-down" : "text-up") : ""}`}>{share}%</span>{" "}
            <span className="text-muted">{sell ? "sellers" : "buyers"}</span>
          </span>
          {strong && <span className="rounded border border-border-strong px-1 text-[11px] text-muted">strong</span>}
        </span>
      );
    }
  }
}

const CONTEXT_SORT: Record<Exclude<ContextColumn, null>, SortKey> = {
  pressure: "pressure",
  vs_close: "vs_close",
  age: "newest",
  fdv: "fdv",
  market_cap: "market_cap",
};

/**
 * A column header that re-sorts the results when the route supports it:
 * a link, with an arrow and aria-sort on the active column.
 */
function SortHeader({
  label,
  sortKey,
  filters,
  sortHref,
  className,
}: {
  label: string;
  sortKey: SortKey;
  filters: QueryFilters;
  sortHref?: (key: SortKey) => string | null;
  className: string;
}) {
  const active = filters.sort.key === sortKey;
  const href = sortHref?.(sortKey) ?? null;
  // "newest" descending means the youngest pool first: the age column's arrow points up.
  const arrow = active ? ((filters.sort.dir === "desc") !== (sortKey === "newest") ? "↓" : "↑") : null;
  return (
    <th className={className} aria-sort={active ? (filters.sort.dir === "desc" ? "descending" : "ascending") : undefined}>
      {href ? (
        <Link href={href} scroll={false} className={`inline-flex items-center gap-1 hover:text-foreground ${active ? "text-foreground" : ""}`} title={`Sort by ${label.toLowerCase()}`}>
          {label}
          <span aria-hidden className={`num w-2.5 ${arrow ? "" : "opacity-0"}`}>{arrow ?? "↓"}</span>
        </Link>
      ) : (
        <span className={active ? "text-foreground" : undefined}>
          {label}
          {arrow && <span aria-hidden className="num ml-1">{arrow}</span>}
        </span>
      )}
    </th>
  );
}

/** Phones show one figure under the change: what the results are sorted by, when it isn't volume or change. */
const SORT_LINE: Partial<Record<SortKey, (r: ResultRow) => string>> = {
  liquidity: (r) => `${formatUsdCompact(r.liquidityUsd)} liq`,
  fdv: (r) => `${formatUsdCompact(r.fdvUsd)} FDV`,
  market_cap: (r) => `${formatUsdCompact(r.marketCapUsd)} mcap`,
};

const starToken = (r: ResultRow) => ({ address: r.address, symbol: r.symbol, name: r.name, imageUrl: r.imageUrl });

function TokenCell({ row }: { row: ResultRow }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <TokenAvatar src={row.imageUrl} symbol={row.symbol} size={28} />
      <span className="min-w-0">
        <span className="block truncate font-medium text-foreground">{row.name}</span>
        <span className="block truncate text-xs text-muted">{row.ticker ? `${row.symbol} · ${row.ticker}` : row.symbol}</span>
      </span>
    </span>
  );
}

/**
 * Ranked results: a table from md up, a list on phones. Every row opens the
 * token page. With `sortHref`, column headers the route can sort by are links.
 */
export function ResultsTable({ rows, filters, sortHref }: { rows: ResultRow[]; filters: QueryFilters; sortHref?: (key: SortKey) => string | null }) {
  const col = contextColumn(filters);
  const window = changeWindowOf(filters);
  const th = "px-3 py-2.5 text-right font-normal";
  const sort = { filters, sortHref };

  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-border text-[11px] text-subtle">
              <th className="w-10 py-2.5 pl-5 text-left font-normal">#</th>
              <th className="px-3 py-2.5 text-left font-normal">Token</th>
              <th className="px-3 py-2.5 text-left font-normal">Sector</th>
              <th className={th}>Price</th>
              <SortHeader label={filters.universe === "stocks" ? "Change" : `${window} change`} sortKey="change" {...sort} className={th} />
              <SortHeader label="Liquidity" sortKey="liquidity" {...sort} className={th} />
              <SortHeader label="Volume 24h" sortKey="volume" {...sort} className={th} />
              {col && <SortHeader label={CONTEXT_LABEL[col]} sortKey={CONTEXT_SORT[col]} {...sort} className={th} />}
              <SortHeader label="Safety" sortKey="safety" {...sort} className="py-2.5 pr-5 pl-3 text-center font-normal" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r, i) => {
              const sector = sectorOf(r);
              return (
                <tr key={r.address} className="group relative transition-colors hover:bg-row-hover">
                  <td className="num py-3 pl-5 text-xs text-subtle">{i + 1}</td>
                  <td className="max-w-[280px] px-3 py-3">
                    <span className="flex items-center gap-1">
                      <Link href={`/token/${r.address}`} className="min-w-0 after:absolute after:inset-0">
                        <TokenCell row={r} />
                      </Link>
                      <StarButton token={starToken(r)} size={15} className="shrink-0" />
                    </span>
                  </td>
                  <td className="px-3 py-3 text-[13px] whitespace-nowrap text-muted">
                    {sector ? (
                      <span className="inline-flex items-center gap-2">
                        <span aria-hidden className="size-1.5 rounded-full" style={{ background: sectorColor(r) }} />
                        {sector}
                      </span>
                    ) : (
                      <span className="text-subtle">—</span>
                    )}
                  </td>
                  <td className="num px-3 py-3 text-right">{formatPrice(r.priceUsd)}</td>
                  <td className="px-3 py-3 text-right">
                    <Change value={r.change?.pct ?? null} />
                  </td>
                  <td className="num px-3 py-3 text-right">{formatUsdCompact(r.liquidityUsd)}</td>
                  <td className="num px-3 py-3 text-right">{formatUsdCompact(r.volume24hUsd)}</td>
                  {col && (
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <ContextCell col={col} row={r} f={filters} />
                    </td>
                  )}
                  <td className="py-3 pr-5 pl-3 text-center">
                    <SafetyBadge score={r.safety?.score ?? null} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-border md:hidden">
        {rows.map((r, i) => {
          const sector = sectorOf(r);
          const sortedBy = SORT_LINE[filters.sort.key]?.(r);
          const extra = sortedBy ? (
            <span className="num">{sortedBy}</span>
          ) : col === "pressure" || col === "age" ? (
              <ContextCell col={col} row={r} f={filters} />
            ) : col === "vs_close" ? (
              <span className="num">{formatPercent(r.vsClosePct)} vs stock</span>
            ) : (
              <span className="num">{formatUsdCompact(r.volume24hUsd)} vol</span>
            );
          return (
            <li key={r.address} className="flex items-center transition-colors hover:bg-row-hover">
              <Link href={`/token/${r.address}`} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4">
                <span className="num w-4 shrink-0 text-[11px] text-subtle">{i + 1}</span>
                <TokenAvatar src={r.imageUrl} symbol={r.symbol} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{r.name}</span>
                  <span className="block truncate text-xs text-muted">{[r.ticker ?? r.symbol, sector].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="shrink-0 text-right text-[13px]">
                  <Change value={col === "vs_close" ? r.vsClosePct : (r.change?.pct ?? null)} className="block" />
                  <span className="block text-xs text-muted">{col === "vs_close" && !sortedBy ? <span className="num">{formatUsdCompact(r.volume24hUsd)} vol</span> : extra}</span>
                </span>
                <SafetyBadge score={r.safety?.score ?? null} />
              </Link>
              <StarButton token={starToken(r)} size={15} className="mr-2 shrink-0" />
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function ResultsTableSkeleton() {
  return (
    <div aria-hidden className="divide-y divide-border">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3.5 md:px-5">
          <div className="skeleton size-8 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <div className="skeleton h-4 w-32" />
            <div className="skeleton h-3 w-20" />
          </div>
          <div className="skeleton h-4 w-16" />
          <div className="skeleton hidden h-4 w-16 md:block" />
          <div className="skeleton h-6 w-9" />
        </div>
      ))}
    </div>
  );
}
