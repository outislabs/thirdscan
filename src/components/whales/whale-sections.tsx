import Link from "next/link";
import { ArrowUpRightIcon } from "@/components/icons";
import { Skeleton, StateCard } from "@/components/ui/card";
import { StatTile } from "@/components/ui/stat-tile";
import { TokenAvatar } from "@/components/ui/token-avatar";
import { formatAge, formatUsdCompact, shortAddress } from "@/lib/format";
import { NETWORKS } from "@/lib/networks";
import { buySharePct, topWallets, type WhaleRow } from "@/lib/whales/rank";
import { loadWallet, loadWhales, WHALE_SCOPE, type LoadFailure } from "@/lib/whales/load";
import { LARGE_TRADES_DAYS } from "@/lib/whales/types";

const solana = NETWORKS.solana;
const int = new Intl.NumberFormat("en-US");

const NOT_READY: Record<LoadFailure, { title: string; message: string }> = {
  not_configured: { title: "Whale tracking isn't set up", message: "Trade storage (Supabase) isn't configured for this deployment." },
  missing_table: { title: "Whale tracking isn't set up yet", message: "The large-trades table doesn't exist yet: apply the Supabase migration." },
  unavailable: { title: "Couldn't load large trades", message: "Trade storage didn't respond. Reload the page to try again." },
};

/** The one-line scope note both pages carry: this is what Thirdscan saw, not a wallet's history. */
export function ScopeNote() {
  return (
    <p className="text-[13px] leading-relaxed text-muted">
      Large trades seen by Thirdscan: swaps of {formatUsdCompact(WHALE_SCOPE.minUsd)} or more in the {WHALE_SCOPE.pools} busiest trending Solana
      pools, checked every {WHALE_SCOPE.everyMinutes} minutes and kept {LARGE_TRADES_DAYS} days. Not a full wallet history.
    </p>
  );
}

function BuySell({ w }: { w: Pick<WhaleRow, "buyUsd" | "volumeUsd"> }) {
  const buy = buySharePct(w);
  if (buy === null) return <span className="text-subtle">—</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className="flex h-1.5 w-16 overflow-hidden rounded-full bg-down/60">
        <span className="h-full bg-up/80" style={{ width: `${buy}%` }} />
      </span>
      <span className="text-xs text-muted">
        <span className="num text-foreground">{Math.round(buy)}%</span> buy
      </span>
    </span>
  );
}

function Tokens({ w, max = 3 }: { w: WhaleRow; max?: number }) {
  const shown = w.tokens.slice(0, max);
  const more = w.tokens.length - shown.length;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span className="flex shrink-0 -space-x-1.5">
        {shown.map((t, i) => (
          <span key={(t.address ?? "") + i} className="rounded-full ring-2 ring-card-top">
            <TokenAvatar src={t.image} symbol={t.symbol ?? "?"} size={20} />
          </span>
        ))}
      </span>
      <span className="truncate text-xs text-muted">
        {shown.map((t) => t.symbol ?? "?").join(", ")}
        {more > 0 && ` +${more}`}
      </span>
    </span>
  );
}

/** /whales: top wallets by large-trade volume in the last 24 hours. */
export async function WhalesSection() {
  const r = await loadWhales();
  if (!r.ok) return <StateCard title={NOT_READY[r.reason].title} message={NOT_READY[r.reason].message} />;
  const { rows, trades, volumeUsd, wallets } = r.data;

  return (
    <>
      <div className="grid grid-cols-3 gap-2.25 sm:gap-4">
        <StatTile label="Large trades · 24h" value={int.format(trades)} sub={`${formatUsdCompact(WHALE_SCOPE.minUsd)}+ each`} />
        <StatTile label="Volume · 24h" value={formatUsdCompact(volumeUsd)} sub="Across those trades" />
        <StatTile label="Wallets · 24h" value={int.format(wallets)} sub="With at least one" />
      </div>

      <section aria-labelledby="whales-title" className="card overflow-hidden">
        <header className="space-y-1.5 px-3.75 pt-3.75 pb-3 sm:px-6 sm:pt-5 sm:pb-4">
          <h2 id="whales-title" className="text-[15px] font-medium tracking-tight">
            Top wallets by large-trade volume
          </h2>
          <ScopeNote />
        </header>
        {rows.length === 0 ? (
          <p role="status" className="border-t border-border px-6 py-14 text-center text-sm text-muted">
            No large trades in the last 24 hours yet. They&apos;re collected every {WHALE_SCOPE.everyMinutes} minutes.
          </p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-y border-border text-left text-[11px] text-subtle">
                    <th className="w-10 py-2.5 pl-6 font-normal">#</th>
                    <th className="px-3 py-2.5 font-normal">Wallet</th>
                    <th className="px-3 py-2.5 text-right font-normal">Trades</th>
                    <th className="px-3 py-2.5 text-right font-normal">Volume</th>
                    <th className="px-3 py-2.5 font-normal">Buy / sell</th>
                    <th className="px-3 py-2.5 font-normal">Tokens</th>
                    <th className="py-2.5 pr-6 pl-3 text-right font-normal">Last</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((w, i) => (
                    <tr key={w.wallet} className="relative transition-colors hover:bg-row-hover">
                      <td className="num py-3 pl-6 text-xs text-subtle">{i + 1}</td>
                      <td className="px-3 py-3">
                        <Link href={`/wallet/${w.wallet}`} className="num font-medium after:absolute after:inset-0" title={w.wallet}>
                          {shortAddress(w.wallet, 4)}
                        </Link>
                      </td>
                      <td className="num px-3 py-3 text-right">{w.trades}</td>
                      <td className="num px-3 py-3 text-right">{formatUsdCompact(w.volumeUsd)}</td>
                      <td className="px-3 py-3">
                        <BuySell w={w} />
                      </td>
                      <td className="max-w-[260px] px-3 py-3">
                        <Tokens w={w} />
                      </td>
                      <td className="num py-3 pr-6 pl-3 text-right text-xs text-subtle">{formatAge(w.lastAt, r.now)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-border border-t border-border md:hidden">
              {rows.map((w, i) => (
                <li key={w.wallet}>
                  <Link href={`/wallet/${w.wallet}`} className="flex items-center gap-3 px-3.75 py-3 transition-colors hover:bg-row-hover">
                    <span className="num w-5 shrink-0 text-[11px] text-subtle">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="num block text-[15px] font-medium">{shortAddress(w.wallet, 4)}</span>
                      <span className="mt-1 block">
                        <Tokens w={w} max={2} />
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="num block text-[15px]">{formatUsdCompact(w.volumeUsd)}</span>
                      <span className="block text-xs text-muted">
                        <span className="tabular-nums">{w.trades}</span> {w.trades === 1 ? "trade" : "trades"} ·{" "}
                        <span className="num text-foreground">{Math.round(buySharePct(w) ?? 0)}%</span> buy
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}

/** /wallet/[address]: every large trade Thirdscan has kept for the wallet. */
export async function WalletSection({ address }: { address: string }) {
  const r = await loadWallet(address);
  if (!r.ok) return <StateCard title={NOT_READY[r.reason].title} message={NOT_READY[r.reason].message} />;
  const trades = r.data;
  const sum = topWallets(trades, 1)[0];

  return (
    <>
      <section className="card space-y-3 p-3.75 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <code className="num min-w-0 text-[15px] break-all text-foreground sm:text-[17px]">{address}</code>
          <a
            href={solana.explorerAccountUrl(address)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs text-muted hover:border-border-strong hover:text-foreground"
          >
            Solscan <ArrowUpRightIcon size={12} />
          </a>
        </div>
        <ScopeNote />
      </section>

      {sum && (
        <div className="grid grid-cols-2 gap-2.25 sm:grid-cols-4 sm:gap-4">
          <StatTile label="Large trades" value={int.format(sum.trades)} sub={`Last ${LARGE_TRADES_DAYS} days`} />
          <StatTile label="Volume" value={formatUsdCompact(sum.volumeUsd)} sub="Across those trades" />
          <StatTile label="Bought" value={formatUsdCompact(sum.buyUsd)} sub={<BuySell w={sum} />} />
          <StatTile label="Tokens" value={int.format(sum.tokens.length)} sub={sum.tokens.slice(0, 3).map((t) => t.symbol ?? "?").join(", ")} />
        </div>
      )}

      <section aria-labelledby="wallet-trades-title" className="card overflow-hidden">
        <header className="px-3.75 pt-3.75 pb-3 sm:px-6 sm:pt-5 sm:pb-4">
          <h2 id="wallet-trades-title" className="text-[15px] font-medium tracking-tight">
            Large trades
          </h2>
        </header>
        {trades.length === 0 ? (
          <p role="status" className="border-t border-border px-6 py-14 text-center text-sm text-muted">
            Thirdscan hasn&apos;t seen a large trade from this wallet in the last {LARGE_TRADES_DAYS} days.
          </p>
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {trades.map((t) => (
              <li
                key={t.txHash}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-3.75 py-3 sm:grid-cols-[52px_minmax(0,1fr)_120px_110px_28px] sm:px-6"
              >
                <span className={`inline-flex h-6 w-12 items-center justify-center rounded-md text-xs font-medium ${t.kind === "buy" ? "bg-up/12 text-up" : "bg-down/12 text-down"}`}>
                  {t.kind === "buy" ? "Buy" : "Sell"}
                </span>
                <span className="flex min-w-0 items-center gap-2.5">
                  <TokenAvatar src={t.tokenImage} symbol={t.tokenSymbol ?? "?"} size={24} />
                  <span className="min-w-0">
                    {t.tokenAddress ? (
                      <Link href={`/token/${t.tokenAddress}`} className="block truncate font-medium hover:underline hover:underline-offset-2">
                        {t.tokenSymbol ?? shortAddress(t.tokenAddress, 4)}
                      </Link>
                    ) : (
                      <span className="block truncate font-medium">{t.tokenSymbol ?? "Unknown"}</span>
                    )}
                    <span className="block truncate text-xs text-muted">{t.dex ?? "DEX"}</span>
                  </span>
                </span>
                <span className="num text-right text-[15px]">{formatUsdCompact(t.volumeUsd)}</span>
                <time dateTime={t.tradedAt} className="num col-start-3 text-right text-xs text-subtle sm:col-start-auto">
                  {formatAge(t.tradedAt, r.now)} ago
                </time>
                <a
                  href={`https://solscan.io/tx/${t.txHash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Transaction on Solscan"
                  className="hidden justify-self-end text-subtle hover:text-foreground sm:block"
                >
                  <ArrowUpRightIcon size={14} />
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export function WhalesSkeleton() {
  return (
    <>
      <div className="grid grid-cols-3 gap-2.25 sm:gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card space-y-3 px-4 py-4">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-16" />
          </div>
        ))}
      </div>
      <div className="card space-y-4 p-6" aria-busy="true" aria-label="Loading large trades">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-6 w-full" />
        ))}
      </div>
    </>
  );
}
