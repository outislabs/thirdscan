import type { Metadata } from "next";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { AskBar } from "@/components/pulse/ask-bar";
import { MarketBriefCard, MarketBriefSkeleton } from "@/components/pulse/market-brief";
import {
  KpiTiles,
  KpiTilesSkeleton,
  SafetyWatch,
  SectorHeatmap,
  SideCardSkeleton,
  SignalsFeed,
  SignalsFeedSkeleton,
  StocksOffHours,
} from "@/components/pulse/pulse-sections";

export const metadata: Metadata = { title: "Pulse" };

/**
 * Pulse: what's moving on Solana and why. Everything on this page comes from
 * the signal runs stored in Supabase (no CoinGecko calls per view), plus a
 * Claude-written market brief cached for 30 minutes. The feed polls on its
 * own; the rest refreshes every minute.
 */
export default function PulsePage() {
  return (
    <div className="space-y-3 sm:space-y-4">
      <AutoRefresh seconds={60} />
      <AskBar />
      <Suspense fallback={<KpiTilesSkeleton />}>
        <KpiTiles />
      </Suspense>
      <div className="grid gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-3 sm:space-y-4">
          <Suspense fallback={<MarketBriefSkeleton />}>
            <MarketBriefCard />
          </Suspense>
          <Suspense fallback={<SignalsFeedSkeleton />}>
            <SignalsFeed />
          </Suspense>
        </div>
        <div className="min-w-0 space-y-3 sm:space-y-4">
          <Suspense fallback={<SideCardSkeleton title="Sector heatmap" rows={3} />}>
            <SectorHeatmap />
          </Suspense>
          <Suspense fallback={<SideCardSkeleton title="Stocks off-hours" />}>
            <StocksOffHours />
          </Suspense>
          <Suspense fallback={<SideCardSkeleton title="Safety watch" rows={3} />}>
            <SafetyWatch />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
