import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { TrendingPools } from "@/components/tokens/trending-pools";
import { TrendingPoolsSkeleton } from "@/components/tokens/trending-pools-table";
import { TTL } from "@/lib/coingecko";
import { DEFAULT_NETWORK } from "@/lib/networks";

export default function Home() {
  return (
    <div className="space-y-4">
      <AutoRefresh seconds={TTL.onchain} />
      <Suspense fallback={<TrendingPoolsSkeleton />}>
        <TrendingPools network={DEFAULT_NETWORK} />
      </Suspense>
    </div>
  );
}
