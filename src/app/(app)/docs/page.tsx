import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRightIcon } from "@/components/icons";
import { THRESHOLDS, WEIGHTS } from "@/lib/safety";
import { SIGNALS_CONFIG as C } from "@/lib/signals/config";
import { TYPE_FILTERS } from "@/lib/signals/filters";

export const metadata: Metadata = { title: "Docs" };

const usd = (n: number) => `$${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n)}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="card scroll-mt-24 p-3.75 sm:p-6">
      <h2 id={`${id}-title`} className="text-[17px] font-medium tracking-tight">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-[14px] leading-relaxed text-muted [&_strong]:font-medium [&_strong]:text-foreground">{children}</div>
    </section>
  );
}

function Source({ name, href, children }: { name: string; href: string; children: ReactNode }) {
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-foreground hover:text-accent">
        {name}
        <ArrowUpRightIcon size={13} />
      </a>
      <p className="mt-0.5">{children}</p>
    </li>
  );
}

/** Signal thresholds, phrased from the live config so the page never drifts from the detectors. */
const SIGNAL_RULE: Record<(typeof TYPE_FILTERS)[number]["id"], string> = {
  volume_spike: `A pool's last-hour volume is at least ${C.volumeSpike.severity[0]}× its average hour (over ${usd(C.volumeSpike.minH1VolumeUsd)}).`,
  pressure: `${pct(C.pressure.severity[0])} or more of the last hour's unique wallets were on one side (at least ${C.pressure.minWallets} wallets).`,
  whale_trade: `A single swap of ${usd(C.whaleTrade.minUsd)} or more that is also at least ${pct(C.whaleTrade.minShareOfLiquidity)} of the pool's liquidity.`,
  new_pool: `A pool under an hour old with ${usd(C.newPool.minLiquidityUsd)}+ liquidity that trades both ways; lookalikes with made-up liquidity are left out.`,
  holder_surge: `A token's holder count rose by ${pct(C.holderSurge.severity[0])} or more (and at least ${C.holderSurge.minIncrease}) since an earlier reading.`,
  off_hours_move: `A tokenized stock moved ${C.offHoursMove.severity[0]}% or more from the stock's last close while the US market is shut.`,
  liquidity_pulled: `${pct(C.liquidityPulled.severity[0])} or more of a pool's liquidity left, beyond what the price move explains.`,
  risk: `A trending token's safety score fell below ${C.risk.severity[0]}.`,
  sector_shift: `A sector's share of tracked volume moved ${C.sectorShift.severity[0]} points or more against the previous day.`,
};

const CHECKS: { label: string; weight: number; rule: string }[] = [
  { label: "Mint authority", weight: WEIGHTS.mint, rule: "Passes when no one can mint new tokens." },
  { label: "Freeze authority", weight: WEIGHTS.freeze, rule: "Passes when no one can freeze holders' tokens." },
  {
    label: "Top 10 holders",
    weight: WEIGHTS.concentration,
    rule: `Share of supply held by the 10 largest non-LP wallets: pass at ${THRESHOLDS.concentrationPass}% or less, warning up to ${THRESHOLDS.concentrationWarn}%.`,
  },
  {
    label: "Liquidity depth",
    weight: WEIGHTS.liquidity,
    rule: `Main pool liquidity: pass from ${usd(THRESHOLDS.liquidityPass)}, warning from ${usd(THRESHOLDS.liquidityWarn)}.`,
  },
  { label: "Pool age", weight: WEIGHTS.pool_age, rule: `Oldest pool: pass from ${THRESHOLDS.poolAgePass} days, warning from ${THRESHOLDS.poolAgeWarn}.` },
  { label: "GT score", weight: WEIGHTS.gt_score, rule: `GeckoTerminal's trust score: pass from ${THRESHOLDS.gtPass}, warning from ${THRESHOLDS.gtWarn}.` },
];

const TOC = [
  ["sources", "Data sources"],
  ["signals", "How signals work"],
  ["safety", "How the safety score works"],
  ["ai", "AI and disclaimer"],
] as const;

/** Where the data comes from and how Thirdscan's signals, safety score and AI text are made. */
export default function DocsPage() {
  return (
    <div className="grid gap-3 sm:gap-4 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-8">
      <nav aria-label="On this page" className="hidden lg:block">
        <ul className="sticky top-20 space-y-1 text-[13px]">
          {TOC.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="block rounded-lg px-3 py-1.5 text-muted hover:bg-surface-2 hover:text-foreground">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="max-w-[820px] space-y-3 sm:space-y-4">
        <Section id="sources" title="Data sources">
          <p>Every figure is fetched on our servers; API keys never reach the browser.</p>
          <ul className="divide-y divide-border">
            <Source name="CoinGecko API" href="https://www.coingecko.com/en/api">
              Prices, pools, volume, liquidity, trades, holders, token security flags, GeckoTerminal trust scores, categories and real-world asset
              listings, from the onchain (GeckoTerminal) and coin endpoints of the Pro API. Cached for 30 seconds to an hour depending on the data.
            </Source>
            <Source name="Finnhub" href="https://finnhub.io">
              The real stock price behind each tokenized stock on the Stocks radar, cached for 2 minutes while the US market is open.
            </Source>
            <Source name="Claude (Anthropic)" href="https://www.anthropic.com">
              Claude Haiku 5.5 writes the token summaries, the Pulse market brief and the Ask summaries, and turns Ask questions into filters.
            </Source>
          </ul>
          <p>
            <Link href="/whales" className="text-foreground underline underline-offset-2">Whales</Link> lists the wallets behind large trades
            (swaps of {usd(C.whaleTrade.minUsd)}+ in the {C.scope.whalePools} busiest trending pools, read from CoinGecko&apos;s pool trades every{" "}
            {C.schedule.fastMinutes} minutes). It covers only the trades Thirdscan saw, not a wallet&apos;s full history.
          </p>
          <p>
            Signals, sector history, large trades and signed-in users&apos; watchlists are stored in Supabase. Sign-in is by Privy (email or a Solana wallet) and is
            only needed for the watchlist and saved screens.
          </p>
        </Section>

        <Section id="signals" title="How signals work">
          <p>
            Detectors run every <strong>{C.schedule.fastMinutes} minutes</strong> over trending and new Solana pools (safety, holders and stocks every{" "}
            {C.schedule.slowMinutes}, sectors every {C.schedule.sectorMinutes / 60} hours). Each signal is low, medium or high priority by how far past
            its threshold it is, and the same event isn&apos;t repeated within a cooldown unless it gets stronger. Signals are kept for{" "}
            {C.retention.signalsDays} days on <Link href="/signals" className="text-foreground underline underline-offset-2">Signals</Link>.
          </p>
          <dl className="divide-y divide-border">
            {TYPE_FILTERS.map((t) => (
              <div key={t.id} className="grid gap-0.5 py-2.5 sm:grid-cols-[170px_minmax(0,1fr)] sm:gap-4">
                <dt className="font-medium text-foreground">{t.label}</dt>
                <dd>{SIGNAL_RULE[t.id]}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section id="safety" title="How the safety score works">
          <p>
            The score is <strong>rule-based</strong>: no AI. Each check passes (full points), warns (half) or fails (none). Checks without data are left
            out and the rest are scaled to 100. <strong>{THRESHOLDS.ratingLower}+</strong> is lower risk,{" "}
            <strong>
              {THRESHOLDS.ratingCaution}–{THRESHOLDS.ratingLower - 1}
            </strong>{" "}
            caution, below {THRESHOLDS.ratingCaution} high risk. A token CoinGecko flags as a possible honeypot is always high risk.
          </p>
          <dl className="divide-y divide-border">
            {CHECKS.map((c) => (
              <div key={c.label} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[170px_minmax(0,1fr)_auto]">
                <dt className="font-medium text-foreground">{c.label}</dt>
                <dd className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto">{c.rule}</dd>
                <dd className="num col-start-2 row-start-1 text-right text-foreground sm:col-start-auto sm:row-start-auto">{c.weight}</dd>
              </div>
            ))}
          </dl>
          <p>A high score means fewer red flags in public data, not that a token is safe.</p>
        </Section>

        <Section id="ai" title="AI and disclaimer">
          <p>
            Text marked <strong>AI</strong> (token summaries, the market brief, Ask summaries) is written by Claude from the numbers on the same page.
            The model only phrases what the data says, and a market brief or Ask summary that states a number not in the data is thrown away. It can
            still be wrong or incomplete.
          </p>
          <p>
            Thirdscan shows public market data and automated readings of it. Nothing here is financial advice or a recommendation to buy or sell.
            Crypto tokens are volatile and can lose all their value; do your own research.
          </p>
        </Section>
      </div>
    </div>
  );
}
