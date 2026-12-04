import type { Metadata } from "next";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { RadarSkeleton } from "@/components/stocks/radar-table";
import { StockRadar } from "@/components/stocks/stock-radar";
import { DEFAULT_NETWORK, NETWORKS } from "@/lib/networks";

export const metadata: Metadata = { title: "Tokenized Stocks Radar" };

export default function StocksPage() {
  const network = NETWORKS[DEFAULT_NETWORK];
  return (
    <div className="space-y-4">
      <AutoRefresh seconds={60} />
      <p className="max-w-3xl text-sm text-muted">
        xStocks, Ondo, Backpack and Securitize tokens on {network.label}. Token prices come from {network.label} DEXs,
        stock prices from Finnhub.
      </p>
      <Suspense fallback={<RadarSkeleton />}>
        <StockRadar network={DEFAULT_NETWORK} />
      </Suspense>
    </div>
  );
}
