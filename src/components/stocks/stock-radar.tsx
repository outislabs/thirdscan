import { unstable_rethrow } from "next/navigation";
import { isRateLimitError } from "@/lib/coingecko";
import type { NetworkId } from "@/lib/networks";
import { loadStockRadar } from "@/lib/stocks/load-radar";
import { requestNow } from "@/lib/token-data";
import type { RadarData } from "@/lib/stocks/radar";
import { StateCard } from "@/components/ui/card";
import { loadSparklines, SPARKLINE_TTL } from "@/lib/sparklines";
import { MarketBanner } from "./market-banner";
import { RadarTable } from "./radar-table";

/** Server component: loads the radar and renders the banner and table, or an error state. */
export async function StockRadar({ network }: { network: NetworkId }) {
  const now = await requestNow();
  let data: RadarData;
  try {
    data = await loadStockRadar(network, now);
  } catch (err) {
    unstable_rethrow(err);
    const rateLimited = isRateLimitError(err);
    if (!rateLimited) console.error("[stock-radar]", err);
    return (
      <StateCard
        title={rateLimited ? "Rate limited by data provider" : "Couldn't load tokenized stocks"}
        message={
          rateLimited
            ? `Too many requests to CoinGecko. Retrying automatically in ~${err.retryAfter}s.`
            : "The data provider didn't respond. This page retries automatically."
        }
      />
    );
  }

  // Not awaited: the table renders now and each sparkline streams in.
  const sparklines = loadSparklines(
    network,
    data.rows.map((r) => ({ key: r.address, token: r.address })),
    SPARKLINE_TTL.stocks,
  );
  return (
    <div className="space-y-5">
      <MarketBanner data={data} />
      <RadarTable rows={data.rows} marketOpen={data.market.isOpen} sparklines={sparklines} />
    </div>
  );
}
