import Link from "next/link";
import type { PoolRow } from "@/lib/coingecko";
import { formatPercent, formatUsdCompact } from "@/lib/format";

function hoursSince(iso: string | null, now: number): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? (now - t) / 3_600_000 : null;
}

function ageLabel(h: number): string {
  return h < 48 ? `${Math.max(1, Math.round(h))}h` : `${Math.round(h / 24)}d`;
}

function Tile({ label, value, sub, href }: { label: string; value: React.ReactNode; sub: React.ReactNode; href?: string }) {
  const body = (
    <>
      <p className="label-caps truncate">{label}</p>
      <p className="num mt-2 truncate text-[22px] leading-none font-medium tracking-tight sm:text-[24px]">{value}</p>
      <p className="mt-2 truncate text-xs text-muted">{sub}</p>
    </>
  );
  return href ? (
    <Link href={href} className="card min-w-0 px-4 py-4 transition-colors hover:border-border-strong sm:px-5">
      {body}
    </Link>
  ) : (
    <div className="card min-w-0 px-4 py-4 sm:px-5">{body}</div>
  );
}

/**
 * What the trending list says, from the same 20 pools (no extra calls):
 * how many are up, combined volume, the biggest mover and the newest pool.
 */
export function TrendingSummary({ pools, now }: { pools: PoolRow[]; now: number }) {
  const withChange = pools.filter((p) => p.priceChange.h24 !== null);
  const up = withChange.filter((p) => p.priceChange.h24! > 0).length;
  const volume = pools.reduce((sum, p) => sum + (p.volume24hUsd ?? 0), 0);
  const mover = [...withChange].sort((a, b) => Math.abs(b.priceChange.h24!) - Math.abs(a.priceChange.h24!))[0];
  const newest = pools
    .map((p) => ({ p, h: hoursSince(p.createdAt, now) }))
    .filter((x): x is { p: PoolRow; h: number } => x.h !== null)
    .sort((a, b) => a.h - b.h)[0];
  const sym = (p: PoolRow) => p.baseToken?.symbol ?? p.name;
  const href = (p: PoolRow) => (p.baseToken?.address ? `/token/${p.baseToken.address}` : undefined);
  const mood = withChange.length === 0 ? "No 24h changes yet" : up * 2 > withChange.length ? "More up than down" : up * 2 < withChange.length ? "More down than up" : "Evenly split";

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <Tile
        label="Up in 24h"
        value={
          <>
            {up}
            <span className="text-muted"> / {withChange.length}</span>
          </>
        }
        sub={mood}
      />
      <Tile label="Volume · 24h" value={formatUsdCompact(volume)} sub={`Top ${pools.length} pools combined`} />
      {mover ? (
        <Tile
          label="Biggest 24h move"
          value={<span className={mover.priceChange.h24! >= 0 ? "text-up" : "text-down"}>{formatPercent(mover.priceChange.h24)}</span>}
          sub={`${sym(mover)} · ${formatUsdCompact(mover.liquidityUsd)} liquidity`}
          href={href(mover)}
        />
      ) : (
        <Tile label="Biggest 24h move" value="—" sub="No 24h changes yet" />
      )}
      {newest ? (
        <Tile label="Newest pool" value={ageLabel(newest.h)} sub={`${sym(newest.p)} · ${formatUsdCompact(newest.p.liquidityUsd)} liquidity`} href={href(newest.p)} />
      ) : (
        <Tile label="Newest pool" value="—" sub="No pool ages available" />
      )}
    </div>
  );
}
