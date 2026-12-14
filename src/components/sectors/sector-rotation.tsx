import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { after } from "next/server";
import { Card, Skeleton, StateCard } from "@/components/ui/card";
import { Change } from "@/components/ui/change";
import { StatTile } from "@/components/ui/stat-tile";
import { TokenAvatar } from "@/components/ui/token-avatar";
import { isRateLimitError } from "@/lib/coingecko";
import { formatUsdCompact } from "@/lib/format";
import type { NetworkId } from "@/lib/networks";
import { ensureTodaySnapshot, loadSectorHistory, utcDay, type HistoryStatus } from "@/lib/sectors/history";
import { loadSectorOverview } from "@/lib/sectors/load-sectors";
import {
  rotationSeries,
  SECTORS,
  shareChange,
  snapshotFromOverview,
  type SectorId,
  type SectorOverview,
  type SectorSnapshot,
  type SectorSummary,
} from "@/lib/sectors/sectors";
import { readSectors, sectorHeadline } from "@/lib/sectors/summary";
import { requestNow } from "@/lib/token-data";
import { RotationChart, type RotationPoint } from "./rotation-chart";

/** Shares that add up to 100 across the six sectors (missing sectors count as 0). */
function toShares(s: SectorSnapshot): Record<SectorId, number> {
  const raw = SECTORS.map(({ id }) => s.sectors[id]?.sharePct ?? 0);
  const sum = raw.reduce((a, b) => a + b, 0);
  return Object.fromEntries(SECTORS.map(({ id }, i) => [id, sum > 0 ? (raw[i] / sum) * 100 : 0])) as Record<SectorId, number>;
}

const HISTORY_NOTICE: Record<Exclude<HistoryStatus, "ok">, string> = {
  not_configured: "History storage isn't configured, so only the current day is shown.",
  missing_table: "History storage isn't set up yet (the snapshot table is missing), so only the current day is shown.",
  unavailable: "History is temporarily unavailable, so only the current day is shown.",
};

/** Server component: sector overview, rotation chart and top tokens, or an error state. */
export async function SectorRotation({ network }: { network: NetworkId }) {
  const now = await requestNow();
  let overview: SectorOverview;
  const historyPromise = loadSectorHistory(now);
  try {
    overview = await loadSectorOverview(network);
  } catch (err) {
    unstable_rethrow(err);
    const rateLimited = isRateLimitError(err);
    if (!rateLimited) console.error("[sectors]", err);
    return (
      <StateCard
        title={rateLimited ? "Rate limited by data provider" : "Couldn't load sectors"}
        message={
          rateLimited
            ? `Too many requests to CoinGecko. Retrying automatically in ~${err.retryAfter}s.`
            : "The data provider didn't respond. This page retries automatically."
        }
      />
    );
  }
  const history = await historyPromise;
  after(() => ensureTodaySnapshot(history, overview, now));

  // Past days from storage; today is always the live overview.
  const today = utcDay(now);
  const live = snapshotFromOverview(overview, now);
  const series = rotationSeries([...history.snapshots.filter((s) => s.day < today), live]);
  const points: RotationPoint[] = series.map((s) => ({
    day: s.day,
    estimated: s.estimated,
    now: s === live,
    shares: toShares(s),
  }));
  const hasEstimates = points.some((p) => p.estimated);
  // Estimates saved by the calibrated backfill carry their per-sector factor.
  const calibrated = series
    .filter((s) => s.estimated)
    .every((s) => Object.values(s.sectors).some((x) => x?.factor !== undefined));
  const firstLive = points.find((p) => !p.estimated);

  const read = readSectors(overview.sectors, (id, days) => shareChange(series, id, days));
  const since = read.window === 1 ? "since yesterday" : "over 7 days";
  const tokens = overview.sectors.reduce((n, x) => n + x.tokenCount, 0);

  return (
    <div className="space-y-5">
      <div className="space-y-2.25 sm:space-y-4">
        <section className="card p-3.75 sm:p-6">
          <p className="label-caps">Where volume is moving</p>
          <p className="mt-3 max-w-[860px] text-[17px] leading-snug tracking-tight sm:text-[19px]">{sectorHeadline(read)}</p>
          <p className="mt-3 text-xs leading-relaxed text-subtle">
            Solana DEX volume across tracked sector tokens; each token counts once, in the first sector it belongs to. Price
            changes are market-cap weighted.
          </p>
        </section>
        <div className="grid grid-cols-2 gap-2.25 sm:gap-4 xl:grid-cols-4">
          <StatTile
            label="Volume · 24h"
            value={formatUsdCompact(overview.totalVolume24hUsd)}
            sub={`${overview.sectors.length} sectors · ${tokens.toLocaleString("en-US")} tokens`}
          />
          {read.leader ? (
            <StatTile
              label="Top sector"
              value={
                <>
                  <SectorDot color={read.leader.color} />
                  {read.leader.sharePct.toFixed(1)}%
                </>
              }
              sub={`${read.leader.name} · ${formatUsdCompact(read.leader.volume24hUsd)}`}
            />
          ) : (
            <StatTile label="Top sector" value="—" sub="No volume yet" />
          )}
          {read.gainer ? (
            <StatTile
              label="Share gain"
              value={
                <>
                  <SectorDot color={read.gainer.sector.color} />
                  <span className="text-up">+{read.gainer.pts.toFixed(1)} pts</span>
                </>
              }
              sub={`${read.gainer.sector.name} · ${read.window === 1 ? "1d" : "7d"}`}
            />
          ) : (
            <StatTile label="Share gain" value="—" sub={read.window ? `None over 0.5 pts ${since}` : "Needs a day of history"} />
          )}
          {read.mover ? (
            <StatTile
              label="Price move · 24h"
              value={
                <>
                  <SectorDot color={read.mover.color} />
                  <Change value={read.mover.change24hPct} />
                </>
              }
              sub={`${read.mover.name} · market-cap weighted`}
            />
          ) : (
            <StatTile label="Price move · 24h" value="—" sub="No price changes yet" />
          )}
        </div>
      </div>

      <Card
        title="Rotation · share of volume"
        action={<span className="text-xs text-subtle tabular-nums">{points.length > 1 ? `${points.length} days` : "Today"}</span>}
      >
        <RotationChart points={points} sectors={SECTORS.map(({ id, name, color }) => ({ id, name, color }))} />
        <div className="mt-4 space-y-1 border-t border-border pt-4 text-xs leading-relaxed text-subtle">
          {history.status !== "ok" && <p role="note">{HISTORY_NOTICE[history.status]}</p>}
          {history.status === "ok" && points.length === 1 && (
            <p>History starts today: a snapshot is saved every day, so this chart fills in over time.</p>
          )}
          {hasEstimates && (
            <p>
              Estimated days are rebuilt from daily candles of each sector&apos;s top 30 tokens
              {calibrated
                ? ", then scaled per sector to match the live measure on the first live day."
                : " (main pool only), so they understate sectors with a long tail of small tokens, memes especially."}{" "}
              Live snapshots {firstLive && !firstLive.now ? `start ${firstLive.day}` : "start from today"}.
            </p>
          )}
        </div>
      </Card>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {[...overview.sectors]
          .sort((a, b) => b.volume24hUsd - a.volume24hUsd)
          .map((s) => (
            <SectorCard key={s.id} sector={s} shareDelta={shareChange(series, s.id, 7)} />
          ))}
      </div>
    </div>
  );
}

function SectorCard({ sector: s, shareDelta }: { sector: SectorSummary; shareDelta: number | null }) {
  return (
    <section className="card min-w-0 overflow-hidden" aria-labelledby={`sector-${s.id}`}>
      <header className="px-5 pt-5 pb-4">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="size-2.5 rounded-full" style={{ background: s.color, boxShadow: `0 0 0 4px ${s.color}26` }} />
          <h2 id={`sector-${s.id}`} className="text-[15px] font-medium tracking-tight">
            {s.name}
          </h2>
          <span className="ml-auto text-xs text-subtle tabular-nums">{s.tokenCount.toLocaleString("en-US")} tokens</span>
        </div>
        <div className="mt-4 flex items-baseline gap-2">
          <span className="num text-[28px] leading-none font-light tracking-tight">{s.sharePct.toFixed(1)}%</span>
          <span className="text-xs text-muted">of volume</span>
          {shareDelta !== null && (
            <span className="ml-auto text-xs text-subtle">
              <span className={`num ${shareDelta > 0 ? "text-up" : shareDelta < 0 ? "text-down" : "text-muted"}`}>
                {shareDelta > 0 ? "+" : ""}
                {shareDelta.toFixed(1)}
              </span>{" "}
              pts · 7d
            </span>
          )}
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
          <div className="h-full rounded-full" style={{ width: `${Math.min(s.sharePct, 100)}%`, background: s.color }} />
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-2 text-xs">
          <Stat label="Volume 24h">{formatUsdCompact(s.volume24hUsd)}</Stat>
          <Stat label="24h">
            <Change value={s.change24hPct} />
          </Stat>
          <Stat label="7d">
            <Change value={s.change7dPct} />
          </Stat>
        </dl>
      </header>
      {s.topTokens.length === 0 ? (
        <p className="border-t border-border px-5 py-4 text-xs text-muted">No traded tokens right now.</p>
      ) : (
        <ol className="divide-y divide-border border-t border-border">
          {s.topTokens.map((t, i) => (
            <li key={t.address}>
              <Link
                href={`/token/${t.address}`}
                className="flex items-center gap-2.5 px-5 py-2.5 text-sm transition-colors hover:bg-white/[0.03] focus-visible:bg-white/[0.04]"
              >
                <span className="num w-3 text-xs text-subtle">{i + 1}</span>
                <TokenAvatar src={t.imageUrl} symbol={t.symbol} size={26} />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{t.symbol}</span>
                  <span className="ml-1.5 text-xs text-muted">{t.name}</span>
                </span>
                <span className="num text-xs text-muted">{formatUsdCompact(t.volume24hUsd)}</span>
                <Change value={t.change24hPct} className="w-16 text-right text-xs" />
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function SectorDot({ color }: { color: string }) {
  return <span aria-hidden className="mr-2 inline-block size-2.5 rounded-full align-middle" style={{ background: color }} />;
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-subtle">{label}</dt>
      <dd className="num mt-1 truncate text-[13px]">{children}</dd>
    </div>
  );
}

export function SectorRotationSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading sectors">
      <div className="card space-y-3 p-6">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="h-5 w-full max-w-[720px]" />
      </div>
      <div className="grid grid-cols-2 gap-2.25 sm:gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card space-y-3 px-5 py-4">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-6 w-20" />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}
      </div>
      <div className="card p-6">
        <Skeleton className="h-3.5 w-48" />
        <div className="mt-6 flex gap-4">
          {SECTORS.map((s) => (
            <Skeleton key={s.id} className="h-3 w-20" />
          ))}
        </div>
        <Skeleton className="mt-5 h-[230px] w-full rounded-xl opacity-70" />
      </div>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {SECTORS.map((s) => (
          <div key={s.id} className="card space-y-3 p-3.75 sm:space-y-4 sm:p-5">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-7 w-24" />
            <Skeleton className="h-1.5 w-full" />
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex items-center gap-2.5">
                <Skeleton className="size-6 rounded-full" />
                <Skeleton className="h-3 flex-1" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
