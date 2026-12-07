import Link from "next/link";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { AlertIcon, SparkleIcon } from "@/components/icons";
import { AskParseError, unsupportedMessage, type Unsupported } from "@/lib/ai/ask-parse";
import { askParse, AskRateLimitedError, withQueryBudget } from "@/lib/ai/ask";
import { aiFailureKind, askSummary } from "@/lib/ai/ask-summary";
import { runQuery } from "@/lib/query/execute";
import { ASK_EXAMPLES, askHref } from "@/lib/query/examples";
import { canonicalKey, changeWindowOf, decodeFilters, type FilterIssue, type QueryFilters } from "@/lib/query/schema";
import type { QueryResult } from "@/lib/query/types";
import { clientIp } from "@/lib/rate-limit";
import { FilterChips } from "./filter-chips";
import { ResultsTable, ResultsTableSkeleton } from "./results-table";

const waitText = (s: number) => (s < 90 ? `${s} seconds` : s < 5400 ? `${Math.ceil(s / 60)} minutes` : `${Math.ceil(s / 3600)} hours`);

export function Examples({ label = "Try one of these" }: { label?: string }) {
  return (
    <div>
      <p className="text-xs text-subtle">{label}</p>
      <ul className="mt-2.5 flex flex-wrap gap-2">
        {ASK_EXAMPLES.map((q) => (
          <li key={q}>
            <Link
              href={askHref(q)}
              className="block rounded-full border border-border-strong bg-background/60 px-3 py-1.5 text-xs text-muted transition-colors hover:border-white/20 hover:text-foreground"
            >
              {q}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Notice({ title, children, retry }: { title: string; children?: ReactNode; retry?: string }) {
  return (
    <section className="card p-3.75 sm:p-6">
      <p className="flex items-start gap-2.5 text-[15px] text-foreground">
        <AlertIcon size={16} className="mt-0.5 shrink-0 text-warn" />
        {title}
      </p>
      {children && <div className="mt-2 pl-[26px] text-sm text-muted">{children}</div>}
      {retry && (
        <div className="mt-4 pl-[26px]">
          <Link href={retry} className="btn-secondary !py-2 text-[13px]">
            Try again
          </Link>
        </div>
      )}
    </section>
  );
}

type Read =
  | { ok: true; filters: QueryFilters; issues: FilterIssue[]; unsupported: Unsupported[]; edited: boolean }
  | { ok: false; view: ReactNode };

async function readQuestion(q: string, f: string | undefined, ip: string, self: string): Promise<Read> {
  if (f) {
    const d = decodeFilters(f);
    if (!d) {
      return {
        ok: false,
        view: (
          <Notice title="The filters in this link aren't readable.">
            {q ? (
              <Link href={askHref(q)} className="text-foreground underline underline-offset-2">
                Ask the question again
              </Link>
            ) : (
              "Ask a question above instead."
            )}
          </Notice>
        ),
      };
    }
    return { ok: true, filters: d.filters, issues: d.issues, unsupported: [], edited: true };
  }
  try {
    const p = await askParse(q, ip);
    if (!p.relevant) {
      return {
        ok: false,
        view: (
          <section className="card space-y-5 p-3.75 sm:p-6">
            <div>
              <p className="text-[15px] text-foreground">That doesn&apos;t look like a question about Solana tokens.</p>
              <p className="mt-1.5 text-sm text-muted">Ask Thirdscan searches live Solana market data: prices, volume, liquidity, sectors, buy and sell pressure, tokenized stocks and safety scores.</p>
            </div>
            <Examples />
          </section>
        ),
      };
    }
    return { ok: true, filters: p.filters, issues: p.issues, unsupported: p.unsupported, edited: false };
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof AskRateLimitedError) {
      return {
        ok: false,
        view: (
          <Notice title={`You've asked a lot of questions. Try again in ${waitText(err.retryAfterSeconds)}.`}>
            Each question is read by an AI model, so there&apos;s a limit per visitor. <Link href="/tokens" className="text-foreground underline underline-offset-2">Trending tokens</Link> and{" "}
            <Link href="/signals" className="text-foreground underline underline-offset-2">signals</Link> are still live.
          </Notice>
        ),
      };
    }
    if (err instanceof AskParseError) {
      return {
        ok: false,
        view: (
          <section className="card space-y-5 p-3.75 sm:p-6">
            <p className="text-[15px] text-foreground">I couldn&apos;t turn that into a search. Try rephrasing it with what to filter or rank by.</p>
            <Examples label="For example" />
          </section>
        ),
      };
    }
    console.error(`[ask] parse unavailable: ${aiFailureKind(err)}`);
    return {
      ok: false,
      view: (
        <Notice title="Couldn't read the question right now." retry={self}>
          The AI service didn&apos;t answer. Try again in a moment, or search a token by name in the bar at the top.
        </Notice>
      ),
    };
  }
}

/**
 * Everything under the question box: parse (or the `f=` filters from a chip
 * edit, no AI), run the query, then the chips, notes, AI summary and table.
 * The summary streams in after the table.
 */
export async function AskResults({ q, f }: { q: string; f: string | undefined }) {
  const ip = clientIp(await headers());
  const self = `/ask?${new URLSearchParams({ q, ...(f ? { f } : {}) })}`;
  const read = await readQuestion(q, f, ip, self);
  if (!read.ok) return read.view;
  const { filters, issues, unsupported, edited } = read;

  let result: QueryResult;
  try {
    result = await withQueryBudget(ip, `query:${canonicalKey(filters)}`, () => runQuery(filters));
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof AskRateLimitedError) {
      return <Notice title={`Too many searches in a short time. Try again in ${waitText(err.retryAfterSeconds)}.`} />;
    }
    console.error(`[ask] query failed: ${err instanceof Error ? `${err.name}: ${err.message}` : "unknown"}`);
    return (
      <Notice title="Couldn't load market data right now." retry={self}>
        The data provider didn&apos;t answer in time. Your question was understood; trying again usually works.
      </Notice>
    );
  }

  const notes = [...unsupported.map(unsupportedMessage), ...issues.map((i) => i.message)];
  const { rows } = result;

  return (
    <div className="space-y-3 sm:space-y-4">
      <FilterChips question={q} filters={filters} edited={edited} />

      {notes.length > 0 && (
        <ul className="space-y-1.5 rounded-xl border border-warn/20 bg-warn/[0.05] px-4 py-3 text-[13px] text-warn">
          {notes.map((n) => (
            <li key={n} className="flex items-start gap-2">
              <AlertIcon size={14} className="mt-0.5 shrink-0" />
              <span>{n}</span>
            </li>
          ))}
        </ul>
      )}

      {rows.length > 0 && (
        <Suspense fallback={<SummarySkeleton />}>
          <AskSummaryCard filters={filters} ip={ip} />
        </Suspense>
      )}

      <section aria-label="Results" className="card overflow-hidden">
        <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border px-4 py-3.5 md:px-5">
          <h2 className="text-[15px] font-medium">
            {rows.length === 0 ? "No matches" : `${rows.length} ${rows.length === 1 ? "result" : "results"}`}
            {result.matched > rows.length && <span className="font-normal text-muted"> of {result.matched} matches</span>}
          </h2>
          {rows.length > 0 && (
            <p className="text-xs text-subtle">
              {filters.universe === "stocks" ? "Change is vs the stock's price" : `Change over ${changeWindowOf(filters)}`} · ranked by {sortLabel(filters)}
            </p>
          )}
        </header>
        {rows.length > 0 ? (
          <ResultsTable rows={rows} filters={filters} />
        ) : (
          <div className="space-y-5 px-4 py-8 md:px-5">
            <div>
              <p className="text-[15px] text-foreground">No tokens matched all of these filters right now.</p>
              <p className="mt-1.5 text-sm text-muted">Remove or loosen a filter above (each × re-runs the search), or try another question.</p>
            </div>
            <Examples />
          </div>
        )}
        {result.notes.length > 0 && (
          <footer className="border-t border-border px-4 py-3 md:px-5">
            <p className="text-[11px] tracking-[0.08em] text-subtle uppercase">How this ran</p>
            <ul className="mt-1.5 space-y-1 text-xs text-muted">
              {result.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </footer>
        )}
      </section>
    </div>
  );
}

function sortLabel(f: QueryFilters): string {
  const dir = f.sort.dir === "desc" ? "highest" : "lowest";
  switch (f.sort.key) {
    case "volume":
      return `24h volume, ${dir} first`;
    case "change":
      return `${f.sort.window ?? changeWindowOf(f)} change, ${dir} first`;
    case "newest":
      return "newest pool first";
    case "pressure":
      return `${f.pressure?.side === "sell" ? "sellers'" : "buyers'"} share of wallets`;
    case "vs_close":
      return `move vs the stock, ${dir} first`;
    case "fdv":
      return `FDV, ${dir} first`;
    case "market_cap":
      return `market cap, ${dir} first`;
    case "liquidity":
      return `liquidity, ${dir} first`;
    case "safety":
      return `safety score, ${dir} first`;
    case "trending":
      return "trending";
  }
}

const SUMMARY_LABEL = (
  <p className="flex items-center gap-2 text-[11px] font-medium tracking-[0.08em] text-accent uppercase">
    <SparkleIcon size={14} />
    AI summary
  </p>
);

async function AskSummaryCard({ filters, ip }: { filters: QueryFilters; ip: string }) {
  let text: string | null = null;
  let fallback = "The AI summary is unavailable right now. The results below are live.";
  try {
    text = await askSummary(filters, ip);
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof AskRateLimitedError) fallback = `Summary skipped: you've reached the AI limit for now (try again in ${waitText(err.retryAfterSeconds)}). The results below are live.`;
    else console.error(`[ask] summary unavailable: ${aiFailureKind(err)}`);
  }
  if (!text) {
    return (
      <section className="card-accent px-3.75 py-3 sm:px-6 sm:py-4">
        {SUMMARY_LABEL}
        <p className="mt-2 text-sm text-muted">{fallback}</p>
      </section>
    );
  }
  return (
    <section className="card-accent px-3.75 py-3 sm:px-6 sm:py-5">
      {SUMMARY_LABEL}
      <p className="mt-2.5 max-w-[860px] text-[16px] leading-snug tracking-tight text-foreground sm:text-[17px]">{text}</p>
      <p className="mt-2.5 text-[11px] text-subtle">Written by Claude Haiku from the results below; every number is checked against them.</p>
    </section>
  );
}

function SummarySkeleton() {
  return (
    <section aria-hidden className="card-accent px-3.75 py-3 sm:px-6 sm:py-5">
      {SUMMARY_LABEL}
      <div className="mt-3 space-y-2">
        <div className="skeleton h-4 w-full max-w-[720px]" />
        <div className="skeleton h-4 w-2/3 max-w-[480px]" />
      </div>
    </section>
  );
}

export function AskResultsSkeleton() {
  return (
    <div aria-hidden className="space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-subtle">Understood as</span>
        {[96, 120, 110].map((w) => (
          <div key={w} className="skeleton h-7" style={{ width: w }} />
        ))}
      </div>
      <SummarySkeleton />
      <section className="card overflow-hidden">
        <div className="border-b border-border px-4 py-3.5 md:px-5">
          <div className="skeleton h-4 w-28" />
        </div>
        <ResultsTableSkeleton />
      </section>
      <p className="sr-only" role="status">
        Reading the question and searching…
      </p>
    </div>
  );
}
