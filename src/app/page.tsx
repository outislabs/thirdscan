import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { TrendingPools } from "@/components/tokens/trending-pools";
import { TrendingPoolsSkeleton } from "@/components/tokens/trending-pools-table";
import { TTL } from "@/lib/coingecko";
import { DEFAULT_NETWORK, NETWORKS } from "@/lib/networks";

export default function Home() {
  const network = NETWORKS[DEFAULT_NETWORK];

  return (
    <div className="space-y-4">
      <AutoRefresh seconds={TTL.onchain} />
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Trending on {network.label}</h1>
          <p className="text-sm text-muted">Top trending DEX pools in the last 24h. Updates every {TTL.onchain}s.</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs text-muted">
          <span className="size-1.5 animate-pulse rounded-full bg-up" aria-hidden />
          Live
        </span>
      </div>
      <Suspense fallback={<TrendingPoolsSkeleton />}>
        <TrendingPools network={DEFAULT_NETWORK} />
      </Suspense>
    </div>
  );
}
