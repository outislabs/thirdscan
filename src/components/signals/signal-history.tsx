"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { FeedRowsSkeleton } from "@/components/pulse/live-signals";
import { useWatchlist } from "@/components/watchlist/watchlist-context";
import { formatAge } from "@/lib/format";
import { apiQuery, type SignalFilters } from "@/lib/signals/filters";
import type { Signal } from "@/lib/signals/types";
import { SignalRow } from "./signal-row";

const PAGE = 50;
const POLL_MS = 60_000;

/**
 * The viewer's time zone. The server renders in UTC; after hydration the
 * client switches to local days and times (no hydration mismatch).
 */
const subscribeNever = () => () => {};
function useTimeZone(): string {
  return useSyncExternalStore(
    subscribeNever,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => "UTC",
  );
}

function dayLabel(iso: string, now: number, timeZone: string): { key: string; label: string } {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const key = ymd.format(Date.parse(iso));
  if (key === ymd.format(now)) return { key, label: "Today" };
  if (key === ymd.format(now - 86_400_000)) return { key, label: "Yesterday" };
  return { key, label: new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long", month: "short", day: "numeric" }).format(Date.parse(iso)) };
}

interface Body {
  signals: Signal[];
  nextCursor: string | null;
  stale: string | null;
}

/**
 * Signal history for one filter set, grouped by day, newest first. Starts
 * from the server-rendered first page; "Show older" pages back with the
 * API's cursor. Checks for newer signals every minute while visible and
 * offers them in a bar at the top instead of shifting the list.
 */
export function SignalHistory({
  filters,
  initial,
  nextCursor: initialCursor,
  now: serverNow,
  staleSince: initialStale,
  emptyText,
  retentionDays,
  mine = false,
}: {
  filters: SignalFilters;
  initial: Signal[];
  nextCursor: string | null;
  now: number;
  staleSince: number | null;
  emptyText: string;
  retentionDays: number;
  /** Only the signed-in user's watchlist tokens: every page comes from /api/me/signals with their token. */
  mine?: boolean;
}) {
  const timeZone = useTimeZone();
  const query = apiQuery(filters);
  const { status: auth, userId, authFetch, login } = useAuth();
  const { version } = useWatchlist();
  const base = mine ? "/api/me/signals" : "/api/signals";
  const get = useCallback((url: string, init?: RequestInit) => (mine ? authFetch(url, init) : fetch(url, { ...init, cache: "no-store" })), [mine, authFetch]);
  // Watchlist mode: null until the first page arrives; then how many tokens it covers.
  const [watching, setWatching] = useState<number | null>(null);
  // Watchlist mode ignores the server's (unfiltered) first page and loads its own.
  const [signals, setSignals] = useState(mine ? [] : initial);
  const [cursor, setCursor] = useState(mine ? null : initialCursor);
  const [pending, setPending] = useState<Signal[]>([]);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [older, setOlder] = useState<"idle" | "loading" | "error">("idle");
  const [now, setNow] = useState(serverNow);
  const [staleSince, setStaleSince] = useState(initialStale);
  const known = useRef(new Set(mine ? [] : initial.map((s) => s.key)));

  const loadOlder = useCallback(async () => {
    if (!cursor) return;
    setOlder("loading");
    try {
      const res = await get(`${base}?${query}${query ? "&" : ""}limit=${PAGE}&cursor=${encodeURIComponent(cursor)}`);
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as Body;
      const added = body.signals.filter((s) => !known.current.has(s.key));
      added.forEach((s) => known.current.add(s.key));
      setSignals((list) => [...list, ...added]);
      setCursor(body.nextCursor);
      setOlder("idle");
    } catch (err) {
      console.warn("[signals] loading older failed", err);
      setOlder("error");
    }
  }, [cursor, query, get, base]);

  // Watchlist mode: the first page loads here, once signed in (again when the list changes).
  useEffect(() => {
    if (!mine || auth !== "signed-in") return;
    let live = true;
    get(`${base}?${query}${query ? "&" : ""}limit=${PAGE}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as Body & { watching: number };
        if (!live) return;
        known.current = new Set(body.signals.map((s) => s.key));
        setSignals(body.signals);
        setCursor(body.nextCursor);
        setWatching(body.watching);
        setNow(Date.now());
      })
      .catch(() => live && setOlder("error"));
    return () => {
      live = false;
    };
    // get follows the session; the user and the list are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine, auth, userId, version, query, base]);

  // Look for newer signals every minute while the tab is visible.
  useEffect(() => {
    const ctrl = new AbortController();
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await get(`${base}?${query}${query ? "&" : ""}limit=${PAGE}`, { signal: ctrl.signal });
        if (!res.ok) return;
        const body = (await res.json()) as Body;
        setStaleSince(body.stale ? Date.parse(body.stale) : null);
        setNow(Date.now());
        const newer = body.signals.filter((s) => !known.current.has(s.key));
        if (newer.length > 0) setPending(newer);
      } catch {
        // Quiet: the list stays as it is and the next check tries again.
      }
    };
    const id = setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      ctrl.abort();
      clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [query, get, base]);

  function showPending() {
    pending.forEach((s) => known.current.add(s.key));
    setFresh(new Set(pending.map((s) => s.key)));
    setSignals((list) => [...pending, ...list]);
    setPending([]);
  }

  const days = useMemo(() => {
    const out: { key: string; label: string; items: Signal[] }[] = [];
    for (const s of signals) {
      const d = dayLabel(s.detectedAt, now, timeZone);
      if (out.at(-1)?.key !== d.key) out.push({ ...d, items: [] });
      out.at(-1)!.items.push(s);
    }
    return out;
  }, [signals, now, timeZone]);

  const clock = useMemo(() => new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }), [timeZone]);
  const full = useMemo(
    () => new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }),
    [timeZone],
  );

  return (
    <section aria-labelledby="history-title" className="card overflow-clip">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.75 pt-3.75 pb-3 sm:px-6 sm:pt-5 sm:pb-4">
        <h2 id="history-title" className="text-[15px] font-medium tracking-tight">
          History
        </h2>
        <p className="flex items-center gap-1.5 text-xs text-muted">
          {staleSince !== null ? (
            <>
              <span aria-hidden className="size-1.5 rounded-full bg-warn" />
              Delayed · as of {formatAge(new Date(staleSince).toISOString(), now)} ago
            </>
          ) : (
            <>Newest first · times in {timeZone === "UTC" ? "UTC" : "your time zone"}</>
          )}
        </p>
      </header>

      {pending.length > 0 && (
        <button
          type="button"
          onClick={showPending}
          className="flex w-full items-center justify-center gap-2 border-t border-border bg-accent/8 px-5 py-2.5 text-[13px] font-medium text-accent transition-colors hover:bg-accent/14"
        >
          <span aria-hidden className="size-1.5 rounded-full bg-accent" />
          {pending.length === PAGE ? `${PAGE}+` : pending.length} new {pending.length === 1 ? "signal" : "signals"} · Show
        </button>
      )}

      {mine && auth !== "signed-in" ? (
        auth === "signed-out" ? (
          <div role="status" className="border-t border-border px-6 py-14 text-center text-sm text-muted">
            <p>Sign in to see signals for the tokens on your watchlist.</p>
            <button type="button" onClick={login} className="btn-primary mt-4">
              Sign in
            </button>
          </div>
        ) : auth === "disabled" ? (
          <p role="status" className="border-t border-border px-6 py-14 text-center text-sm text-muted">
            Sign-in isn&apos;t set up on this deployment.
          </p>
        ) : (
          <FeedRowsSkeleton rows={6} />
        )
      ) : mine && watching === null ? (
        older === "error" ? (
          <p role="alert" className="border-t border-border px-6 py-14 text-center text-sm text-warn">
            Couldn&apos;t load your watchlist signals. Reload the page to try again.
          </p>
        ) : (
          <FeedRowsSkeleton rows={6} />
        )
      ) : mine && watching === 0 ? (
        <p role="status" className="border-t border-border px-6 py-14 text-center text-sm text-muted">
          Your watchlist is empty. Star tokens to see their signals here.
        </p>
      ) : signals.length === 0 ? (
        <p role="status" className="border-t border-border px-6 py-14 text-center text-sm text-muted">
          {emptyText}
        </p>
      ) : (
        <div className="border-t border-border">
          {days.map((d) => (
            <div key={d.key} role="group" aria-labelledby={`day-${d.key}`}>
              <h3
                id={`day-${d.key}`}
                className="label-caps sticky top-14 z-[1] border-b border-border bg-surface/95 px-3.75 py-2 backdrop-blur sm:px-6"
              >
                {d.label}
              </h3>
              <ul className="divide-y divide-border">
                {d.items.map((s) => (
                  <SignalRow
                    key={s.key}
                    signal={s}
                    now={now}
                    fresh={fresh.has(s.key)}
                    time={{ label: clock.format(Date.parse(s.detectedAt)), title: full.format(Date.parse(s.detectedAt)) }}
                  />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {signals.length > 0 && (!mine || auth === "signed-in") && (
        <footer className="flex flex-col items-center gap-2 border-t border-border px-5 py-5 text-center">
          {cursor ? (
            <>
              <button type="button" onClick={loadOlder} disabled={older === "loading"} className="min-w-44 rounded-xl border border-border bg-surface-2 px-4 py-2 text-[13px] font-medium transition-colors hover:border-border-strong hover:bg-surface-3 disabled:opacity-60" aria-busy={older === "loading"}>
                {older === "loading" ? "Loading…" : "Show older signals"}
              </button>
              {older === "error" && (
                <p role="alert" className="text-xs text-warn">
                  Couldn&apos;t load older signals. Try again.
                </p>
              )}
            </>
          ) : (
            <p className="text-xs text-subtle">That&apos;s everything. Signals are kept for {retentionDays} days.</p>
          )}
        </footer>
      )}
    </section>
  );
}
