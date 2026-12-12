"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { StarIcon } from "@/components/icons";
import { Card, StateCard } from "@/components/ui/card";
import { Change } from "@/components/ui/change";
import { SafetyBadge } from "@/components/ui/safety-badge";
import { TokenAvatar } from "@/components/ui/token-avatar";
import { formatPrice, formatUsdCompact, shortAddress } from "@/lib/format";
import type { WatchlistRow } from "@/lib/watchlist/rows";
import { WATCHLIST_MAX } from "@/lib/user-data/validate";
import { StarButton } from "./star-button";
import { useWatchlist } from "./watchlist-context";

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; rows: WatchlistRow[] };

/**
 * The signed-in user's watchlist with live price, 24h change, liquidity and
 * safety. Signed out, it explains what signing in adds (never a wall: the
 * rest of the app stays open).
 */
export function WatchlistView() {
  const { status: auth, userId, login, authFetch } = useAuth();
  const list = useWatchlist();
  const [load, setLoad] = useState<Load>({ state: "loading" });

  useEffect(() => {
    if (auth !== "signed-in") return;
    let live = true;
    authFetch("/api/me/watchlist?with=market")
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const { items } = (await res.json()) as { items: WatchlistRow[] };
        if (live) setLoad({ state: "ready", rows: items });
      })
      .catch(() => live && setLoad((prev) => (prev.state === "ready" ? prev : { state: "error" })));
    return () => {
      live = false;
    };
    // Refetch when the user or the list changes; authFetch follows the session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth, userId, list.version]);

  if (auth === "disabled") {
    return <StateCard tone="empty" title="Sign-in isn't set up here" message="The watchlist needs sign-in, which isn't configured on this deployment. Everything else works without an account." />;
  }
  if (auth === "loading") return <WatchlistSkeleton />;
  if (auth === "signed-out") {
    return (
      <div className="card grid place-items-center px-6 py-14 text-center">
        <span className="grid size-11 place-items-center rounded-full bg-surface-2 text-warn">
          <StarIcon size={20} filled />
        </span>
        <p className="mt-4 font-medium">Sign in to keep a watchlist</p>
        <p className="mt-1 max-w-md text-sm text-muted">
          Star tokens on any token page, the Tokens table, Ask or the Screener, and follow them here with live price, liquidity and safety. Free, with email or a Solana
          wallet. Browsing never needs it.
        </p>
        <button type="button" onClick={login} className="btn-primary mt-5">
          Sign in
        </button>
      </div>
    );
  }
  if (load.state === "loading") return <WatchlistSkeleton />;
  if (load.state === "error") {
    return <StateCard title="Couldn't load your watchlist" message="Thirdscan couldn't reach its data just now. Refresh in a moment." />;
  }

  // Unstarred rows leave right away; the refetch that follows confirms it.
  const rows = load.rows.filter((r) => list.status !== "ready" || list.has(r.address));
  if (rows.length === 0) {
    return (
      <div className="card grid place-items-center px-6 py-14 text-center">
        <span className="grid size-11 place-items-center rounded-full bg-surface-2 text-muted">
          <StarIcon size={20} />
        </span>
        <p className="mt-4 font-medium">No tokens yet</p>
        <p className="mt-1 max-w-md text-sm text-muted">Tap the star next to a token to add it here.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Link href="/tokens" className="btn-secondary">
            Trending tokens
          </Link>
          <Link href="/screener" className="btn-secondary">
            Screener
          </Link>
        </div>
      </div>
    );
  }

  return (
    <Card
      className="!px-0 !pb-1"
      title={<span className="px-3.75 sm:px-6">Tokens</span>}
      action={
        <span className="num px-3.75 text-xs text-muted sm:px-6">
          {rows.length} of {WATCHLIST_MAX}
        </span>
      }
    >
      <WatchlistTable rows={rows} />
    </Card>
  );
}

const label = (r: WatchlistRow) => r.symbol ?? shortAddress(r.address, 4);

function WatchlistTable({ rows }: { rows: WatchlistRow[] }) {
  const th = "px-3 py-2.5 text-right font-normal";
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[680px] text-sm">
          <thead>
            <tr className="border-y border-border text-[11px] text-subtle">
              <th className="py-2.5 pl-6 text-left font-normal">Token</th>
              <th className={th}>Price</th>
              <th className={th}>24h change</th>
              <th className={th}>Liquidity</th>
              <th className={th}>Volume 24h</th>
              <th className="px-3 py-2.5 text-center font-normal">Safety</th>
              <th className="w-12 py-2.5 pr-4" aria-label="Watchlist" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.address} className="relative transition-colors hover:bg-row-hover">
                <td className="max-w-[280px] py-3 pr-3 pl-6">
                  <Link href={`/token/${r.address}`} className="flex min-w-0 items-center gap-3 after:absolute after:inset-0">
                    <TokenAvatar src={r.imageUrl} symbol={label(r)} size={28} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{r.name ?? label(r)}</span>
                      <span className="block truncate text-xs text-muted">{label(r)}</span>
                    </span>
                  </Link>
                </td>
                <td className="num px-3 py-3 text-right">{formatPrice(r.priceUsd)}</td>
                <td className="px-3 py-3 text-right">
                  <Change value={r.change24hPct} />
                </td>
                <td className="num px-3 py-3 text-right">{formatUsdCompact(r.liquidityUsd)}</td>
                <td className="num px-3 py-3 text-right">{formatUsdCompact(r.volume24hUsd)}</td>
                <td className="px-3 py-3 text-center">
                  <SafetyBadge score={r.safety?.score ?? null} />
                </td>
                <td className="py-3 pr-4 text-right">
                  <StarButton token={r} size={15} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-border border-t border-border md:hidden">
        {rows.map((r) => (
          <li key={r.address} className="flex items-center transition-colors hover:bg-row-hover">
            <Link href={`/token/${r.address}`} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4">
              <TokenAvatar src={r.imageUrl} symbol={label(r)} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{r.name ?? label(r)}</span>
                <span className="num block truncate text-xs text-muted">
                  {label(r)} · {formatUsdCompact(r.liquidityUsd)} liq
                </span>
              </span>
              <span className="shrink-0 text-right text-[13px]">
                <span className="num block">{formatPrice(r.priceUsd)}</span>
                <Change value={r.change24hPct} className="block text-xs" />
              </span>
              <SafetyBadge score={r.safety?.score ?? null} />
            </Link>
            <StarButton token={r} size={15} className="mr-2" />
          </li>
        ))}
      </ul>
    </>
  );
}

function WatchlistSkeleton() {
  return (
    <div aria-hidden className="card divide-y divide-border">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3.5 md:px-6">
          <div className="skeleton size-8 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <div className="skeleton h-4 w-32" />
            <div className="skeleton h-3 w-20" />
          </div>
          <div className="skeleton h-4 w-16" />
          <div className="skeleton hidden h-4 w-16 md:block" />
          <div className="skeleton h-6 w-9" />
        </div>
      ))}
    </div>
  );
}
