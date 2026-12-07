import Link from "next/link";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { AlertIcon } from "@/components/icons";
import { Notice, waitText } from "@/components/ask/ask-results";
import { ResultsCard } from "@/components/ask/results-card";
import { ResultsTableSkeleton } from "@/components/ask/results-table";
import { AskRateLimitedError, withQueryBudget } from "@/lib/ai/ask";
import { runQuery } from "@/lib/query/execute";
import { resortFilters } from "@/lib/query/screener";
import { canonicalKey, encodeFilters, type QueryFilters, type SortKey } from "@/lib/query/schema";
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
      <ResultsCard
        result={result}
        filters={filters}
        sortHref={sortHref}
        action={
          <Link href={`/ask?f=${encodeURIComponent(encodeFilters(filters))}`} className="text-xs text-muted underline-offset-2 hover:text-foreground hover:underline">
            Open in Ask
          </Link>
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
