import type { Metadata } from "next";
import { Suspense } from "react";
import { ScreenerForm } from "@/components/screener/screener-form";
import { ScreenerPresets } from "@/components/screener/screener-presets";
import { filterChips } from "@/lib/query/chips";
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
    <Suspense fallback={<ScreenerShell filters={null} />}>
      <Screener searchParams={searchParams} />
    </Suspense>
  );
}

async function Screener({ searchParams }: Pick<PageProps<"/screener">, "searchParams">) {
  const sp = await searchParams;
  const decoded = decodeFilters(first(sp.f));
  return <ScreenerShell filters={decoded?.filters ?? null} issues={decoded?.issues.map((i) => i.message) ?? []} />;
}

function ScreenerShell({ filters, issues = [] }: { filters: QueryFilters | null; issues?: string[] }) {
  const current = filters ?? validateFilters({}).filters;
  const preset = filters ? matchingPreset(filters) : null;
  const chips = filterChips(current);
  return (
    <div className="space-y-3 sm:space-y-4">
      <ScreenerPresets filters={filters} />
      <ScreenerForm key={canonicalKey(current)} filters={current} />
      {issues.length > 0 && (
        <ul className="space-y-1 text-xs text-warn">
          {issues.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      <p className="px-1 text-[13px] text-muted">
        {preset ? <span className="text-foreground">{preset.label}: </span> : null}
        {preset ? preset.description : chips.length ? `Screening for ${chips.map((c) => c.label).join(", ")}.` : "No filters yet: the busiest Solana tokens. Pick a preset or set filters, then run the screen."}
      </p>
    </div>
  );
}
