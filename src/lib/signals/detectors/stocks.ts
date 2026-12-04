import { formatPrice } from "@/lib/format";
import type { MarketStatus } from "@/lib/market-hours";
import type { RadarRow } from "@/lib/stocks/radar";
import { makeSignal, pctSigned, severityFor, tokenLink, usdShort } from "../build";
import { SIGNALS_CONFIG } from "../config";
import type { Signal } from "../types";

const weekdayEt = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "America/New_York" });

/** Short stable hash (FNV-1a, hex) so a digest's id changes only when its members do. */
function hashOf(parts: string[]): string {
  let h = 0x811c9dc5;
  for (const ch of parts.join("|")) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * Digits for a digest move: one, unless rounding would push it onto the
 * range edge (−4.96% shows as −4.96%, not −5.0% inside a "3–5%" digest).
 */
export function digestDigits(movePct: number, maxPct: number): number {
  const abs = Math.abs(movePct);
  for (const digits of [1, 2, 3]) if (Number(abs.toFixed(digits)) < maxPct) return digits;
  return 3;
}

type Moving = RadarRow & { premiumPct: number; stockPriceUsd: number };

/**
 * Tokenized stocks moving away from the stock's last close while the US
 * market is shut. Rows marked "check ratio" (likely not 1 token = 1 share)
 * and rows without a stock price are skipped.
 *
 * Moves of 5% or more get their own signal. Moves of 3-5% are common on a
 * quiet night, so they're folded into one digest per run: how many, and the
 * biggest. The digest's id covers the close and which tokens are in it, so
 * a run only adds a new digest when that set changes.
 */
export function detectOffHoursMoves(rows: RadarRow[], market: MarketStatus, now: number): Signal[] {
  if (market.isOpen) return [];
  const c = SIGNALS_CONFIG.offHoursMove;
  const closeDay = weekdayEt.format(market.lastClose);
  const moving = rows.filter(
    (r): r is Moving => r.flag !== "check_ratio" && r.premiumPct !== null && r.stockPriceUsd !== null,
  );

  const out: Signal[] = [];
  for (const r of moving) {
    const move = r.premiumPct;
    if (Math.abs(move) < c.individualMinPct) continue;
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

  const digest = moving
    .filter((r) => Math.abs(r.premiumPct) >= c.digestMinPct && Math.abs(r.premiumPct) < c.individualMinPct)
    .sort((a, b) => Math.abs(b.premiumPct) - Math.abs(a.premiumPct));
  if (digest.length > 0) {
    const top = digest[0];
    const topMove = pctSigned(top.premiumPct, digestDigits(top.premiumPct, c.individualMinPct));
    const down = digest.filter((r) => r.premiumPct < 0).length;
    const up = digest.length - down;
    const members = digest.map((r) => r.address).sort();
    out.push(
      makeSignal(
        {
          type: "off_hours_move",
          severity: "low",
          direction: null,
          subject: {
            kind: "stock",
            id: `digest:${market.lastClose}:${hashOf(members)}`,
            label: digest.length === 1 ? "1 stock token" : `${digest.length} stock tokens`,
            tokenAddress: top.address,
            imageUrl: top.imageUrl,
          },
          text: `${digest.length === 1 ? "is" : "are"} ${c.digestMinPct}–${c.individualMinPct}% away from ${closeDay}'s close`,
          detail: [
            `Biggest: ${top.symbol} ${topMove}`,
            [down && `${down} down`, up && `${up} up`].filter(Boolean).join(", "),
          ].join(" · "),
          metric: {
            label: "biggest",
            value: top.premiumPct,
            display: topMove,
            tone: top.premiumPct < 0 ? "down" : "up",
          },
          link: "/stocks",
        },
        now,
      ),
    );
  }
  return out;
}
