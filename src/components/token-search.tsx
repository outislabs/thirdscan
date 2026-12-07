"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { SearchIcon, SparkleIcon } from "@/components/icons";
import type { TokenSearchResult } from "@/lib/coingecko/normalize";
import { shortAddress } from "@/lib/format";
import { DEFAULT_NETWORK, isValidAddress } from "@/lib/networks";
import { askHref } from "@/lib/query/examples";
import { looksLikeQuestion } from "@/lib/query/intent";

const DEBOUNCE_MS = 300;

/** Phones get the short placeholder; the server renders the short one too. */
const WIDE = "(min-width: 640px)";
function subscribeWide(onChange: () => void) {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
const useWide = () =>
  useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
const MIN_QUERY = 2;

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "results"; results: TokenSearchResult[] }
  | { kind: "error"; message: string };

/**
 * Search and Ask in one box (top bar, ⌘K, the Pulse Ask bar): a Solana
 * contract address jumps to its page; a name or symbol shows token
 * suggestions (via /api/search) with "Ask Thirdscan" as the last option; a
 * question goes to /ask, with no token search call.
 */
export function TokenSearch({
  className = "",
  shortcut = false,
  autoFocus = false,
  variant = "nav",
  placeholder = "Search tokens or ask a question",
  placeholderShort,
}: {
  className?: string;
  /** Focus this box on "/" or ⌘K / Ctrl+K (one instance per page). */
  shortcut?: boolean;
  autoFocus?: boolean;
  /** "hero": the large Ask Thirdscan bar on Pulse. */
  variant?: "nav" | "hero";
  placeholder?: string;
  /** Used below 640px instead of `placeholder`. */
  placeholderShort?: string;
}) {
  const wide = useWide();
  const hero = variant === "hero";
  const router = useRouter();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [query, setQuery] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const results = state.kind === "results" ? state.results : [];
  const trimmed = query.trim();
  const question = looksLikeQuestion(trimmed);
  /** Options in the panel: token suggestions, then Ask (index results.length). */
  const askIndex = question ? 0 : results.length;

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

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = el?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el?.tagName ?? "");
      if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shortcut]);

  function reset() {
    setOpen(false);
    setQuery("");
    setState({ kind: "idle" });
    inputRef.current?.blur();
  }

  function go(address: string) {
    reset();
    router.push(`/token/${address}`);
  }

  function ask(q: string) {
    reset();
    router.push(askHref(q));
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
    if (q.length < MIN_QUERY || isValidAddress(DEFAULT_NETWORK, q) || looksLikeQuestion(q)) {
      setState({ kind: "idle" });
      setActive(looksLikeQuestion(q) ? 0 : -1);
      return;
    }
    timerRef.current = setTimeout(() => search(q), DEBOUNCE_MS);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    if (isValidAddress(DEFAULT_NETWORK, q)) return go(q);
    if (question || active === askIndex) return ask(q);
    const pick = results[active] ?? results[0];
    if (pick) return go(pick.address);
    // Still searching: wait for suggestions (pick Ask explicitly to ask). None found: ask.
    if (state.kind !== "loading") ask(q);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      if (!query) inputRef.current?.blur();
      return;
    }
    const count = question ? 1 : results.length + 1;
    if (trimmed.length < MIN_QUERY || isValidAddress(DEFAULT_NETWORK, trimmed)) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % count);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i <= 0 ? count - 1 : i - 1));
    }
  }

  const q = trimmed;
  const isAddress = isValidAddress(DEFAULT_NETWORK, q);
  const askOption = (
    <li
      id={`${listId}-opt-${askIndex}`}
      role="option"
      aria-selected={active === askIndex}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => ask(q)}
      onMouseEnter={() => setActive(askIndex)}
      className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm ${active === askIndex ? "bg-surface-2" : ""}`}
    >
      <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
        <SparkleIcon size={13} />
      </span>
      <span className="min-w-0 flex-1 truncate">
        <span className="text-muted">Ask Thirdscan:</span> <span className="text-foreground">{q}</span>
      </span>
      <span className="kbd hidden shrink-0 sm:inline-grid" aria-hidden>
        ↵
      </span>
    </li>
  );
  const showPanel = open && q.length >= MIN_QUERY;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <form role="search" onSubmit={onSubmit} className="relative">
        {hero ? (
          <SparkleIcon size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-accent" />
        ) : (
          <SearchIcon size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-subtle" />
        )}
        <label htmlFor={`${listId}-input`} className="sr-only">
          Search tokens by name, symbol or address, or ask a question
        </label>
        <input
          ref={inputRef}
          autoFocus={autoFocus}
          id={`${listId}-input`}
          type="search"
          value={query}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={placeholderShort && !wide ? placeholderShort : placeholder}
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={`${listId}-list`}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-opt-${active}` : undefined}
          className={`w-full placeholder:text-subtle transition-colors focus:outline-none [&::-webkit-search-cancel-button]:hidden ${
            hero
              ? "ask-field h-13 rounded-2xl pl-12 text-[15px] placeholder:truncate"
              : "h-10 rounded-xl border border-white/10 bg-surface pl-10 text-sm hover:border-white/15 focus:border-white/20 focus:bg-surface-2"
          } ${shortcut ? (hero ? "pr-16" : "pr-12") : "pr-3"}`}
        />
        {shortcut && !query && (
          <span className={`kbd pointer-events-none absolute top-1/2 -translate-y-1/2 ${hero ? "right-4 hidden sm:inline-grid" : "right-3"}`} aria-hidden>
            ⌘K
          </span>
        )}
      </form>

      {showPanel && (
        <div className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-2xl border border-border-strong bg-surface p-1.5 shadow-2xl shadow-black/50">
          {isAddress ? (
            <button
              type="button"
              onClick={() => go(q)}
              className="block w-full rounded-xl px-3 py-2.5 text-left text-sm hover:bg-surface-2"
            >
              Go to token <span className="num text-muted">{shortAddress(q)}</span>
            </button>
          ) : (
            <>
              {!question && state.kind === "loading" && <p className="px-3 py-2 text-sm text-muted">Searching tokens…</p>}
              {!question && state.kind === "error" && (
                <p role="alert" className="px-3 py-2 text-sm text-muted">
                  {state.message}
                </p>
              )}
              {!question && state.kind === "results" && results.length === 0 && <p className="px-3 py-2 text-sm text-muted">No Solana tokens by that name.</p>}
              <ul id={`${listId}-list`} role="listbox" aria-label="Suggestions">
                {!question &&
                  results.map((r, i) => (
                <li
                  key={r.address}
                  id={`${listId}-opt-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => go(r.address)}
                  onMouseEnter={() => setActive(i)}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm ${i === active ? "bg-surface-2" : ""}`}
                >
                  {r.imageUrl?.startsWith("http") ? (
                    // eslint-disable-next-line @next/next/no-img-element -- arbitrary token image hosts
                    <img src={r.imageUrl} alt="" width={24} height={24} className="size-6 shrink-0 rounded-full bg-surface-2" />
                  ) : (
                    <span aria-hidden className="size-6 shrink-0 rounded-full bg-surface-2" />
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{r.symbol}</span>{" "}
                    <span className="text-muted">{r.name}</span>
                  </span>
                  <span className="num shrink-0 text-xs text-subtle">{shortAddress(r.address, 4)}</span>
                </li>
                  ))}
                {askOption}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
