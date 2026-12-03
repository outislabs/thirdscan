import Link from "next/link";
import { formatAge, formatPercent, formatPrice, formatUsdCompact } from "@/lib/format";
import type { PoolRow } from "@/lib/coingecko/normalize";

function Change({ value }: { value: number | null }) {
  const color = value === null || value === 0 ? "text-muted" : value > 0 ? "text-up" : "text-down";
  return <span className={color}>{formatPercent(value)}</span>;
}

function TokenCell({ pool }: { pool: PoolRow }) {
  const base = pool.baseToken;
  const symbol = base?.symbol || pool.name.split(" / ")[0];
  const quote = pool.quoteToken?.symbol || pool.name.split(" / ")[1];
  const img = base?.imageUrl && base.imageUrl.startsWith("http") ? base.imageUrl : null;

  return (
    <div className="flex min-w-0 items-center gap-3">
      {img ? (
        // eslint-disable-next-line @next/next/no-img-element -- arbitrary token image hosts
        <img src={img} alt="" width={24} height={24} loading="lazy" className="size-6 shrink-0 rounded-full bg-surface-2" />
      ) : (
        <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-[10px] text-muted">
          {symbol.slice(0, 2)}
        </span>
      )}
      <div className="min-w-0">
        <div className="truncate font-medium">
          {base?.address ? (
            // The ::after overlay stretches the link over the whole row.
            <Link href={`/token/${base.address}`} className="after:absolute after:inset-0 focus-visible:outline-none">
              {symbol}
            </Link>
          ) : (
            symbol
          )}
          {quote && <span className="hidden text-subtle sm:inline"> / {quote}</span>}
        </div>
        {base?.name && <div className="truncate text-xs text-muted">{base.name}</div>}
      </div>
    </div>
  );
}

const th = "px-2 py-2.5 sm:px-3 font-medium whitespace-nowrap";
const td = "px-2 py-3 sm:px-3 whitespace-nowrap tabular-nums";

export function TrendingPoolsTable({ pools, now }: { pools: PoolRow[]; /** Epoch ms used for the Age column. */ now: number }) {
  if (pools.length === 0) {
    return <p className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">No trending pools right now.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full text-sm">
        <thead className="border-b border-border text-left text-xs text-muted">
          <tr>
            <th className={`${th} w-10 text-right`}>#</th>
            <th className={th}>Token</th>
            <th className={`${th} hidden md:table-cell`}>DEX</th>
            <th className={`${th} text-right`}>Price</th>
            <th className={`${th} hidden text-right sm:table-cell`}>1h</th>
            <th className={`${th} text-right`}>24h</th>
            <th className={`${th} hidden text-right sm:table-cell`}>Volume 24h</th>
            <th className={`${th} hidden text-right md:table-cell`}>Liquidity</th>
            <th className={`${th} hidden text-right lg:table-cell`}>FDV</th>
            <th className={`${th} hidden text-right lg:table-cell`}>Age</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {pools.map((p, i) => (
            <tr key={p.id} className="relative transition-colors hover:bg-surface-2 has-[a:focus-visible]:bg-surface-2">
              <td className={`${td} text-right text-subtle`}>{i + 1}</td>
              <td className="max-w-36 px-2 py-3 sm:max-w-56 sm:px-3">
                <TokenCell pool={p} />
              </td>
              <td className={`${td} hidden text-muted md:table-cell`}>{p.dex?.name ?? "—"}</td>
              <td className={`${td} text-right font-mono`}>{formatPrice(p.priceUsd)}</td>
              <td className={`${td} hidden text-right sm:table-cell`}><Change value={p.priceChange.h1} /></td>
              <td className={`${td} text-right`}><Change value={p.priceChange.h24} /></td>
              <td className={`${td} hidden text-right sm:table-cell`}>{formatUsdCompact(p.volume24hUsd)}</td>
              <td className={`${td} hidden text-right md:table-cell`}>{formatUsdCompact(p.liquidityUsd)}</td>
              <td className={`${td} hidden text-right lg:table-cell`}>{formatUsdCompact(p.fdvUsd)}</td>
              <td className={`${td} hidden text-right text-muted lg:table-cell`}>{formatAge(p.createdAt, now)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TrendingPoolsSkeleton({ rows = 10 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface" aria-busy="true" aria-label="Loading trending pools">
      <div className="h-10 border-b border-border" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-border px-3 py-3 last:border-0">
          <div className="size-6 animate-pulse rounded-full bg-surface-2" />
          <div className="h-3 w-32 animate-pulse rounded bg-surface-2" />
          <div className="ml-auto h-3 w-48 animate-pulse rounded bg-surface-2" />
        </div>
      ))}
    </div>
  );
}
