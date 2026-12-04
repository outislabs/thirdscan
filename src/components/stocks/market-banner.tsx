import { formatEt } from "@/lib/market-hours";
import type { RadarData } from "@/lib/stocks/radar";

const CLOSED_LABEL = {
  weekend: "closed for the weekend",
  holiday: "closed for a holiday",
  before_open: "closed (pre-market)",
  after_close: "closed (after hours)",
} as const;

/** Market state and what the stock prices are being compared against. */
export function MarketBanner({ data }: { data: RadarData }) {
  const { market } = data;
  return (
    <div className="space-y-2">
      <div
        className={`rounded-lg border p-3 text-sm sm:p-4 ${
          market.isOpen ? "border-up/30 bg-up/5" : "border-border bg-surface"
        }`}
      >
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
          <span
            aria-hidden
            className={`size-2 rounded-full ${market.isOpen ? "animate-pulse bg-up" : "bg-subtle"}`}
          />
          {market.isOpen ? (
            <>
              US market open · live stock prices
              {market.closesAt && (
                <span className="font-normal text-muted">
                  · {market.earlyClose ? "early close" : "closes"} {formatEt(market.closesAt)}
                </span>
              )}
            </>
          ) : (
            <>
              US market {market.closedReason ? CLOSED_LABEL[market.closedReason] : "closed"}
              {market.holiday && <span className="font-normal text-muted">({market.holiday})</span>}
            </>
          )}
        </p>
        {!market.isOpen && (
          <p className="mt-1 text-muted">
            Comparing against the last close, {formatEt(market.lastClose)}. Opens {formatEt(market.nextOpen)}. Tokens
            trade around the clock, so gaps while the market is shut partly reflect news since the close.
          </p>
        )}
      </div>
      {data.quotesNotice && (
        <p role="status" className="rounded-lg border border-warn/30 bg-warn/5 p-3 text-sm text-warn">
          {data.quotesNotice === "unavailable"
            ? "Stock prices are unavailable right now. Token prices are still shown; gaps will appear when prices return."
            : "Some stock prices are still loading. They fill in on the next refresh."}
        </p>
      )}
    </div>
  );
}
