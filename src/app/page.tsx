import type { Metadata } from "next";
import { COINGECKO_API_URL, CoinGeckoAttribution } from "@/components/ui/coingecko-attribution";
import { Wordmark } from "@/components/brand";
import Link from "next/link";
import { ArrowRightIcon } from "@/components/icons";
import { Suspense } from "react";
import { LandingHeader } from "@/components/landing/landing-header";
import { LandingDemo, LandingDemoSkeleton, LandingStats, LandingStatsSkeleton } from "@/components/landing/landing-live";

export const metadata: Metadata = {
  title: { absolute: "Thirdscan · The intelligence layer for Solana" },
};

const FEATURES = [
  {
    title: "Pulse",
    href: "/pulse",
    body: "A live briefing on Solana: an AI market summary, the sector heatmap and the moves that matter, refreshed every minute.",
  },
  {
    title: "Signals",
    href: "/signals",
    body: "Volume spikes, whale trades, liquidity pulls, holder surges and off-hours stock moves, checked every 10 minutes.",
  },
  {
    title: "Ask Thirdscan",
    href: "/ask",
    body: "Ask in plain English. Thirdscan turns your question into filters and returns ranked, explained results.",
  },
  {
    title: "Token intelligence",
    href: "/tokens",
    body: "A full report on any token: a transparent safety score, holder structure, liquidity across pools, buy and sell pressure and an AI summary.",
  },
  {
    title: "Stocks radar",
    href: "/stocks",
    body: "Tokenized stocks against the real market: premiums while Wall Street is open, off-hours moves when it isn't.",
  },
  {
    title: "Sector rotation",
    href: "/sectors",
    body: "Where money is flowing between memes, AI, DeFi, RWA, DePIN and tokenized stocks, day by day.",
  },
];

const STEPS = [
  {
    title: "Collect",
    body: "Market, onchain pool, holder and trade data from the CoinGecko API, plus real stock prices from Finnhub.",
  },
  {
    title: "Detect",
    body: "A signals engine checks tokens, pools and sectors for unusual activity and risk every 10 minutes.",
  },
  {
    title: "Explain",
    body: "Each signal says what happened and why it matters. Claude writes short summaries that use only numbers from the data.",
  },
];


export default function LandingPage() {
  return (
    <div className="relative overflow-x-clip">
      <LandingHeader />

      <main>
        {/* Hero */}
        <section className="relative px-5 pt-10 text-center sm:px-8 sm:pt-16">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 -top-24 mx-auto h-[620px] max-w-[1000px]"
            style={{
              background:
                "radial-gradient(40% 42% at 50% 42%, color-mix(in srgb, var(--color-sol-purple) 14%, transparent) 0%, transparent 70%), radial-gradient(26% 26% at 60% 56%, color-mix(in srgb, var(--color-sol-green) 4%, transparent) 0%, transparent 70%)",
            }}
          />
          <div className="relative">
            <p className="mx-auto inline-flex items-center gap-2 rounded-full border border-border-strong bg-background/60 px-3.5 py-1.5 text-xs text-muted">
              <span aria-hidden className="size-1.5 rounded-full bg-accent" />
              Live on Solana
            </p>
            <h1 className="mx-auto mt-7 max-w-[820px] text-[42px] leading-[1.02] font-medium tracking-[-0.04em] sm:text-[68px]">
              The intelligence layer for <span className="text-sol">Solana.</span>
            </h1>
            <p className="mx-auto mt-6 max-w-[540px] text-[15px] leading-relaxed text-muted sm:text-base">
              Thirdscan turns raw onchain and market data into signals you can act on: what&apos;s moving, why it&apos;s moving, and how risky it
              is. Tokens, tokenized stocks and whole sectors, in one place.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link href="/pulse" className="btn-primary">
                Open Pulse
              </Link>
              <Link href="/ask" className="btn-secondary">
                Try Ask Thirdscan
              </Link>
            </div>
          </div>

          {/* Live demo */}
          <div id="demo" className="relative mx-auto mt-14 max-w-[820px] scroll-mt-20 text-left sm:mt-16">
            <div className="card relative p-3 sm:p-4">
              <Suspense fallback={<LandingDemoSkeleton />}>
                <LandingDemo />
              </Suspense>
            </div>
            <p className="relative mt-3 text-center text-xs text-subtle">
              Live results from the Thirdscan query engine, refreshed every 30 minutes. Not financial advice.
            </p>
            <CoinGeckoAttribution className="relative mt-1 text-center" />
          </div>
        </section>

        {/* Stats */}
        <section aria-label="Thirdscan in numbers" className="mx-auto mt-16 max-w-[1040px] px-5 sm:mt-20 sm:px-8">
          <div className="card p-2.5 sm:p-3">
            <Suspense fallback={<LandingStatsSkeleton />}>
              <LandingStats />
            </Suspense>
          </div>
          <CoinGeckoAttribution className="mt-3 text-center" />
        </section>

        {/* Product */}
        <section id="product" className="mx-auto mt-24 max-w-[1040px] scroll-mt-20 px-5 sm:mt-32 sm:px-8">
          <p className="text-[13px] font-medium text-accent">The product</p>
          <h2 className="mt-3 text-[32px] leading-tight font-medium tracking-[-0.03em] sm:text-[40px]">Not more charts. Answers.</h2>
          <p className="mt-3 max-w-[480px] text-[15px] leading-relaxed text-muted">
            Every screen tells you what changed and why it matters, backed by the data underneath.
          </p>
          <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
            {FEATURES.map((f, i) => (
              <li key={f.title}>
                <Link href={f.href} className="card group flex h-full min-h-[180px] flex-col p-6 transition-colors hover:border-border-strong">
                  <span className="num text-xs text-accent">{String(i + 1).padStart(2, "0")}</span>
                  <span className="mt-4 text-[17px] font-medium tracking-tight">{f.title}</span>
                  <span className="mt-2 text-[13.5px] leading-relaxed text-muted">{f.body}</span>
                  <span aria-hidden className="mt-auto inline-flex items-center gap-1 pt-5 text-xs text-subtle transition-colors group-hover:text-accent">
                    Open <ArrowRightIcon size={12} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* How it works */}
        <section id="how" className="mx-auto mt-24 grid max-w-[1040px] scroll-mt-20 gap-10 px-5 sm:mt-32 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-16">
          <div>
            <p className="text-[13px] font-medium text-accent">How it works</p>
            <h2 className="mt-3 text-[32px] leading-tight font-medium tracking-[-0.03em] sm:text-[40px]">From raw data to a decision in seconds.</h2>
          </div>
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.title} className="grid grid-cols-[40px_minmax(0,1fr)] border-t border-border py-6 last:border-b">
                <span className="num pt-1 text-xs text-subtle">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <p className="text-[17px] font-medium tracking-tight">{s.title}</p>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Final call to action */}
        <section className="mx-auto mt-24 max-w-[1040px] px-5 sm:mt-32 sm:px-8">
          <div className="card relative overflow-hidden px-6 py-14 text-center sm:py-16">
            <h2 className="relative text-[30px] leading-tight font-medium tracking-[-0.03em] sm:text-[40px]">
              See what&apos;s moving on Solana right now.
            </h2>
            <p className="relative mx-auto mt-3 max-w-[440px] text-[15px] text-muted">Free to use. No account needed.</p>
            <div className="relative mt-8 flex flex-wrap justify-center gap-3">
              <Link href="/pulse" className="btn-primary">
                Open Pulse
              </Link>
              <Link href="/signals" className="btn-secondary">
                Browse signals
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto mt-20 max-w-[1040px] border-t border-border px-5 py-10 sm:px-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          <Wordmark height={18} />
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-muted sm:ml-auto">
            <Link href="/pulse" className="hover:text-foreground">Pulse</Link>
            <Link href="/signals" className="hover:text-foreground">Signals</Link>
            <Link href="/tokens" className="hover:text-foreground">Tokens</Link>
            <Link href="/stocks" className="hover:text-foreground">Stocks radar</Link>
            <Link href="/sectors" className="hover:text-foreground">Sector rotation</Link>
            <Link href="/docs" className="hover:text-foreground">Docs</Link>
          </nav>
        </div>
        <div className="mt-8 flex flex-col gap-2 text-xs text-subtle sm:flex-row sm:justify-between">
          <p className="flex gap-4">
            <Link href="/docs" className="hover:text-foreground">
              Docs and sources
            </Link>
            <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
              Powered by CoinGecko API
            </a>
          </p>
          <p>Not financial advice.</p>
        </div>
      </footer>
    </div>
  );
}
