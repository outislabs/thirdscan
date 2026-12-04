import { AlertIcon } from "@/components/icons";
import { formatEt } from "@/lib/market-hours";
import type { RadarData } from "@/lib/stocks/radar";

function Tile({ label, value, tone }: { label: string; value: number; tone?: "warn" }) {
  return (
    <div className="panel min-w-0 px-4 py-3">
      <p className="truncate text-xs text-muted">{label}</p>
      <p className={`num mt-1 text-2xl font-light tracking-tight ${tone === "warn" ? "text-warn" : ""}`}>{value}</p>
    </div>
  );
}

/** Market state, what stock prices are compared against, and the radar's counts. */
export function MarketBanner({ data }: { data: RadarData }) {
  const { market } = data;
  const wide = data.rows.filter((r) => r.flag === "wide").length;
  const showMissing = data.missingQuotes > 0 && data.quotesNotice !== "unavailable";

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-3.5">
          <span
            aria-hidden
            className={`grid size-10 shrink-0 place-items-center rounded-xl ${market.isOpen ? "bg-up/12" : "bg-surface-3"}`}
          >
            <span className="relative flex size-2.5">
              {market.isOpen && <span className="absolute inset-0 animate-ping rounded-full bg-up/60 motion-reduce:hidden" />}
              <span className={`relative size-2.5 rounded-full ${market.isOpen ? "bg-up" : "bg-subtle"}`} />
            </span>
          </span>
          <div className="min-w-0">
            <p className="font-medium">
              {market.isOpen ? "US market open · live stock prices" : "US market closed. Tokens are still trading."}
            </p>
            <p className="mt-0.5 text-sm text-muted">
              {market.isOpen
                ? market.closesAt && `${market.earlyClose ? "Early close" : "Closes"} ${formatEt(market.closesAt)}`
                : `Showing moves since ${formatEt(market.lastClose)}.`}
            </p>
          </div>
        </div>
        <div className={`grid gap-3 ${showMissing ? "grid-cols-3" : "grid-cols-2"} lg:min-w-[420px]`}>
          <Tile label="Tokens" value={data.rows.length} />
          <Tile label={market.isOpen ? "Gap of 1%+" : "Moved 1%+"} value={wide} tone={wide > 0 ? "warn" : undefined} />
          {showMissing && <Tile label="No stock price" value={data.missingQuotes} />}
        </div>
      </div>
      {data.quotesNotice && (
        <p role="status" className="mt-5 flex items-start gap-2.5 rounded-xl border border-warn/25 bg-warn/8 px-3.5 py-3 text-sm text-warn">
          <AlertIcon size={16} className="mt-0.5 shrink-0" />
          {data.quotesNotice === "unavailable"
            ? "Stock prices are unavailable right now. Token prices are still shown; moves will appear when prices return."
            : "Some stock prices are still loading. They fill in on the next refresh."}
        </p>
      )}
    </section>
  );
}
