"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { SignalRow } from "@/components/signals/signal-row";
import { useWatchlist } from "@/components/watchlist/watchlist-context";
import { formatAge } from "@/lib/format";
import { compactFeed, FEED_FETCH } from "@/lib/signals/feed";
import type { Signal, SignalCategory } from "@/lib/signals/types";

const FILTERS: { id: "all" | Exclude<SignalCategory, "market"> | "mine"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "tokens", label: "Tokens" },
  { id: "stocks", label: "Stocks" },
  { id: "risk", label: "Risk" },
  // Signed-in users' watchlist tokens, from /api/me/signals.
  { id: "mine", label: "Watchlist" },
];
type FilterId = (typeof FILTERS)[number]["id"];

const POLL_MS = 30_000;
/** The watchlist feed counts against the per-user request limit: poll it half as often. */
const MINE_POLL_MS = 60_000;

const isFilter = (v: string | null): v is FilterId => FILTERS.some((f) => f.id === v);

/**
 * Live signal feed, compacted to 8 rows (`compactFeed`: small new pools
 * folded per hour, only the newest off-hours digest). Starts from the server-rendered newest signals, then polls
 * /api/signals every 30s while the tab is visible (that request also nudges
 * detection if the cron job is late). New rows fade in. The filter is kept in
 * the URL (?feed=risk) so it can be linked. If storage is slow, the server
 * sends its last good copy and the header says how old it is.
 */
export function LiveSignals({ initial, now: serverNow, staleSince: initialStale = null }: { initial: Signal[]; now: number; staleSince?: number | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const urlFilter = params.get("feed");
  const filter: FilterId = isFilter(urlFilter) ? urlFilter : "all";

  const [byFilter, setByFilter] = useState<Partial<Record<FilterId, Signal[]>>>({ all: initial });
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [now, setNow] = useState(serverNow);
  const [staleSince, setStaleSince] = useState<number | null>(initialStale);
  const known = useRef(new Set(initial.map((s) => s.key)));
  const { status: auth, userId, authFetch, login } = useAuth();
  const { version } = useWatchlist();
  const signedIn = auth === "signed-in";

  const load = useCallback(async (f: FilterId, signal?: AbortSignal) => {
    if (f === "mine" && !signedIn) return;
    setStatus((s) => (s === "error" ? s : "loading"));
    try {
      const res =
        f === "mine"
          ? await authFetch(`/api/me/signals?limit=${FEED_FETCH}`, { signal })
          : await fetch(`/api/signals?category=${f}&limit=${FEED_FETCH}`, { signal, cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { signals: Signal[]; stale: string | null };
      setStaleSince(body.stale ? Date.parse(body.stale) : null);
      const added = body.signals.filter((s) => !known.current.has(s.key)).map((s) => s.key);
      body.signals.forEach((s) => known.current.add(s.key));
      setFresh(new Set(added));
      setByFilter((m) => ({ ...m, [f]: body.signals }));
      setNow(Date.now());
      setStatus("idle");
    } catch (err) {
      if (signal?.aborted) return;
      console.warn("[signals] refresh failed", err);
      setStatus("error");
    }
    // authFetch follows the session; who is signed in is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, userId]);

  // Fetch on every filter change except the first render of "all" (the
  // server already rendered it), then poll while the tab is visible.
  const first = useRef(true);
  const reloadKey = filter === "mine" ? version : 0;
  useEffect(() => {
    const ctrl = new AbortController();
    if (!(first.current && filter === "all")) load(filter, ctrl.signal);
    first.current = false;
    const tick = () => document.visibilityState === "visible" && load(filter, ctrl.signal);
    const id = setInterval(tick, filter === "mine" ? MINE_POLL_MS : POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      ctrl.abort();
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
    // A star added or removed elsewhere reloads the watchlist feed.
  }, [filter, load, reloadKey]);

  function choose(f: FilterId) {
    const next = new URLSearchParams(params.toString());
    if (f === "all") next.delete("feed");
    else next.set("feed", f);
    const qs = next.toString();
    router.replace(qs ? `/pulse?${qs}#signals` : "/pulse#signals", { scroll: false });
  }

  const raw = byFilter[filter];
  const list = raw && compactFeed(raw);

  return (
    <section id="signals" aria-labelledby="signals-title" className="card scroll-mt-24 overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-3 px-3.75 pt-3.75 pb-3 sm:px-6 sm:pt-5 sm:pb-4">
        <div className="flex items-center gap-3">
          <h2 id="signals-title" className="text-[15px] font-medium tracking-tight">
            Live signals
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted" title="Refreshes every 30 seconds">
            <span
              aria-hidden
              className={`size-1.5 rounded-full ${status === "error" || staleSince !== null ? "bg-warn" : "bg-up shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-up)_18%,transparent)]"}`}
            />
            {status === "error" ? "Reconnecting" : staleSince !== null ? `Delayed · as of ${formatAge(new Date(staleSince).toISOString(), now)} ago` : "Live"}
          </span>
        </div>
        <div className="seg" role="group" aria-label="Filter signals">
          {FILTERS.filter((f) => f.id !== "mine" || auth !== "disabled").map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => choose(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      </header>

      {filter === "mine" && !signedIn ? (
        auth === "signed-out" ? (
          <div role="status" className="border-t border-border px-6 py-12 text-center text-sm text-muted">
            <p>Sign in to see live signals for the tokens on your watchlist.</p>
            <button type="button" onClick={login} className="btn-primary mt-4">
              Sign in
            </button>
          </div>
        ) : (
          <FeedRowsSkeleton />
        )
      ) : !list ? (
        <FeedRowsSkeleton />
      ) : list.length === 0 ? (
        <p role="status" className="border-t border-border px-6 py-12 text-center text-sm text-muted">
          {filter === "all"
            ? "No signals yet. Detection runs every 10 minutes; new events show up here as they're found."
            : filter === "mine"
              ? "No signals for your watchlist tokens in the last 14 days. Star more tokens to widen it."
            : `No ${FILTERS.find((f) => f.id === filter)!.label.toLowerCase()} signals in the last 14 days.`}
        </p>
      ) : (
        <ul className="divide-y divide-border border-t border-border" aria-live="polite" aria-busy={status === "loading"}>
          {list.map((s) => (
            <SignalRow key={s.key} signal={s} now={now} fresh={fresh.has(s.key)} />
          ))}
        </ul>
      )}
      <Link
        href={filter === "all" ? "/signals" : filter === "mine" ? "/signals?mine=1" : `/signals?category=${filter}`}
        className="block border-t border-border px-3.75 py-2.25 text-center sm:py-3 text-[13px] text-muted transition-colors hover:bg-surface-2/60 hover:text-foreground sm:px-6"
      >
        See all signals from the last 14 days
      </Link>
    </section>
  );
}

export function FeedRowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <ul aria-busy="true" aria-label="Loading signals" className="divide-y divide-border border-t border-border">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-4 sm:grid-cols-[150px_minmax(0,1fr)_auto] sm:px-6">
          <div className="skeleton col-span-2 h-6 w-28 sm:col-span-1" />
          <div className="space-y-2">
            <div className={`skeleton h-4 ${i % 2 ? "w-3/4" : "w-2/3"}`} />
            <div className="skeleton h-3 w-1/2" />
          </div>
          <div className="skeleton h-4 w-12" />
        </li>
      ))}
    </ul>
  );
}
