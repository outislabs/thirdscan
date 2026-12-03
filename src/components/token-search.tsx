"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { TokenSearchResult } from "@/lib/coingecko/normalize";
import { shortAddress } from "@/lib/format";
import { DEFAULT_NETWORK, isValidAddress } from "@/lib/networks";

const DEBOUNCE_MS = 300;
const MIN_QUERY = 2;

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "results"; results: TokenSearchResult[] }
  | { kind: "error"; message: string };

/**
 * Nav search: paste a Solana contract address to jump straight to its page,
 * or type a name/symbol to pick from suggestions (via /api/search).
 */
export function TokenSearch({ className = "" }: { className?: string }) {
  const router = useRouter();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [query, setQuery] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const results = state.kind === "results" ? state.results : [];

  // Close on outside click; cancel pending work on unmount.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      if (timerRef.current) clearTimeout(timerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  function go(address: string) {
    setOpen(false);
    setQuery("");
    setState({ kind: "idle" });
    router.push(`/token/${address}`);
  }

  async function search(q: string) {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setState({ kind: "loading" });
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
      if (!res.ok) {
        throw new Error(res.status === 429 ? "Too many searches, try again in a moment." : "Search failed.");
      }
      const body = (await res.json()) as { results: TokenSearchResult[] };
      setState({ kind: "results", results: body.results });
      setActive(body.results.length ? 0 : -1);
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setState({ kind: "error", message: err instanceof Error ? err.message : "Search failed." });
    }
  }

  function onChange(value: string) {
    setQuery(value);
    setOpen(true);
    setActive(-1);
    if (timerRef.current) clearTimeout(timerRef.current);
    abortRef.current?.abort();
    const q = value.trim();
    if (q.length < MIN_QUERY || isValidAddress(DEFAULT_NETWORK, q)) {
      setState({ kind: "idle" });
      return;
    }
    timerRef.current = setTimeout(() => search(q), DEBOUNCE_MS);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (isValidAddress(DEFAULT_NETWORK, q)) return go(q);
    const pick = results[active] ?? results[0];
    if (pick) go(pick.address);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!results.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i <= 0 ? results.length - 1 : i - 1));
    }
  }

  const q = query.trim();
  const isAddress = isValidAddress(DEFAULT_NETWORK, q);
  const showPanel = open && q.length >= MIN_QUERY;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <form role="search" onSubmit={onSubmit}>
        <label htmlFor={`${listId}-input`} className="sr-only">
          Search tokens by name, symbol or contract address
        </label>
        <input
          id={`${listId}-input`}
          type="search"
          value={query}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Search token or paste address"
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={`${listId}-list`}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-opt-${active}` : undefined}
          className="h-9 w-full rounded-md border border-border bg-surface px-3 text-sm placeholder:text-subtle focus:border-accent focus:outline-none"
        />
      </form>

      {showPanel && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-md border border-border bg-surface shadow-lg shadow-black/40">
          {isAddress ? (
            <button
              type="button"
              onClick={() => go(q)}
              className="block w-full px-3 py-2.5 text-left text-sm hover:bg-surface-2"
            >
              Go to token <span className="font-mono text-muted">{shortAddress(q)}</span>
            </button>
          ) : state.kind === "loading" ? (
            <p className="px-3 py-2.5 text-sm text-muted">Searching…</p>
          ) : state.kind === "error" ? (
            <p role="alert" className="px-3 py-2.5 text-sm text-muted">
              {state.message}
            </p>
          ) : state.kind === "results" && results.length === 0 ? (
            <p className="px-3 py-2.5 text-sm text-muted">No Solana tokens found.</p>
          ) : (
            <ul id={`${listId}-list`} role="listbox" aria-label="Token suggestions">
              {results.map((r, i) => (
                <li
                  key={r.address}
                  id={`${listId}-opt-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => go(r.address)}
                  onMouseEnter={() => setActive(i)}
                  className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm ${i === active ? "bg-surface-2" : ""}`}
                >
                  {r.imageUrl?.startsWith("http") ? (
                    // eslint-disable-next-line @next/next/no-img-element -- arbitrary token image hosts
                    <img src={r.imageUrl} alt="" width={20} height={20} className="size-5 shrink-0 rounded-full bg-surface-2" />
                  ) : (
                    <span aria-hidden className="size-5 shrink-0 rounded-full bg-surface-2" />
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{r.symbol}</span>{" "}
                    <span className="text-muted">{r.name}</span>
                  </span>
                  <span className="shrink-0 font-mono text-xs text-subtle">{shortAddress(r.address, 4)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
