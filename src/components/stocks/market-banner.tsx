import { AlertIcon } from "@/components/icons";
import { StatTile } from "@/components/ui/stat-tile";
import { formatPercent, formatUsdCompact } from "@/lib/format";
import { formatEt } from "@/lib/market-hours";
import { WIDE_GAP_PCT, type RadarData } from "@/lib/stocks/radar";
import { radarHeadline, summarizeRadar } from "@/lib/stocks/summary";

const tone = (n: number) => (n > 0 ? "text-up" : n < 0 ? "text-down" : "");

/**
 * The radar's read: market state, a rule-based headline on how Solana is
 * pricing stocks (no AI), and four tiles backing it up.
 */
export function MarketBanner({ data }: { data: RadarData }) {
  const { market } = data;
  const open = market.isOpen;
  const s = summarizeRadar(data.rows);
  const wide = s.wideAbove + s.wideBelow;

  return (
    <div className="space-y-2.25 sm:space-y-4">
      <section className="card p-3.75 sm:p-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs ${
              open ? "border-up/25 bg-up/8 text-up" : "border-border-strong text-muted"
            }`}
          >
            <span className="relative flex size-1.5">
              {open && <span className="absolute inset-0 animate-ping rounded-full bg-up/60 motion-reduce:hidden" />}
              <span className={`relative size-1.5 rounded-full ${open ? "bg-up" : "bg-subtle"}`} />
            </span>
            {open ? "US market open" : "US market closed"}
          </span>
          <span className="text-muted">
            {open
              ? `Live stock prices${market.closesAt ? ` · ${market.earlyClose ? "early close" : "closes"} ${formatEt(market.closesAt)}` : ""}`
              : `Tokens still trading · moves since ${formatEt(market.lastClose)} · opens ${formatEt(market.nextOpen)}`}
          </span>
        </div>
        <p className="mt-4 max-w-[860px] text-[17px] leading-snug tracking-tight text-foreground sm:text-[19px]">
          {radarHeadline(s, open)}
        </p>
        {data.quotesNotice && (
          <p role="status" className="mt-4 flex items-start gap-2.5 rounded-xl border border-warn/25 bg-warn/8 px-3.5 py-3 text-sm text-warn">
            <AlertIcon size={16} className="mt-0.5 shrink-0" />
            {data.quotesNotice === "unavailable"
              ? "Stock prices are unavailable right now. Token prices are still shown; moves will appear when prices return."
              : "Some stock prices are still loading. They fill in on the next refresh."}
          </p>
        )}
      </section>

      <div className="grid grid-cols-2 gap-2.25 sm:gap-4 xl:grid-cols-4">
        <StatTile
          label={open ? `Off live price ${WIDE_GAP_PCT}%+` : `Off the close ${WIDE_GAP_PCT}%+`}
          value={
            <>
              {wide}
              <span className="text-muted"> / {s.compared}</span>
            </>
          }
          sub={`${s.wideBelow} below · ${s.wideAbove} above`}
        />
        <StatTile
          label={open ? "Median premium" : "Median move"}
          value={s.medianGapPct === null ? "—" : <span className={tone(s.medianGapPct)}>{formatPercent(s.medianGapPct)}</span>}
          sub={`Across ${s.compared} tokens`}
        />
        {s.biggest ? (
          <StatTile
            label={open ? "Widest gap" : "Biggest move"}
            value={<span className={tone(s.biggest.premiumPct!)}>{formatPercent(s.biggest.premiumPct)}</span>}
            sub={`${s.biggest.ticker} · ${s.biggest.assetName} · ${s.biggest.issuer}`}
            href={`/token/${s.biggest.address}`}
          />
        ) : (
          <StatTile label={open ? "Widest gap" : "Biggest move"} value="—" sub="No stock prices yet" />
        )}
        <StatTile
          label="Volume · 24h"
          value={formatUsdCompact(s.volume24hUsd)}
          sub={s.busiest ? `Busiest: ${s.busiest.ticker} ${formatUsdCompact(s.busiest.volume24hUsd)}` : `${data.rows.length} tokens on Solana`}
          href={s.busiest ? `/token/${s.busiest.address}` : undefined}
        />
      </div>
    </div>
  );
}
