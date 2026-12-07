import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AiSummaryCard, AiSummarySkeleton } from "@/components/token/ai-summary-card";
import { TokenChart } from "@/components/token/token-chart";
import { TokenHeader } from "@/components/token/token-header";
import { TokenHolders } from "@/components/token/token-holders";
import { ReportIndex } from "@/components/token/report-index";
import { ReportSection } from "@/components/token/report-section";
import { TokenPools } from "@/components/token/token-pools";
import { TokenTrading, TokenTradingSkeleton } from "@/components/token/token-trading";
import { TokenVerdict, TokenVerdictSkeleton } from "@/components/token/token-verdict";
import { SafetySkeleton, TokenSafety } from "@/components/token/token-safety";
import { StatsSkeleton, TokenStats } from "@/components/token/token-stats";
import { Card, CardSkeleton, Skeleton } from "@/components/ui/card";
import { DEFAULT_NETWORK, isValidAddress } from "@/lib/networks";
import { loadToken, requestNow } from "@/lib/token-data";

const network = DEFAULT_NETWORK;

const SECTIONS = [
  { id: "summary", label: "Summary" },
  { id: "risk", label: "Risk" },
  { id: "price", label: "Price" },
  { id: "trading", label: "Trading" },
  { id: "holders", label: "Holders" },
  { id: "liquidity", label: "Liquidity" },
];

// The page deliberately blocks on one cached token lookup so unknown tokens
// return a real 404 before streaming starts; everything else streams in
// Suspense. Opt out of instant-navigation validation for that reason.
export const instant = false;

export async function generateMetadata({ params }: PageProps<"/token/[address]">): Promise<Metadata> {
  const { address } = await params;
  if (!isValidAddress(network, address)) return { title: "Token not found" };
  try {
    const token = await loadToken(network, address);
    if (!token) return { title: "Token not found" };
    return {
      title: `${token.symbol} · ${token.name}`,
      description: `${token.name} (${token.symbol}) on Solana: price, liquidity, holders, chart and safety checks.`,
    };
  } catch {
    return { title: "Token" };
  }
}

export default async function TokenPage({ params }: PageProps<"/token/[address]">) {
  const { address } = await params;
  if (!isValidAddress(network, address)) notFound();

  // Fast, cached existence check before anything streams, so unknown tokens
  // get a real 404. Errors (e.g. rate limit) go to error.tsx.
  const token = await loadToken(network, address);
  if (!token) notFound();

  const now = await requestNow();

  return (
    <div className="grid gap-4 sm:gap-6 xl:grid-cols-[150px_minmax(0,1fr)] xl:gap-8">
      <aside className="hidden xl:block">
        <ReportIndex sections={SECTIONS} />
      </aside>

      <div className="min-w-0 space-y-5 sm:space-y-8">
        <section className="card min-w-0 p-3.75 sm:p-6" aria-label="Overview">
          <TokenHeader network={network} token={token} />
          <div className="mt-4 sm:mt-5">
            <Suspense fallback={<TokenVerdictSkeleton />}>
              <TokenVerdict network={network} token={token} now={now} />
            </Suspense>
          </div>
          <div className="mt-4 border-t border-border pt-4 sm:mt-6 sm:pt-6">
            <Suspense fallback={<StatsSkeleton />}>
              <TokenStats network={network} token={token} now={now} />
            </Suspense>
          </div>
        </section>

        <ReportSection id="summary" n={1} title="Summary" why="What this token is and what the data says, in plain English.">
          <Suspense fallback={<AiSummarySkeleton />}>
            <AiSummaryCard network={network} address={address} now={now} />
          </Suspense>
        </ReportSection>

        <ReportSection id="risk" n={2} title="Risk" why="Rule-based checks on who controls the token and how easy it is to exit.">
          <Suspense fallback={<SafetySkeleton />}>
            <TokenSafety network={network} address={address} now={now} />
          </Suspense>
        </ReportSection>

        <ReportSection id="price" n={3} title="Price" why="How the price moved, on the main pool.">
          <Suspense
            fallback={
              <Card title="Price chart">
                <Skeleton className="h-72 w-full rounded-xl opacity-60 sm:h-80" />
              </Card>
            }
          >
            <TokenChart network={network} address={address} />
          </Suspense>
        </ReportSection>

        <ReportSection id="trading" n={4} title="Trading" why="Whether buyers or sellers are in control, and who is trading big.">
          <Suspense fallback={<TokenTradingSkeleton />}>
            <TokenTrading network={network} address={address} now={now} />
          </Suspense>
        </ReportSection>

        <ReportSection id="holders" n={5} title="Holders" why="How concentrated the supply is: a few big wallets can move the price.">
          <Suspense fallback={<CardSkeleton title="Holders" lines={8} />}>
            <TokenHolders network={network} address={address} />
          </Suspense>
        </ReportSection>

        <ReportSection id="liquidity" n={6} title="Liquidity" why="Where it trades and how deep each pool is.">
          <Suspense fallback={<CardSkeleton title="Top pools" lines={6} />}>
            <TokenPools network={network} address={address} now={now} />
          </Suspense>
        </ReportSection>

        <p className="px-1 text-[11px] leading-relaxed text-subtle">
          Built from CoinGecko onchain data. The verdict and safety score are rule-based; the summary is written by Claude from the same
          numbers. Not financial advice.
        </p>
      </div>
    </div>
  );
}
