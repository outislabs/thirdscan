import type { Metadata } from "next";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { TrendingPools } from "@/components/tokens/trending-pools";
import { TrendingPoolsSkeleton } from "@/components/tokens/trending-pools-table";
import { TTL } from "@/lib/coingecko";
import { DEFAULT_NETWORK } from "@/lib/networks";

export const metadata: Metadata = { title: "Trending on Solana" };

export default function TokensPage() {
  return (
    <div className="space-y-3 sm:space-y-4">
      <AutoRefresh seconds={TTL.onchain} />
      <Suspense fallback={<TrendingPoolsSkeleton />}>
        <TrendingPools network={DEFAULT_NETWORK} />
      </Suspense>
    </div>
  );
}
