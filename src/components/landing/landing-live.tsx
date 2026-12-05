import Link from "next/link";
import { connection } from "next/server";
import { TokenAvatar } from "@/components/ui/token-avatar";
import { Change } from "@/components/ui/change";
import { formatUsdCompact } from "@/lib/format";
import { getLandingDemo, loadLandingStats } from "@/lib/landing";
import { filterChips } from "@/lib/query/chips";
import type { ResultRow } from "@/lib/query/types";
import { THRESHOLDS } from "@/lib/safety";
import { SECTORS } from "@/lib/sectors/sectors";

function SafetyBadge({ score }: { score: number | null }) {
  if (score === null) return <span className="num w-9 text-center text-xs text-subtle">–</span>;
  const tone = score >= THRESHOLDS.ratingLower ? "text-up" : score >= THRESHOLDS.ratingCaution ? "text-warn" : "text-down";
  return (
    <span aria-label={`Safety score ${score}`} className={`num grid h-6 w-9 place-items-center rounded-md border border-border bg-surface-2 text-xs ${tone}`}>
      {score}
    </span>
  );
}

function DemoRow({ row }: { row: ResultRow }) {
  const sector = row.sector ? SECTORS.find((s) => s.id === row.sector)?.name : null;
  return (
    <li>
      <Link
        href={`/token/${row.address}`}
        className="flex items-center gap-3 px-3 py-3 transition-colors hover:bg-row-hover sm:gap-4 sm:px-4 sm:py-3.5"
      >
        <TokenAvatar src={row.imageUrl} symbol={row.symbol} size={32} eager />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium sm:text-base">{row.name}</span>
          <span className="block truncate text-[13px] text-muted">
            {[sector, row.symbol].filter(Boolean).join(" · ")}
          </span>
        </span>
        <Change value={row.change?.pct ?? null} className="w-[68px] text-right text-[13px]" />
        <span className="num hidden w-[72px] text-right text-[13px] text-muted sm:block">{formatUsdCompact(row.liquidityUsd)}</span>
        <SafetyBadge score={row.safety?.score ?? null} />
      </Link>
    </li>
  );
}

/** The live demo: a real question's filters and its top results, straight from the query engine. */
export async function LandingDemo() {
  await connection();
  const demo = await getLandingDemo();
  if (!demo) {
    return (
      <div className="rounded-[16px] border border-border bg-background px-4 py-10 text-center text-sm text-muted">
        Live results are unavailable right now. <Link href="/pulse" className="text-accent hover:underline">Open Pulse</Link> to see what&apos;s moving.
      </div>
    );
  }
  const window = demo.rows.find((r) => r.change)?.change?.window ?? "24h";
  return (
    <>
      <div className="ring-sol flex items-center gap-3 rounded-[14px] px-4 py-3.5">
        <SparkIcon />
        <p className="min-w-0 flex-1 text-[14px] text-foreground sm:text-[15px]">{demo.question}</p>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 px-1">
        <span className="mr-1 text-xs text-subtle">Understood as</span>
        {filterChips(demo.filters).map((c) => (
          <span key={c.field} className="num rounded-md border border-border bg-surface-2 px-2 py-1 text-[11px] text-muted">
            {c.label}
          </span>
        ))}
      </div>
      <div className="mt-3 overflow-hidden rounded-[16px] border border-border bg-background">
        <div className="flex items-center gap-3 border-b border-border px-3 py-2 text-[11px] text-subtle sm:gap-4 sm:px-4">
          <span className="flex-1">Top {demo.rows.length} results</span>
          <span className="w-[68px] text-right">{window} change</span>
          <span className="hidden w-[72px] text-right sm:block">Liquidity</span>
          <span className="w-9 text-center">Safety</span>
        </div>
        <ul className="divide-y divide-border">
          {demo.rows.map((r) => (
            <DemoRow key={r.address} row={r} />
          ))}
        </ul>
      </div>
    </>
  );
}

export function LandingDemoSkeleton() {
  return (
    <div aria-hidden>
      <div className="skeleton h-[52px] rounded-[14px]" />
      <div className="mt-3 flex gap-1.5">
        {[96, 120, 110, 80].map((w) => (
          <div key={w} className="skeleton h-6" style={{ width: w }} />
        ))}
      </div>
      <div className="mt-3 space-y-px overflow-hidden rounded-[16px] border border-border">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3.5">
            <div className="skeleton size-8 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <div className="skeleton h-4 w-28" />
              <div className="skeleton h-3 w-20" />
            </div>
            <div className="skeleton h-4 w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="px-5 py-5 sm:px-6 sm:py-6">
      <p className="num text-[26px] leading-none text-foreground sm:text-[30px]">{value}</p>
      <p className="mt-2.5 text-[13px] text-muted">{label}</p>
    </div>
  );
}

/** Real counts only: a number that didn't load in time is left out, never guessed. */
export async function LandingStats() {
  await connection();
  const s = await loadLandingStats();
  const stats = [
    s.tokensTracked !== null && { value: s.tokensTracked.toLocaleString("en-US"), label: "Solana tokens tracked across sectors" },
    s.stocksMapped !== null && { value: s.stocksMapped.toLocaleString("en-US"), label: "Tokenized stocks and ETFs mapped" },
    { value: String(s.sectors), label: "Sectors with daily rotation" },
    { value: `${s.refreshSeconds}s`, label: "Market data refresh" },
  ].filter((x): x is { value: string; label: string } => Boolean(x));
  return (
    <div className={`grid grid-cols-2 divide-border overflow-hidden rounded-[16px] border border-border bg-background lg:divide-x ${stats.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"} [&>*]:border-border max-lg:[&>*:nth-child(odd)]:border-r max-lg:[&>*:nth-child(-n+2)]:border-b`}>
      {stats.map((x) => (
        <Stat key={x.label} {...x} />
      ))}
    </div>
  );
}

export function LandingStatsSkeleton() {
  return (
    <div aria-hidden className="grid grid-cols-2 overflow-hidden rounded-[16px] border border-border bg-background lg:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="space-y-3 px-6 py-6">
          <div className="skeleton h-7 w-20" />
          <div className="skeleton h-3 w-32" />
        </div>
      ))}
    </div>
  );
}

export function SparkIcon({ className = "text-accent" }: { className?: string }) {
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" className={`shrink-0 ${className}`}>
      <path d="M12 2.5c.4 4.8 2.7 7.1 7.5 7.5-4.8.4-7.1 2.7-7.5 7.5-.4-4.8-2.7-7.1-7.5-7.5 4.8-.4 7.1-2.7 7.5-7.5Z" fill="currentColor" />
    </svg>
  );
}
