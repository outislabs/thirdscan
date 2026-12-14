import { unstable_rethrow } from "next/navigation";
import { Card, SectionError } from "@/components/ui/card";
import { getPoolTrades, type TradeRow } from "@/lib/coingecko";
import { describeError } from "@/lib/describe-error";
import { formatUsdCompact, shortAddress } from "@/lib/format";
import { NETWORKS, type NetworkId } from "@/lib/networks";
import { loadTokenPools, pickMainPool } from "@/lib/token-data";
import { largeTradeMinUsd, tradingActivity, type SideActivity } from "@/lib/token-report";

const int = new Intl.NumberFormat("en-US");
const LARGE_TRADES_SHOWN = 8;

function PressureRow({ label, a }: { label: string; a: SideActivity | null }) {
  if (!a) {
    return (
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className="mt-1 text-xs text-muted">No trade data.</p>
      </div>
    );
  }
  const trades = a.buys + a.sells;
  const share = a.buyerSharePct;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium">{label}</p>
        {a.strong && (
          <span className={`rounded-md px-1.5 py-0.5 text-[11px] ${a.strong === "buy" ? "bg-up/12 text-up" : "bg-down/12 text-down"}`}>
            Strong {a.strong} pressure
          </span>
        )}
      </div>
      {share === null ? (
        <p className="mt-2 text-xs text-muted">Too few trades to read ({int.format(trades)}).</p>
      ) : (
        <>
          <div className="mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${Math.round(share)}% of wallets bought`}>
            <div className="bg-up/80" style={{ width: `${share}%` }} />
            <div className="flex-1 bg-down/70" />
          </div>
          <div className="mt-2 flex justify-between text-xs text-muted">
            <span>
              <span className="num text-up">{Math.round(share)}%</span> bought
            </span>
            <span>
              <span className="num text-down">{Math.round(100 - share)}%</span> sold
            </span>
          </div>
        </>
      )}
      <p className="mt-1.5 text-[11px] text-subtle tabular-nums">
        {int.format(a.buyers)} buyers · {int.format(a.sellers)} sellers · {int.format(a.buys)} buys · {int.format(a.sells)} sells
      </p>
    </div>
  );
}

function ago(ms: number, now: number): string {
  const min = Math.max(1, Math.floor((now - ms) / 60_000));
  return min < 60 ? `${min}m ago` : `${Math.floor(min / 60)}h ago`;
}

/**
 * Who's trading: buy and sell pressure across the token's pools (unique
 * wallets, 1h and 24h), and the biggest trades in its main pool today.
 */
export async function TokenTrading({ network, address, now }: { network: NetworkId; address: string; now: number }) {
  let pools;
  try {
    pools = await loadTokenPools(network, address);
  } catch (err) {
    unstable_rethrow(err);
    return (
      <Card title="Buy and sell pressure">
        <SectionError {...describeError(err, "Trading data")} />
      </Card>
    );
  }
  const activity = tradingActivity(pools, address);
  const main = pickMainPool(pools, address);
  // Trades say "buy" from the pool's base token's side, so only read them when that's this token.
  const tradePool = main?.baseToken?.address === address ? main : null;
  const minUsd = largeTradeMinUsd(tradePool?.liquidityUsd ?? null);

  let trades: TradeRow[] | null = null;
  let tradesError: unknown = null;
  if (tradePool) {
    try {
      trades = (await getPoolTrades(network, tradePool.address, minUsd))
        .sort((a, b) => b.volumeUsd - a.volumeUsd)
        .slice(0, LARGE_TRADES_SHOWN);
    } catch (err) {
      unstable_rethrow(err);
      tradesError = err;
    }
  }
  const net = NETWORKS[network];

  return (
    <section className="card grid overflow-hidden md:grid-cols-2">
      <div className="space-y-6 p-3.75 sm:p-6">
        <header>
          <h3 className="text-[15px] font-medium tracking-tight">Buy and sell pressure</h3>
          <p className="mt-1 text-xs text-muted">
            Share of unique wallets on each side, across {activity.pools} pool{activity.pools === 1 ? "" : "s"}. 70% or more on one side is strong.
          </p>
        </header>
        <PressureRow label="Last hour" a={activity.h1} />
        <PressureRow label="Last 24 hours" a={activity.h24} />
      </div>
      <div className="border-t border-border p-3.75 sm:p-6 md:border-t-0 md:border-l">
        <header>
          <h3 className="text-[15px] font-medium tracking-tight">Large trades · 24h</h3>
          <p className="mt-1 text-xs text-muted">
            {tradePool ? `${formatUsdCompact(minUsd)} or more on ${tradePool.name}${tradePool.dex ? ` (${tradePool.dex.name})` : ""}, biggest first.` : "Shown for the main pool."}
          </p>
        </header>
        {!tradePool ? (
          <p className="mt-4 text-sm text-muted">No pool where this token is the base token, so trades can&apos;t be read as buys or sells.</p>
        ) : tradesError ? (
          <div className="mt-4">
            <SectionError {...describeError(tradesError, "Trades")} />
          </div>
        ) : trades && trades.length > 0 ? (
          <ul className="mt-3 divide-y divide-border">
            {trades.map((t) => (
              <li key={t.txHash} className="flex items-center gap-3 py-2.5 text-sm">
                <span className={`w-11 shrink-0 rounded-md py-0.5 text-center text-[11px] ${t.kind === "buy" ? "bg-up/12 text-up" : "bg-down/12 text-down"}`}>
                  {t.kind === "buy" ? "Buy" : "Sell"}
                </span>
                <span className="num w-20 shrink-0 font-medium">{formatUsdCompact(t.volumeUsd)}</span>
                <a
                  href={net.explorerAccountUrl(t.wallet)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={t.wallet}
                  className="num min-w-0 truncate text-xs text-muted hover:text-foreground"
                >
                  {shortAddress(t.wallet, 4)}
                </a>
                <span className="num ml-auto shrink-0 text-xs text-subtle">{ago(t.timestamp, now)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-muted">No trades of {formatUsdCompact(minUsd)} or more in the last 24 hours.</p>
        )}
      </div>
    </section>
  );
}

export function TokenTradingSkeleton() {
  return (
    <section className="card grid md:grid-cols-2" aria-busy="true" aria-label="Loading trading activity">
      {[0, 1].map((i) => (
        <div key={i} className="space-y-4 p-6">
          <div className="skeleton h-4 w-40" />
          <div className="skeleton h-3 w-4/5" />
          <div className="skeleton h-2 w-full rounded-full" />
          <div className="skeleton h-2 w-full rounded-full" />
        </div>
      ))}
    </section>
  );
}
