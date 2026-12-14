import Link from "next/link";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { AlertIcon } from "@/components/icons";
import { Notice, waitText } from "@/components/ask/ask-results";
import { SaveScreenButton } from "@/components/watchlist/save-screen-button";
import { ResultsCard } from "@/components/ask/results-card";
import { ResultsTableSkeleton } from "@/components/ask/results-table";
import { AskRateLimitedError, withQueryBudget } from "@/lib/ai/ask";
import { runQuery } from "@/lib/query/execute";
import { resortFilters, sortOptions } from "@/lib/query/screener";
import { canonicalKey, encodeFilters, routeOf, SORT_LABELS, type QueryFilters, type SortKey } from "@/lib/query/schema";
import type { QueryResult } from "@/lib/query/types";
import { clientIp } from "@/lib/rate-limit";

const screenHref = (f: QueryFilters) => `/screener?f=${encodeURIComponent(encodeFilters(f))}`;

/**
 * The screen's results: the query engine on the URL's filters (cached 10
 * minutes per filter set, counted against the per-visitor query limit), in
 * the table Ask uses, with sortable columns. No AI calls.
 */
export async function ScreenerResults({ filters, issues }: { filters: QueryFilters; issues: string[] }) {
  const ip = clientIp(await headers());
  const self = screenHref(filters);

  let result: QueryResult;
  try {
    result = await withQueryBudget(ip, `query:${canonicalKey(filters)}`, () => runQuery(filters));
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof AskRateLimitedError) {
      return <Notice title={`Too many screens in a short time. Try again in ${waitText(err.retryAfterSeconds)}.`} />;
    }
    console.error(`[screener] query failed: ${err instanceof Error ? `${err.name}: ${err.message}` : "unknown"}`);
    return (
      <Notice title="Couldn't load market data right now." retry={self}>
        The data provider didn&apos;t answer in time. Trying again usually works.
      </Notice>
    );
  }

  const sortHref = (key: SortKey) => {
    const next = resortFilters(filters, key);
    return next ? screenHref(next) : null;
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {issues.length > 0 && (
        <ul className="space-y-1.5 rounded-xl border border-warn/20 bg-warn/[0.05] px-4 py-3 text-[13px] text-warn">
          {issues.map((n) => (
            <li key={n} className="flex items-start gap-2">
              <AlertIcon size={14} className="mt-0.5 shrink-0" />
              <span>{n}</span>
            </li>
          ))}
        </ul>
      )}
      {result.rows.length > 1 && <MobileSort filters={filters} sortHref={sortHref} />}
      <ResultsCard
        result={result}
        filters={filters}
        sortHref={sortHref}
        action={
          <>
            <SaveScreenButton kind="screener" filters={filters} />
            <Link href={`/ask?f=${encodeURIComponent(encodeFilters(filters))}`} className="text-xs text-muted underline-offset-2 hover:text-foreground hover:underline">
              Open in Ask
            </Link>
          </>
        }
        empty={
          <div className="px-4 py-8 md:px-5">
            <p className="text-[15px] text-foreground">No tokens match all of these filters right now.</p>
            <p className="mt-1.5 text-sm text-muted">
              Loosen a filter above, try a preset, or{" "}
              <Link href="/ask" className="text-foreground underline underline-offset-2">
                ask in plain English
              </Link>
              .
            </p>
          </div>
        }
      />
    </div>
  );
}

const SHORT: Partial<Record<SortKey, string>> = { volume: "Volume", change: "Change", vs_close: "Vs stock", market_cap: "Mkt cap", fdv: "FDV", newest: "Newest", pressure: "Pressure" };

/** Phones have no column headers, so the sorts are a row of chips; the active one flips direction. */
function MobileSort({ filters, sortHref }: { filters: QueryFilters; sortHref: (key: SortKey) => string | null }) {
  const keys = sortOptions(routeOf(filters)).filter((k) => k !== "pressure" || filters.pressure);
  return (
    <nav aria-label="Sort results" className="-mx-3 flex items-center gap-1.5 overflow-x-auto px-3 md:hidden">
      <span className="shrink-0 pr-1 text-xs text-subtle">Sort</span>
      {keys.map((k) => {
        const href = sortHref(k);
        const on = filters.sort.key === k;
        const label = SHORT[k] ?? SORT_LABELS[k][0].toUpperCase() + SORT_LABELS[k].slice(1);
        const arrow = on ? ((filters.sort.dir === "desc") !== (k === "newest") ? " ↓" : " ↑") : "";
        const cls = `shrink-0 rounded-md border px-2.5 py-1 text-[12px] whitespace-nowrap ${on ? "border-white/25 bg-surface-3 text-foreground" : "border-border-strong text-muted"}`;
        return href ? (
          <Link key={k} href={href} scroll={false} aria-current={on ? "true" : undefined} className={cls}>
            {label}
            {arrow}
          </Link>
        ) : (
          <span key={k} className={cls}>
            {label}
            {arrow}
          </span>
        );
      })}
    </nav>
  );
}

export function ScreenerResultsSkeleton() {
  return (
    <section aria-hidden className="card overflow-hidden">
      <div className="border-b border-border px-4 py-3.5 md:px-5">
        <div className="skeleton h-4 w-28" />
      </div>
      <ResultsTableSkeleton />
      <p className="sr-only" role="status">
        Running the screen…
      </p>
    </section>
  );
}
