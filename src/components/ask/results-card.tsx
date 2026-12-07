import type { ReactNode } from "react";
import { changeWindowOf, type QueryFilters, type SortKey } from "@/lib/query/schema";
import type { QueryResult } from "@/lib/query/types";
import { ResultsTable } from "./results-table";

export function sortLabel(f: QueryFilters): string {
  const dir = f.sort.dir === "desc" ? "highest" : "lowest";
  switch (f.sort.key) {
    case "volume":
      return `24h volume, ${dir} first`;
    case "change":
      return `${f.sort.window ?? changeWindowOf(f)} change, ${dir} first`;
    case "newest":
      return f.sort.dir === "desc" ? "newest pool first" : "oldest pool first";
    case "pressure":
      return `${f.pressure?.side === "sell" ? "sellers'" : "buyers'"} share of wallets`;
    case "vs_close":
      return `move vs the stock, ${dir} first`;
    case "fdv":
      return `FDV, ${dir} first`;
    case "market_cap":
      return `market cap, ${dir} first`;
    case "liquidity":
      return `liquidity, ${dir} first`;
    case "safety":
      return `safety score, ${dir} first`;
    case "trending":
      return "trending";
  }
}

/**
 * The ranked results card shared by Ask and the Screener: count, how it's
 * ranked, the table (sortable when `sortHref` is given), an empty state and
 * how the query ran. `action` is a link in the header (e.g. "Open in Ask").
 */
export function ResultsCard({
  result,
  filters,
  empty,
  action,
  sortHref,
}: {
  result: QueryResult;
  filters: QueryFilters;
  empty: ReactNode;
  action?: ReactNode;
  sortHref?: (key: SortKey) => string | null;
}) {
  const { rows } = result;
  return (
    <section aria-label="Results" className="card overflow-hidden">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border px-4 py-3.5 md:px-5">
        <h2 className="text-[15px] font-medium">
          {rows.length === 0 ? "No matches" : `${rows.length} ${rows.length === 1 ? "result" : "results"}`}
          {result.matched > rows.length && <span className="font-normal text-muted"> of {result.matched} matches</span>}
        </h2>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          {rows.length > 0 && (
            <p className="text-xs text-subtle">
              {filters.universe === "stocks" ? "Change is vs the stock's price" : `Change over ${changeWindowOf(filters)}`} · ranked by {sortLabel(filters)}
            </p>
          )}
          {action}
        </div>
      </header>
      {rows.length > 0 ? <ResultsTable rows={rows} filters={filters} sortHref={sortHref} /> : empty}
      {result.notes.length > 0 && (
        <footer className="border-t border-border px-4 py-3 md:px-5">
          <p className="text-[11px] tracking-[0.08em] text-subtle uppercase">How this ran</p>
          <ul className="mt-1.5 space-y-1 text-xs text-muted">
            {result.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </footer>
      )}
    </section>
  );
}
