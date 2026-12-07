import type { Metadata } from "next";
import { Suspense } from "react";
import { ScreenerForm } from "@/components/screener/screener-form";
import { ScreenerPresets } from "@/components/screener/screener-presets";
import { ScreenerResults, ScreenerResultsSkeleton } from "@/components/screener/screener-results";
import Link from "next/link";
import { matchingPreset } from "@/lib/query/screener";
import { canonicalKey, decodeFilters, validateFilters, type QueryFilters } from "@/lib/query/schema";

export const metadata: Metadata = { title: "Screener" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Screener: the same query engine as Ask, driven by a filter form instead of
 * a question. The filters live in the URL (`f=`, the encoding Ask uses), so
 * every screen is a link. No AI calls.
 */
export default function ScreenerPage({ searchParams }: PageProps<"/screener">) {
  return (
    <Suspense fallback={<ScreenerShell filters={null} loading />}>
      <Screener searchParams={searchParams} />
    </Suspense>
  );
}

async function Screener({ searchParams }: Pick<PageProps<"/screener">, "searchParams">) {
  const sp = await searchParams;
  const decoded = decodeFilters(first(sp.f));
  return <ScreenerShell filters={decoded?.filters ?? null} issues={decoded?.issues.map((i) => i.message) ?? []} />;
}

function ScreenerShell({ filters, issues = [], loading = false }: { filters: QueryFilters | null; issues?: string[]; loading?: boolean }) {
  const current = filters ?? validateFilters({}).filters;
  const preset = filters ? matchingPreset(filters) : null;
  const key = canonicalKey(current);
  return (
    <div className="space-y-3 sm:space-y-4">
      <ScreenerPresets filters={filters} />
      <ScreenerForm key={key} filters={current} />
      <p className="px-1 text-[13px] text-muted">
        {preset ? (
          <>
            <span className="text-foreground">{preset.label}:</span> {preset.description}
          </>
        ) : filters ? (
          "Your screen, on live market data. Click a column header to re-sort."
        ) : (
          <>
            No filters yet, so these are the busiest Solana tokens. Pick a preset, set filters, or{" "}
            <Link href="/ask" className="text-foreground underline-offset-2 hover:underline">
              ask in plain English
            </Link>
            .
          </>
        )}
      </p>
      {loading ? (
        <ScreenerResultsSkeleton />
      ) : (
        <Suspense key={`results:${key}`} fallback={<ScreenerResultsSkeleton />}>
          <ScreenerResults filters={current} issues={issues} />
        </Suspense>
      )}
    </div>
  );
}
