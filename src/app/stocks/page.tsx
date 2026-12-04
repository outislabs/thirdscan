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
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Tokenized Stocks Radar</h1>
        <p className="text-sm text-muted">
          Tokenized stocks and ETFs on {network.label} (xStocks, Ondo, Backpack, Securitize) versus the real stock
          price. Token prices from {network.label} DEXs; stock prices from Finnhub.
        </p>
      </div>
      <Suspense fallback={<RadarSkeleton />}>
        <StockRadar network={DEFAULT_NETWORK} />
      </Suspense>
    </div>
  );
}
