import type { Metadata } from "next";
import { Suspense } from "react";
import { SignalHistorySection, SignalHistorySkeleton } from "@/components/signals/history-sections";
import { parseFilters } from "@/lib/signals/filters";

export const metadata: Metadata = { title: "Signals" };

/**
 * Every signal from the last 14 days, newest first, grouped by day. Filters
 * (category, type, priority) live in the URL. Supabase only: no CoinGecko
 * calls per view.
 */
export default function SignalsPage({ searchParams }: PageProps<"/signals">) {
  return (
    <div className="space-y-3 sm:space-y-4">
      <Suspense fallback={<SignalHistorySkeleton />}>
        <History searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function History({ searchParams }: Pick<PageProps<"/signals">, "searchParams">) {
  return <SignalHistorySection filters={parseFilters(await searchParams)} />;
}
