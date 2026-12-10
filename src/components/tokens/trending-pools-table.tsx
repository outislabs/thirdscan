import Link from "next/link";
import { Skeleton } from "@/components/ui/card";
import { Change } from "@/components/ui/change";
import { StreamedSparkline } from "@/components/ui/sparkline";
import { StarButton } from "@/components/watchlist/star-button";
import type { PoolRow } from "@/lib/coingecko/normalize";
import { formatAge, formatPrice, formatUsdCompact } from "@/lib/format";

function TokenCell({ pool }: { pool: PoolRow }) {
  const base = pool.baseToken;
  const symbol = base?.symbol || pool.name.split(" / ")[0];
  const quote = pool.quoteToken?.symbol || pool.name.split(" / ")[1];
  const img = base?.imageUrl && base.imageUrl.startsWith("http") ? base.imageUrl : null;

  return (
    <div className="flex min-w-0 items-center gap-3">
      {img ? (
        // eslint-disable-next-line @next/next/no-img-element -- arbitrary token image hosts
        <img
          src={img}
          alt=""
          width={36}
          height={36}
          loading="lazy"
          className="size-8 shrink-0 rounded-full bg-surface-2 ring-1 ring-border sm:size-9"
        />
      ) : (
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-3 text-[11px] font-medium text-muted sm:size-9"
        >
          {symbol.slice(0, 2)}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">
          {base?.address ? (
            // The ::after overlay stretches the link over the whole row.
            <Link href={`/token/${base.address}`} className="after:absolute after:inset-0 focus-visible:outline-none">
              {symbol}
            </Link>
          ) : (
            symbol
          )}
          {quote && <span className="hidden text-xs font-normal text-subtle sm:inline"> / {quote}</span>}
        </div>
        {base?.name && <div className="truncate text-xs text-muted">{base.name}</div>}
      </div>
      {base?.address && (
        <StarButton
          token={{ address: base.address, symbol, name: base.name, imageUrl: img ?? undefined }}
          size={15}
          className="-ml-1.5 shrink-0"
        />
      )}
    </div>
  );
}

const th = "px-3 pb-3 pt-4 font-normal whitespace-nowrap first:pl-5 last:pr-5 xl:sticky xl:top-14 xl:z-10 xl:bg-card-top/95 xl:backdrop-blur";
const td = "px-3 py-3 whitespace-nowrap first:pl-5 last:pr-5";

export function TrendingPoolsTable({
  pools,
  now,
  sparklines,
}: {
  pools: PoolRow[];
  /** Epoch ms used for the Age column. */
  now: number;
  /** 24h hourly closes by pool id; streams in after the table. */
  sparklines: Promise<Record<string, number[]>>;
}) {
  if (pools.length === 0) {
    return (
      <div className="card px-6 py-14 text-center text-sm text-muted" role="status">
        No trending pools right now. This list refreshes automatically.
      </div>
    );
  }

  return (
    <div className="card overflow-clip">
      {/* Scrolls sideways on small screens; on xl it doesn't need to, so the header can stick to the page. */}
      <div className="relative overflow-x-auto xl:overflow-visible">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-subtle">
            <tr className="border-b border-border">
              <th className={`${th} hidden w-10 text-right sm:table-cell`}>#</th>
              <th className={`${th} pl-4 sm:pl-3`}>Token</th>
              <th className={`${th} hidden xl:table-cell`}>DEX</th>
              <th className={`${th} px-2 text-right sm:px-3`}>Price</th>
              <th className={`${th} pr-4 text-center sm:pr-3`}>
                <span className="sm:hidden">24h</span>
                <span className="hidden sm:inline">Last 24h</span>
              </th>
              <th className={`${th} hidden text-right md:table-cell`}>1h</th>
              <th className={`${th} hidden text-right sm:table-cell`}>24h</th>
              <th className={`${th} hidden text-right md:table-cell`}>Volume 24h</th>
              <th className={`${th} hidden text-right lg:table-cell`}>Liquidity</th>
              <th className={`${th} hidden text-right xl:table-cell`}>FDV</th>
              <th className={`${th} hidden text-right lg:table-cell`}>Age</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pools.map((p, i) => (
              <tr key={p.id} className="relative transition-colors hover:bg-row-hover has-[a:focus-visible]:bg-row-hover">
                <td className={`${td} num hidden text-right text-xs text-subtle sm:table-cell`}>{i + 1}</td>
                <td className="max-w-36 py-3 pr-2 pl-4 sm:max-w-60 sm:px-3">
                  <TokenCell pool={p} />
                </td>
                <td className={`${td} hidden xl:table-cell`}>
                  {p.dex?.name ? (
                    <span className="rounded-lg border border-border bg-surface-2/60 px-2 py-1 text-xs text-muted">{p.dex.name}</span>
                  ) : (
                    <span className="text-subtle">—</span>
                  )}
                </td>
                <td className="px-2 py-3 text-right whitespace-nowrap sm:px-3">
                  <div className="num">{formatPrice(p.priceUsd)}</div>
                  <Change value={p.priceChange.h24} className="text-xs sm:hidden" />
                </td>
                <td className="py-3 pr-4 pl-1 sm:px-3">
                  <div className="flex justify-center sm:hidden">
                    <StreamedSparkline data={sparklines} k={p.id} width={52} height={24} />
                  </div>
                  <div className="hidden justify-center sm:flex">
                    <StreamedSparkline data={sparklines} k={p.id} width={96} height={30} />
                  </div>
                </td>
                <td className={`${td} hidden text-right md:table-cell`}>
                  <Change value={p.priceChange.h1} />
                </td>
                <td className={`${td} hidden text-right sm:table-cell`}>
                  <Change value={p.priceChange.h24} />
                </td>
                <td className={`${td} num hidden text-right md:table-cell`}>{formatUsdCompact(p.volume24hUsd)}</td>
                <td className={`${td} num hidden text-right lg:table-cell`}>{formatUsdCompact(p.liquidityUsd)}</td>
                <td className={`${td} num hidden text-right text-muted xl:table-cell`}>{formatUsdCompact(p.fdvUsd)}</td>
                <td className={`${td} num hidden text-right text-muted lg:table-cell`}>{formatAge(p.createdAt, now)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function TrendingPoolsSkeleton({ rows = 10 }: { rows?: number }) {
  return (
    <div className="card overflow-hidden" aria-busy="true" aria-label="Loading trending pools">
      <div className="flex h-11 items-center gap-6 border-b border-border px-5">
        <Skeleton className="h-2.5 w-14" />
        <Skeleton className="ml-auto h-2.5 w-24" />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-border px-5 py-4 last:border-0">
          <Skeleton className="size-9 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-2.5 w-28" />
          </div>
          <Skeleton className="ml-auto hidden h-6 w-24 sm:block" />
          <Skeleton className="h-3 w-20 sm:ml-10" />
          <Skeleton className="hidden h-3 w-40 md:block" />
        </div>
      ))}
    </div>
  );
}
