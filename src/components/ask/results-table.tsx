import Link from "next/link";
import { Change } from "@/components/ui/change";
import { SafetyBadge } from "@/components/ui/safety-badge";
import { TokenAvatar } from "@/components/ui/token-avatar";
import { formatPercent, formatPrice, formatUsdCompact } from "@/lib/format";
import { contextColumn, type ContextColumn } from "@/lib/query/columns";
import { changeWindowOf, type QueryFilters } from "@/lib/query/schema";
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
          <span className={`num ${strong ? (sell ? "text-down" : "text-up") : ""}`}>
            {share}% {sell ? "sellers" : "buyers"}
          </span>
          {strong && <span className="rounded border border-border-strong px-1 text-[10px] text-muted uppercase">strong</span>}
        </span>
      );
    }
  }
}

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

/** Ranked results: a table from md up, a list on phones. Every row opens the token page. */
export function ResultsTable({ rows, filters }: { rows: ResultRow[]; filters: QueryFilters }) {
  const col = contextColumn(filters);
  const window = changeWindowOf(filters);
  const th = "px-3 py-2.5 text-right font-normal";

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
              <th className={th}>{filters.universe === "stocks" ? "Change" : `${window} change`}</th>
              <th className={th}>Liquidity</th>
              <th className={th}>Volume 24h</th>
              {col && <th className={th}>{CONTEXT_LABEL[col]}</th>}
              <th className="py-2.5 pr-5 pl-3 text-center font-normal">Safety</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r, i) => {
              const sector = sectorOf(r);
              return (
                <tr key={r.address} className="group relative transition-colors hover:bg-row-hover">
                  <td className="num py-3 pl-5 text-xs text-subtle">{i + 1}</td>
                  <td className="max-w-[260px] px-3 py-3">
                    <Link href={`/token/${r.address}`} className="after:absolute after:inset-0">
                      <TokenCell row={r} />
                    </Link>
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
          const extra =
            col === "pressure" || col === "age" ? (
              <ContextCell col={col} row={r} f={filters} />
            ) : col === "vs_close" ? (
              <span className="num">{formatPercent(r.vsClosePct)} vs stock</span>
            ) : (
              <span className="num">{formatUsdCompact(r.volume24hUsd)} vol</span>
            );
          return (
            <li key={r.address}>
              <Link href={`/token/${r.address}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-row-hover">
                <span className="num w-4 shrink-0 text-[11px] text-subtle">{i + 1}</span>
                <TokenAvatar src={r.imageUrl} symbol={r.symbol} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{r.name}</span>
                  <span className="block truncate text-xs text-muted">{[r.ticker ?? r.symbol, sector].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="shrink-0 text-right text-[13px]">
                  <Change value={col === "vs_close" ? r.vsClosePct : (r.change?.pct ?? null)} className="block" />
                  <span className="block text-xs text-muted">{col === "vs_close" ? <span className="num">{formatUsdCompact(r.volume24hUsd)} vol</span> : extra}</span>
                </span>
                <SafetyBadge score={r.safety?.score ?? null} />
              </Link>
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
