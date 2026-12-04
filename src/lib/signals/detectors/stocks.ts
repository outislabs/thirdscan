import { formatPrice } from "@/lib/format";
import type { MarketStatus } from "@/lib/market-hours";
import type { RadarRow } from "@/lib/stocks/radar";
import { makeSignal, pctSigned, severityFor, tokenLink, usdShort } from "../build";
import { SIGNALS_CONFIG } from "../config";
import type { Signal } from "../types";

const weekdayEt = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "America/New_York" });

/**
 * Tokenized stocks moving away from the stock's last close while the US
 * market is shut. Rows marked "check ratio" (likely not 1 token = 1 share)
 * and rows without a stock price are skipped.
 */
export function detectOffHoursMoves(rows: RadarRow[], market: MarketStatus, now: number): Signal[] {
  if (market.isOpen) return [];
  const c = SIGNALS_CONFIG.offHoursMove;
  const closeDay = weekdayEt.format(market.lastClose);
  const out: Signal[] = [];
  for (const r of rows) {
    if (r.flag === "check_ratio" || r.premiumPct === null || r.stockPriceUsd === null) continue;
    const move = r.premiumPct;
    const severity = severityFor(Math.abs(move), c.severity);
    if (!severity) continue;
    const down = move < 0;
    out.push(
      makeSignal(
        {
          type: "off_hours_move",
          severity,
          direction: down ? "down" : "up",
          subject: {
            kind: "stock",
            // One story per token, per close, per direction.
            id: `${r.address}:${market.lastClose}:${down ? "down" : "up"}`,
            label: r.symbol,
            tokenAddress: r.address,
            imageUrl: r.imageUrl,
          },
          text: `trading ${Math.abs(move).toFixed(1)}% ${down ? "below" : "above"} ${closeDay}'s close`,
          detail: [
            r.issuer,
            `${r.ticker} closed at ${formatPrice(r.stockPriceUsd)}`,
            ...(r.liquidityUsd !== null ? [`${usdShort(r.liquidityUsd)} liquidity`] : []),
          ].join(" · "),
          metric: { label: "vs close", value: move, display: pctSigned(move), tone: down ? "down" : "up" },
          link: tokenLink(r.address),
        },
        now,
      ),
    );
  }
  return out;
}
