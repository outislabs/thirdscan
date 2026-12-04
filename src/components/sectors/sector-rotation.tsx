import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { after } from "next/server";
import { Card } from "@/components/ui/card";
import { Change } from "@/components/ui/change";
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
      <div role="alert" className="rounded-lg border border-border bg-surface p-6 text-sm">
        <p className="font-medium">{rateLimited ? "Rate limited by data provider" : "Couldn't load sectors"}</p>
        <p className="mt-1 text-muted">
          {rateLimited
            ? `Too many requests to CoinGecko. Retrying automatically in ~${err.retryAfter}s.`
            : "The data provider didn't respond. This page retries automatically."}
        </p>
      </div>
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

  return (
    <div className="space-y-4">
      <Card
        title="Rotation: share of volume"
        action={<span className="text-xs text-muted">{points.length > 1 ? `${points.length} days` : "Today"}</span>}
      >
        <RotationChart points={points} sectors={SECTORS.map(({ id, name, color }) => ({ id, name, color }))} />
        <div className="mt-3 space-y-1 text-xs text-muted">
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

      <p className="text-xs text-muted">
        {formatUsdCompact(overview.totalVolume24hUsd)} DEX volume in the last 24h across tracked sector tokens.
        Changes are market-cap weighted; share Δ is vs 7 days ago.
      </p>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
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
    <section className="min-w-0 rounded-lg border border-border bg-surface" aria-labelledby={`sector-${s.id}`}>
      <header className="border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <span aria-hidden className="size-2.5 rounded-sm" style={{ background: s.color }} />
          <h2 id={`sector-${s.id}`} className="text-sm font-medium">
            {s.name}
          </h2>
          <span className="ml-auto text-xs text-muted">{s.tokenCount.toLocaleString("en-US")} tokens</span>
        </div>
        <dl className="mt-3 grid grid-cols-4 gap-2 text-xs">
          <Stat label="Volume 24h">{formatUsdCompact(s.volume24hUsd)}</Stat>
          <Stat label="Share">
            {s.sharePct.toFixed(1)}%
            {shareDelta !== null && (
              <span className={`ml-1 ${shareDelta > 0 ? "text-up" : shareDelta < 0 ? "text-down" : "text-muted"}`}>
                {shareDelta > 0 ? "+" : ""}
                {shareDelta.toFixed(1)}pp
              </span>
            )}
          </Stat>
          <Stat label="24h">
            <Change value={s.change24hPct} />
          </Stat>
          <Stat label="7d">
            <Change value={s.change7dPct} />
          </Stat>
        </dl>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <div className="h-full rounded-full" style={{ width: `${Math.min(s.sharePct, 100)}%`, background: s.color }} />
        </div>
      </header>
      {s.topTokens.length === 0 ? (
        <p className="px-4 py-3 text-xs text-muted">No traded tokens right now.</p>
      ) : (
        <ol className="divide-y divide-border">
          {s.topTokens.map((t, i) => (
            <li key={t.address}>
              <Link
                href={`/token/${t.address}`}
                className="flex items-center gap-2 px-4 py-2 text-sm hover:bg-surface-2 focus-visible:bg-surface-2"
              >
                <span className="w-3 text-xs text-subtle tabular-nums">{i + 1}</span>
                <TokenAvatar src={t.imageUrl} symbol={t.symbol} size={20} />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{t.symbol}</span>
                  <span className="ml-1.5 text-xs text-muted">{t.name}</span>
                </span>
                <span className="text-xs tabular-nums text-muted">{formatUsdCompact(t.volume24hUsd)}</span>
                <Change value={t.change24hPct} className="w-16 text-right text-xs tabular-nums" />
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted">{label}</dt>
      <dd className="mt-0.5 truncate font-medium tabular-nums">{children}</dd>
    </div>
  );
}

export function SectorRotationSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading sectors">
      <div className="h-[340px] animate-pulse rounded-lg border border-border bg-surface" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {SECTORS.map((s) => (
          <div key={s.id} className="h-[300px] animate-pulse rounded-lg border border-border bg-surface" />
        ))}
      </div>
    </div>
  );
}
