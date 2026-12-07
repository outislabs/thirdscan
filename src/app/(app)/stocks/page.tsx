import type { Metadata } from "next";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { RadarSkeleton } from "@/components/stocks/radar-table";
import { StockRadar } from "@/components/stocks/stock-radar";
import { DEFAULT_NETWORK } from "@/lib/networks";

export const metadata: Metadata = { title: "Tokenized Stocks Radar" };

export default function StocksPage() {
  return (
    <div className="space-y-3 sm:space-y-4">
      <AutoRefresh seconds={180} />
      <Suspense fallback={<RadarSkeleton />}>
        <StockRadar network={DEFAULT_NETWORK} />
      </Suspense>
    </div>
  );
}
