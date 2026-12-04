import type { PoolRow, TradeRow } from "@/lib/coingecko/normalize";
import { shortAddress } from "@/lib/format";
import { makeSignal, ordinal, severityFor, tokenLink, usdShort } from "../build";
import { SIGNALS_CONFIG } from "../config";
import type { Signal } from "../types";

/**
 * Whale trades: single swaps above a USD floor that are also large for the
 * pool. `trades` is the pool's last-24h list (already filtered by the API to
 * the USD floor); only trades after `since` become signals, but the whole
 * list is used to count a wallet's earlier large trades.
 */
export function detectWhaleTrades(pool: PoolRow, trades: TradeRow[], since: number, now: number): Signal[] {
  const c = SIGNALS_CONFIG.whaleTrade;
  const liq = pool.liquidityUsd;
  if (liq === null || liq <= 0) return [];
  const large = trades.filter((t) => !t.isAnomalous && t.volumeUsd >= c.minUsd);
  const out: Signal[] = [];
  for (const t of large) {
    if (t.timestamp <= since || t.timestamp > now + 60_000) continue;
    const share = t.volumeUsd / liq;
    if (share < c.minShareOfLiquidity) continue;
    const severity = severityFor(t.volumeUsd, c.severity);
    if (!severity) continue;
    const nth = large.filter((x) => x.wallet === t.wallet && x.kind === t.kind && x.timestamp <= t.timestamp).length;
    const buy = t.kind === "buy";
    out.push(
      makeSignal(
        {
          type: "whale_trade",
          severity,
          direction: buy ? "up" : "down",
          subject: {
            kind: "pool",
            id: t.txHash,
            label: pool.baseToken?.symbol || pool.name.split(" / ")[0] || pool.name,
            tokenAddress: pool.baseToken?.address ?? null,
            imageUrl: pool.baseToken?.imageUrl ?? null,
          },
          text: `single ${t.kind} of ${usdShort(t.volumeUsd)}${pool.dex ? ` on ${pool.dex.name}` : ""}`,
          detail: [
            `Wallet ${shortAddress(t.wallet, 4)}`,
            `${(share * 100).toFixed(1)}% of pool liquidity`,
            ...(nth >= 2 ? [`${ordinal(nth)} ${t.kind} over ${usdShort(c.minUsd)} in 24h`] : []),
          ].join(" · "),
          metric: { label: t.kind, value: t.volumeUsd, display: usdShort(t.volumeUsd), tone: buy ? "up" : "down" },
          link: pool.baseToken ? tokenLink(pool.baseToken.address) : "/tokens",
        },
        // Stamp the signal with the trade's own time, not the run's.
        Math.min(t.timestamp, now),
      ),
    );
  }
  return out;
}
