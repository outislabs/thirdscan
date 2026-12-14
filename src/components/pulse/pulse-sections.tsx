import Link from "next/link";
import { ArrowRightIcon } from "@/components/icons";
import type { ReactNode } from "react";
import { Card, SectionError, Skeleton, StateCard } from "@/components/ui/card";
import { formatAge } from "@/lib/format";
import { ratingForScore, type Rating } from "@/lib/safety";
import { SIGNALS_CONFIG } from "@/lib/signals/config";
import { loadPulse, type PulseData } from "@/lib/signals/pulse";
import type { SafetyWatchItem, SectorShareStat } from "@/lib/signals/stats";
import { LiveSignals, FeedRowsSkeleton } from "./live-signals";

/**
 * Pulse page sections. Each is its own server component inside a Suspense
 * boundary; all share one Supabase load per request (loadPulse).
 */

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumSignificantDigits: 3 });
const int = new Intl.NumberFormat("en-US");
const weekdayShort = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "America/New_York" });

function signed(n: number, digits = 1, unit = "%") {
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}${unit}`;
}
const toneOf = (n: number | null) => (n === null || n === 0 ? "text-muted" : n > 0 ? "text-up" : "text-down");

const NOT_READY: Record<"not_configured" | "missing_table" | "unavailable", { title: string; message: string }> = {
  not_configured: { title: "Signals aren't set up", message: "Signal storage (Supabase) isn't configured for this deployment." },
  missing_table: { title: "Signals aren't set up", message: "The signals tables don't exist yet: apply the Supabase migration." },
  unavailable: { title: "Couldn't load signals", message: "Signal storage didn't respond. This page retries automatically." },
};

/** Runs `render` with the Pulse data, or shows why it isn't available. */
async function withPulse(render: (d: PulseData) => ReactNode, fallback: (title: string, message: string) => ReactNode) {
  const r = await loadPulse();
  if (!r.ok) return fallback(NOT_READY[r.reason].title, NOT_READY[r.reason].message);
  return render(r.data);
}

function Updated({ at, now, prefix = "Updated" }: { at: string | null; now: number; prefix?: string }) {
  if (!at) return null;
  return (
    <p className="mt-4 text-[11px] text-subtle">
      {prefix} <time dateTime={at}>{formatAge(at, now)} ago</time>
    </p>
  );
}

// ---------- KPI tiles ----------

/** A KPI: quiet label, the figure in neutral mono, a note in sans where only a change is coloured. */
function Tile({ label, value, sub }: { label: string; value: ReactNode; sub: ReactNode }) {
  return (
    <div className="card min-w-0 px-3 py-3 sm:px-5 sm:py-5">
      <p className="label-caps sm:truncate">{label}</p>
      <p className="num mt-2 text-[24px] leading-none font-medium tracking-tight sm:mt-3 sm:text-[30px]">{value}</p>
      <p className="mt-2 text-xs text-muted tabular-nums sm:mt-3 sm:truncate">{sub}</p>
    </div>
  );
}

const BAND: Record<Rating, { label: string; dot: string }> = {
  lower: { label: "Lower-risk band", dot: "bg-up" },
  caution: { label: "Caution band", dot: "bg-warn" },
  high: { label: "High-risk band", dot: "bg-down" },
  unknown: { label: "Not enough data", dot: "bg-muted" },
};

export async function KpiTiles() {
  return withPulse(
    ({ runs, counts24h }) => {
      const sectors = runs.sectors.stats;
      const fast = runs.fast.stats;
      const slow = runs.slow.stats;
      const volChange =
        sectors?.baseline && sectors.baseline.totalVolumeUsd > 0
          ? (sectors.totalVolumeUsd / sectors.baseline.totalVolumeUsd - 1) * 100
          : null;
      const band = BAND[ratingForScore(slow?.avgSafety ?? null)];
      return (
        <div className="grid grid-cols-2 gap-2.25 sm:gap-4 xl:grid-cols-4">
          <Tile
            label="Tracked DEX volume · 24h"
            value={sectors ? usd.format(sectors.totalVolumeUsd) : "—"}
            sub={
              volChange !== null ? (
                <>
                  <span className={`num ${toneOf(volChange)}`}>{signed(volChange)}</span> vs yesterday
                </>
              ) : (
                "Six tracked sectors"
              )
            }
          />
          <Tile
            label="Signals · 24h"
            value={int.format(counts24h.total)}
            sub={`${int.format(counts24h.high)} high priority`}
          />
          <Tile
            label="New pools · 1h"
            value={fast ? `${fast.newPools1h}${fast.newPools1hCapped ? "+" : ""}` : "—"}
            sub={
              fast
                ? `≥ ${usd.format(fast.newPoolMinLiquidityUsd)} liq. · ${fast.newPools1hLarge} above ${usd.format(fast.newPoolLargeLiquidityUsd)}`
                : "Waiting for the first run"
            }
          />
          <Tile
            label="Avg safety · trending"
            value={slow?.avgSafety ?? "—"}
            sub={
              slow?.avgSafety != null ? (
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${band.dot}`} />
                  {band.label} · {slow.scoredTokens} tokens
                </span>
              ) : (
                "Waiting for the first run"
              )
            }
          />
        </div>
      );
    },
    (title, message) => <StateCard title={title} message={message} />,
  );
}

export function KpiTilesSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2.25 sm:gap-4 xl:grid-cols-4" aria-busy="true" aria-label="Loading key figures">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="card space-y-3 px-4 py-4 sm:px-5 sm:py-5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-7 w-20" />
          <Skeleton className="h-3 w-28" />
        </div>
      ))}
    </div>
  );
}

// ---------- live feed ----------

export async function SignalsFeed() {
  return withPulse(
    ({ signals, now, staleSince }) => <LiveSignals initial={signals} now={now} staleSince={staleSince} />,
    (title, message) => <StateCard title={title} message={message} />,
  );
}

export function SignalsFeedSkeleton() {
  return (
    <section className="card overflow-hidden" aria-label="Live signals">
      <header className="flex items-center justify-between px-3.75 pt-3.75 pb-3 sm:px-6 sm:pt-5 sm:pb-4">
        <h2 className="text-[15px] font-medium tracking-tight">Live signals</h2>
        <Skeleton className="h-8 w-56" />
      </header>
      <FeedRowsSkeleton />
    </section>
  );
}

// ---------- sector heatmap ----------

/**
 * Tile surface: dark, with a faint tint and a thin edge in the direction's
 * colour (stronger for bigger moves); plain without a baseline.
 */
function tileStyle(change: number | null): React.CSSProperties {
  if (change === null || Math.abs(change) < 0.05) return { background: "var(--color-surface-2)" };
  const c = `var(--color-${change > 0 ? "up" : "down"})`;
  const edge = Math.min(45 + Math.abs(change) * 10, 85);
  return {
    background: `color-mix(in srgb, ${c} ${Math.min(2 + Math.abs(change) * 0.5, 5)}%, var(--color-surface-2))`,
    boxShadow: `inset 2px 0 0 color-mix(in srgb, ${c} ${edge}%, transparent)`,
  };
}

function HeatTile({ s, tall }: { s: SectorShareStat; tall: boolean }) {
  const change = s.prevSharePct !== null ? s.sharePct - s.prevSharePct : null;
  return (
    <Link
      href="/sectors"
      aria-label={`${s.name}: ${s.sharePct.toFixed(1)}% of volume${change !== null ? `, ${signed(change, 1, " points")}` : ""}`}
      className={`flex min-w-0 flex-col justify-between gap-1 overflow-hidden rounded-xl border border-border p-2.5 transition-colors hover:border-border-strong ${tall ? "min-h-32" : "min-h-[68px]"}`}
      style={{ ...tileStyle(change), flexGrow: Math.max(s.sharePct, 4), flexBasis: 0 }}
    >
      <span className="truncate text-xs text-muted">{s.name.replace("Tokenized stocks", "Stocks")}</span>
      <span className="flex flex-wrap items-baseline justify-between gap-x-1.5">
        <span className="num text-[15px] font-medium">{s.sharePct.toFixed(1)}%</span>
        {change !== null && <span className={`num text-[11px] ${toneOf(change)}`}>{signed(change, 1, "")}</span>}
      </span>
    </Link>
  );
}

export async function SectorHeatmap() {
  return withPulse(
    ({ runs, now }) => {
      const stats = runs.sectors.stats;
      if (!stats || stats.sectors.length === 0) {
        return (
          <Card title="Sector heatmap">
            <SectionError title="No sector data yet" message="The sector check runs every 3 hours." />
          </Card>
        );
      }
      const sorted = [...stats.sectors].sort((a, b) => b.sharePct - a.sharePct);
      const rows = [sorted.slice(0, 2), sorted.slice(2, 4), sorted.slice(4, 6)].filter((r) => r.length);
      return (
        <Card title="Sector heatmap" action={<span className="text-xs text-subtle">24h · share of volume</span>}>
          <div className="space-y-1.5">
            {rows.map((row, i) => (
              <div key={i} className="flex gap-1.5">
                {row.map((s) => (
                  <HeatTile key={s.id} s={s} tall={i === 0} />
                ))}
              </div>
            ))}
          </div>
          <p className="mt-4 text-[11px] text-subtle">
            {stats.baseline
              ? `Change in share (points) vs the ${formatAge(stats.baseline.takenAt, now)}-old daily snapshot. `
              : "Share changes appear once a day-old snapshot exists. "}
            Updated {runs.sectors.finishedAt ? `${formatAge(runs.sectors.finishedAt, now)} ago` : "—"}.
          </p>
        </Card>
      );
    },
    (title, message) => (
      <Card title="Sector heatmap">
        <SectionError title={title} message={message} />
      </Card>
    ),
  );
}

// ---------- stocks off-hours ----------

export async function StocksOffHours() {
  return withPulse(
    ({ runs, now }) => {
      const stocks = runs.slow.stats?.stocks;
      if (!stocks) {
        return (
          <Card title="Stocks off-hours">
            <SectionError title="No stock data yet" message="Tokenized stock prices are checked every 30 minutes." />
          </Card>
        );
      }
      const movers = stocks.movers.slice(0, 5);
      return (
        <Card
          title={stocks.marketOpen ? "Stocks vs live price" : "Stocks off-hours"}
          action={
            <span className="text-xs text-subtle">
              {stocks.marketOpen ? "US market open" : `vs ${weekdayShort.format(stocks.lastClose)} close`}
            </span>
          }
        >
          {movers.length === 0 ? (
            <p className="text-sm text-muted">No tokenized stock is away from its reference price right now.</p>
          ) : (
            <ul className="-mx-2">
              {movers.map((m) => (
                <li key={m.address}>
                  <Link
                    href={`/token/${m.address}`}
                    className="grid grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-surface-2/60"
                  >
                    <span className="truncate font-medium">{m.symbol}</span>
                    <span className="truncate text-muted">{m.assetName}</span>
                    <span className={`num ${toneOf(m.movePct)}`}>{signed(m.movePct)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center justify-between">
            <Updated at={runs.slow.finishedAt} now={now} />
            <Link href="/stocks" className="mt-4 inline-flex items-center gap-1 text-xs text-muted hover:text-foreground">
              Full radar <ArrowRightIcon size={12} />
            </Link>
          </div>
        </Card>
      );
    },
    (title, message) => (
      <Card title="Stocks off-hours">
        <SectionError title={title} message={message} />
      </Card>
    ),
  );
}

// ---------- safety watch ----------

const RING: Record<Rating, string> = {
  high: "border-down/70 text-down",
  caution: "border-warn/70 text-warn",
  lower: "border-up/70 text-up",
  unknown: "border-border-strong text-muted",
};

function WatchRow({ t }: { t: SafetyWatchItem }) {
  const rating = t.honeypot ? "high" : t.rating;
  return (
    <li>
      <Link href={`/token/${t.address}`} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-surface-2/60">
        <span
          className={`num grid size-9 shrink-0 place-items-center rounded-full border-2 text-xs font-medium ${RING[rating]}`}
          aria-label={t.score !== null ? `Safety score ${t.score}` : "Honeypot"}
        >
          {t.score ?? "!"}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{t.symbol}</span>
          <span className="block truncate text-xs text-muted">
            {t.honeypot ? "Flagged as a possible honeypot" : t.reasons.join(" · ") || "No failing checks"}
          </span>
        </span>
      </Link>
    </li>
  );
}

export async function SafetyWatch() {
  return withPulse(
    ({ runs, now }) => {
      const slow = runs.slow.stats;
      const items = (slow?.safetyWatch ?? []).slice(0, 3);
      return (
        <Card title="Safety watch" action={<span className="text-xs text-subtle">Trending · lowest scores</span>}>
          {items.length === 0 ? (
            <p className="text-sm text-muted">
              {slow ? "No trending token had enough data to score." : "Trending tokens are scored every 30 minutes."}
            </p>
          ) : (
            <ul className="-mx-2">
              {items.map((t) => (
                <WatchRow key={t.address} t={t} />
              ))}
            </ul>
          )}
          <Updated at={runs.slow.finishedAt} now={now} prefix={`Top ${SIGNALS_CONFIG.scope.riskTokens} trending tokens, scored`} />
        </Card>
      );
    },
    (title, message) => (
      <Card title="Safety watch">
        <SectionError title={title} message={message} />
      </Card>
    ),
  );
}

export function SideCardSkeleton({ title, rows = 4 }: { title: string; rows?: number }) {
  return (
    <Card title={title}>
      <div className="space-y-3" aria-busy="true" aria-label={`Loading ${title}`}>
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className={`h-5 ${i % 2 ? "w-4/5" : "w-full"}`} />
        ))}
      </div>
    </Card>
  );
}
