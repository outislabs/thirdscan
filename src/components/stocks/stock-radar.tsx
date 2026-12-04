import { unstable_rethrow } from "next/navigation";
import { isRateLimitError } from "@/lib/coingecko";
import type { NetworkId } from "@/lib/networks";
import { loadStockRadar } from "@/lib/stocks/load-radar";
import { requestNow } from "@/lib/token-data";
import type { RadarData } from "@/lib/stocks/radar";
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
      <div role="alert" className="rounded-lg border border-border bg-surface p-6 text-sm">
        <p className="font-medium">{rateLimited ? "Rate limited by data provider" : "Couldn't load tokenized stocks"}</p>
        <p className="mt-1 text-muted">
          {rateLimited
            ? `Too many requests to CoinGecko. Retrying automatically in ~${err.retryAfter}s.`
            : "The data provider didn't respond. This page retries automatically."}
        </p>
      </div>
    );
  }

  const wide = data.rows.filter((r) => r.flag === "wide").length;
  return (
    <div className="space-y-3">
      <MarketBanner data={data} />
      <p className="text-xs text-muted">
        {data.rows.length} tokens · {wide} {data.market.isOpen ? "with a gap" : "moved"} of 1% or more
        {data.missingQuotes > 0 && data.quotesNotice !== "unavailable" && ` · ${data.missingQuotes} without a stock price`}
      </p>
      <RadarTable rows={data.rows} marketOpen={data.market.isOpen} />
    </div>
  );
}
