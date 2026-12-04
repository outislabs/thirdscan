import Link from "next/link";
import { CloseIcon } from "@/components/icons";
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
import { badgeFor } from "./signal-row";
import { SignalHistory } from "./signal-history";

const NOT_READY = {
  not_configured: { title: "Signals aren't set up", message: "Signal storage (Supabase) isn't configured for this deployment." },
  missing_table: { title: "Signals aren't set up", message: "The signals tables don't exist yet: apply the Supabase migration." },
  unavailable: { title: "Couldn't load signals", message: "Signal storage didn't respond. Reload the page to try again." },
};

const int = new Intl.NumberFormat("en-US");
const RETENTION_DAYS = SIGNALS_CONFIG.retention.signalsDays;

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
  const { signals, nextCursor, counts24h, now, staleSince } = r.data;
  const filtered = Boolean(filters.category || filters.type || filters.priority);

  return (
    <>
      <Summary counts={counts24h} filters={filters} />
      <FilterBar filters={filters} />
      <SignalHistory
        key={filtersKey(filters)}
        filters={filters}
        initial={signals}
        nextCursor={nextCursor}
        now={now}
        staleSince={staleSince}
        retentionDays={RETENTION_DAYS}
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
    <section aria-labelledby="summary-title" className="card grid gap-5 px-5 py-5 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8">
      <div>
        <h2 id="summary-title" className="label-caps">
          Last 24 hours
        </h2>
        <p className="num mt-2.5 text-[30px] leading-none font-medium tracking-tight">{int.format(counts.total)}</p>
        <p className="mt-1.5 text-[13px] text-muted">{counts.total === 1 ? "signal" : "signals"} detected</p>
        {counts.total > 0 && (
          <>
            <div className="mt-4 flex h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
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

      <nav aria-label="Filter by type" className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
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
                      ? "border-accent/60 bg-accent/10"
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
    </section>
  );
}

function FilterBar({ filters }: { filters: SignalFilters }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <nav className="seg" aria-label="Category">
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
      <nav className="seg" aria-label="Priority">
        {PRIORITY_FILTERS.map((p) => (
          <Link key={p.label} href={filtersHref({ ...filters, priority: p.id })} scroll={false} aria-current={filters.priority === p.id ? "page" : undefined}>
            {p.label}
          </Link>
        ))}
      </nav>
      {filters.type && (
        <Link
          href={filtersHref({ ...filters, type: null })}
          scroll={false}
          className="inline-flex h-[34px] items-center gap-1.5 rounded-[var(--radius-control)] border border-accent/40 bg-accent/10 px-3 text-xs text-accent hover:bg-accent/15"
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
      <div className="card grid gap-5 px-5 py-5 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8" aria-busy="true" aria-label="Loading summary">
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
        <header className="px-5 pt-5 pb-4 sm:px-6">
          <h2 className="text-[15px] font-medium tracking-tight">History</h2>
        </header>
        <FeedRowsSkeleton rows={8} />
      </section>
    </>
  );
}
