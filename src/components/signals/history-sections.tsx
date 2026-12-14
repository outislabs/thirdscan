import Link from "next/link";
import { ArrowRightIcon, CloseIcon, StarIcon } from "@/components/icons";
import { Skeleton, StateCard } from "@/components/ui/card";
import { SIGNALS_CONFIG } from "@/lib/signals/config";
import {
  CATEGORY_FILTERS,
  describeFilters,
  filtersHref,
  filtersKey,
  PRIORITY_FILTERS,
  TYPE_FILTERS,
  type SignalFilters,
} from "@/lib/signals/filters";
import { loadSignalHistory } from "@/lib/signals/history";
import type { SignalCounts } from "@/lib/signals/store";
import { CATEGORY_BY_TYPE } from "@/lib/signals/types";
import { FeedRowsSkeleton } from "@/components/pulse/live-signals";
import { signalsHeadline } from "@/lib/signals/headline";
import { badgeFor, SignalRow } from "./signal-row";
import { SignalHistory } from "./signal-history";

const NOT_READY = {
  not_configured: { title: "Signals aren't set up", message: "Signal storage (Supabase) isn't configured for this deployment." },
  missing_table: { title: "Signals aren't set up", message: "The signals tables don't exist yet: apply the Supabase migration." },
  unavailable: { title: "Couldn't load signals", message: "Signal storage didn't respond. Reload the page to try again." },
};

const int = new Intl.NumberFormat("en-US");
const RETENTION_DAYS = SIGNALS_CONFIG.retention.signalsDays;
/** The watchlist filter needs sign-in, which needs a Privy app ID. */
const SIGN_IN_ENABLED = Boolean(process.env.NEXT_PUBLIC_PRIVY_APP_ID);

const DOT: Record<ReturnType<typeof badgeFor>["tone"], string> = {
  accent: "bg-accent",
  up: "bg-up",
  down: "bg-down",
  warn: "bg-warn",
  neutral: "bg-muted",
};

/** The whole page below the title: summary, filters and history for the URL's filters. */
export async function SignalHistorySection({ filters }: { filters: SignalFilters }) {
  const r = await loadSignalHistory(filters);
  if (!r.ok) return <StateCard title={NOT_READY[r.reason].title} message={NOT_READY[r.reason].message} />;
  const { signals, nextCursor, counts24h, highlights, now, staleSince } = r.data;
  const filtered = Boolean(filters.category || filters.type || filters.priority || filters.mine);

  return (
    <>
      <Summary counts={counts24h} filters={filters} />
      {!filtered && highlights.length > 0 && (
        <section aria-labelledby="highlights-title" className="card overflow-hidden">
          <header className="flex items-baseline justify-between gap-3 px-3.75 pt-3.75 pb-2.25 sm:px-6 sm:pt-5 sm:pb-3">
            <h2 id="highlights-title" className="text-[15px] font-medium tracking-tight">
              High priority · last 24h
            </h2>
            <Link href={filtersHref({ ...filters, priority: "high" })} scroll={false} className="inline-flex items-center gap-1 text-xs text-muted hover:text-foreground">
              All <span className="tabular-nums">{int.format(counts24h.high)}</span> <ArrowRightIcon size={12} />
            </Link>
          </header>
          <ul className="divide-y divide-border border-t border-border">
            {highlights.map((s) => (
              <SignalRow key={s.key} signal={s} now={now} />
            ))}
          </ul>
        </section>
      )}
      <FilterBar filters={filters} />
      <SignalHistory
        key={filtersKey(filters)}
        filters={filters}
        initial={signals}
        nextCursor={nextCursor}
        now={now}
        staleSince={staleSince}
        retentionDays={RETENTION_DAYS}
        mine={filters.mine}
        emptyText={
          filtered
            ? `No ${describeFilters(filters)} in the last ${RETENTION_DAYS} days.`
            : "No signals yet. Detection runs every 10 minutes; new events show up here as they're found."
        }
      />
    </>
  );
}

/** 24h totals: severity split, then a tile per type that also filters the list. */
function Summary({ counts, filters }: { counts: SignalCounts; filters: SignalFilters }) {
  const split = [
    { id: "high", label: "high", n: counts.high, bar: "bg-accent" },
    { id: "medium", label: "medium", n: counts.medium, bar: "bg-accent/45" },
    { id: "low", label: "low", n: counts.low, bar: "bg-border-strong" },
  ];
  return (
    <section aria-labelledby="summary-title" className="card px-3.75 py-3.75 sm:px-6 sm:py-6">
      <h2 id="summary-title" className="label-caps">
        Last 24 hours
      </h2>
      <p className="mt-3 max-w-[860px] text-[17px] leading-snug tracking-tight sm:text-[19px]">{signalsHeadline(counts)}</p>
      <div className="mt-5 grid gap-5 border-t border-border pt-5 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8">
      <div>
        {/* The headline already gives the total on phones. */}
        <p className="num hidden text-[30px] leading-none font-medium tracking-tight lg:block">{int.format(counts.total)}</p>
        <p className="mt-1.5 hidden text-[13px] text-muted lg:block">{counts.total === 1 ? "signal" : "signals"} detected</p>
        {counts.total > 0 && (
          <>
            <div className="flex h-1.5 overflow-hidden rounded-full bg-surface-3 lg:mt-4" aria-hidden>
              {split.map((s) => (
                <span key={s.id} className={s.bar} style={{ width: `${(s.n / counts.total) * 100}%` }} />
              ))}
            </div>
            <p className="num mt-2 flex flex-wrap gap-x-3 text-[11px] text-muted">
              {split.map((s) => (
                <span key={s.id} className="inline-flex items-center gap-1.5">
                  <span aria-hidden className={`size-1.5 rounded-full ${s.bar}`} />
                  {int.format(s.n)} {s.label}
                </span>
              ))}
            </p>
          </>
        )}
      </div>

      <nav
        aria-label="Filter by type"
        className="-mx-5 overflow-x-auto px-5 [mask-image:linear-gradient(to_right,#000_85%,transparent)] sm:mx-0 sm:px-0 sm:[mask-image:none]"
      >
        <ul className="grid w-max grid-flow-col grid-rows-2 gap-2 sm:w-auto sm:grid-flow-row sm:grid-cols-3 sm:grid-rows-none">
          {TYPE_FILTERS.map((t) => {
            const n = counts.byType[t.id] ?? 0;
            const selected = filters.type === t.id;
            const outside = filters.category !== null && CATEGORY_BY_TYPE[t.id] !== filters.category;
            const href = filtersHref(
              selected ? { ...filters, type: null } : { ...filters, type: t.id, category: CATEGORY_BY_TYPE[t.id] },
            );
            return (
              <li key={t.id}>
                <Link
                  href={href}
                  scroll={false}
                  title={t.hint}
                  aria-current={selected ? "true" : undefined}
                  className={`flex w-44 items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition-colors sm:w-auto ${
                    selected
                      ? "border-white/25 bg-surface-3"
                      : "border-border bg-surface-2/50 hover:border-border-strong hover:bg-surface-2"
                  } ${outside ? "opacity-45" : ""}`}
                >
                  <span className="flex min-w-0 items-center gap-2 text-[13px]">
                    <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${DOT[badgeFor({ type: t.id, direction: null }).tone]}`} />
                    <span className="truncate">{t.label}</span>
                  </span>
                  <span className={`num text-sm ${n === 0 ? "text-subtle" : ""}`}>{int.format(n)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      </div>
    </section>
  );
}

function FilterBar({ filters }: { filters: SignalFilters }) {
  return (
    <div className="-mx-3 flex items-center gap-2 overflow-x-auto px-3 [mask-image:linear-gradient(to_right,#000_88%,transparent)] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:[mask-image:none]">
      <nav className="seg shrink-0" aria-label="Category">
        {CATEGORY_FILTERS.map((c) => (
          <Link
            key={c.label}
            href={filtersHref({ ...filters, category: c.id, type: null })}
            scroll={false}
            aria-current={filters.category === c.id && !filters.type ? "page" : undefined}
          >
            {c.label}
          </Link>
        ))}
      </nav>
      <nav className="seg shrink-0" aria-label="Priority">
        {PRIORITY_FILTERS.map((p) => (
          <Link key={p.label} href={filtersHref({ ...filters, priority: p.id })} scroll={false} aria-current={filters.priority === p.id ? "page" : undefined}>
            {p.label}
          </Link>
        ))}
      </nav>
      {SIGN_IN_ENABLED && (
        <Link
          href={filtersHref({ ...filters, mine: !filters.mine })}
          scroll={false}
          aria-pressed={filters.mine}
          className={`inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border px-3 text-xs transition-colors ${
            filters.mine ? "border-white/20 bg-surface-3 text-foreground" : "border-border bg-surface-2/50 text-muted hover:border-border-strong hover:text-foreground"
          }`}
        >
          <StarIcon size={13} filled={filters.mine} className={filters.mine ? "text-warn" : undefined} />
          My watchlist
        </Link>
      )}
      {filters.type && (
        <Link
          href={filtersHref({ ...filters, type: null })}
          scroll={false}
          className="inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border border-white/20 bg-surface-2 px-3 text-xs text-foreground hover:bg-surface-3"
        >
          {TYPE_FILTERS.find((t) => t.id === filters.type)!.label}
          <CloseIcon size={12} />
          <span className="sr-only">(remove filter)</span>
        </Link>
      )}
    </div>
  );
}

export function SignalHistorySkeleton() {
  return (
    <>
      <div className="card grid gap-3.75 px-3.75 py-3.75 sm:gap-5 sm:px-6 sm:py-5 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8" aria-busy="true" aria-label="Loading summary">
        <div className="space-y-3">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-1.5 w-full" />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Array.from({ length: 9 }, (_, i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      </div>
      <Skeleton className="h-[34px] w-80" />
      <section className="card overflow-hidden" aria-label="History">
        <header className="px-3.75 pt-3.75 pb-3 sm:px-6 sm:pt-5 sm:pb-4">
          <h2 className="text-[15px] font-medium tracking-tight">History</h2>
        </header>
        <FeedRowsSkeleton rows={8} />
      </section>
    </>
  );
}
