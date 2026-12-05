import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AiSummaryCard, AiSummarySkeleton } from "@/components/token/ai-summary-card";
import { TokenChart } from "@/components/token/token-chart";
import { TokenHeader } from "@/components/token/token-header";
import { TokenHolders } from "@/components/token/token-holders";
import { TokenPools } from "@/components/token/token-pools";
import { SafetySkeleton, TokenSafety } from "@/components/token/token-safety";
import { StatsSkeleton, TokenStats } from "@/components/token/token-stats";
import { Card, CardSkeleton, Skeleton } from "@/components/ui/card";
import { DEFAULT_NETWORK, isValidAddress } from "@/lib/networks";
import { loadToken, requestNow } from "@/lib/token-data";

const network = DEFAULT_NETWORK;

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
    // Mobile order: header, safety, AI, chart, pools, holders (columns become `contents`).
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="contents lg:col-span-2 lg:block lg:min-w-0 lg:space-y-5">
        <section className="card order-1 min-w-0 p-5 sm:p-6">
          <TokenHeader network={network} token={token} />
          <div className="mt-6 border-t border-border pt-6">
            <Suspense fallback={<StatsSkeleton />}>
              <TokenStats network={network} token={token} now={now} />
            </Suspense>
          </div>
        </section>
        <div className="order-4 min-w-0">
          <Suspense
            fallback={
              <Card title="Price chart">
                <Skeleton className="h-72 w-full rounded-xl opacity-60 sm:h-80" />
              </Card>
            }
          >
            <TokenChart network={network} address={address} />
          </Suspense>
        </div>
        <div className="order-5 min-w-0">
          <Suspense fallback={<CardSkeleton title="Top pools" lines={6} />}>
            <TokenPools network={network} address={address} now={now} />
          </Suspense>
        </div>
      </div>
      <aside className="contents lg:block lg:min-w-0 lg:space-y-5">
        <div className="order-2 min-w-0">
          <Suspense fallback={<SafetySkeleton />}>
            <TokenSafety network={network} address={address} now={now} />
          </Suspense>
        </div>
        <div className="order-3 min-w-0">
          <Suspense fallback={<AiSummarySkeleton />}>
            <AiSummaryCard network={network} address={address} now={now} />
          </Suspense>
        </div>
        <div className="order-6 min-w-0">
          <Suspense fallback={<CardSkeleton title="Holders" lines={8} />}>
            <TokenHolders network={network} address={address} />
          </Suspense>
        </div>
      </aside>
    </div>
  );
}
