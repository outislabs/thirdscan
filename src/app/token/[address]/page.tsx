import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AiSummaryCard, AiSummarySkeleton } from "@/components/token/ai-summary-card";
import { TokenChart } from "@/components/token/token-chart";
import { TokenHeader } from "@/components/token/token-header";
import { TokenHolders } from "@/components/token/token-holders";
import { TokenPools } from "@/components/token/token-pools";
import { TokenSafety } from "@/components/token/token-safety";
import { TokenStats } from "@/components/token/token-stats";
import { CardSkeleton, Skeleton } from "@/components/ui/card";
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

function StatsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-busy="true" aria-label="Loading market stats">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-[74px] rounded-lg" />
      ))}
    </div>
  );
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
    <div className="space-y-6">
      <TokenHeader network={network} token={token} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Suspense fallback={<StatsSkeleton />}>
            <TokenStats network={network} token={token} now={now} />
          </Suspense>
          <Suspense fallback={<CardSkeleton title="Price" lines={8} />}>
            <TokenChart network={network} address={address} />
          </Suspense>
          <Suspense fallback={<CardSkeleton title="Top pools" lines={6} />}>
            <TokenPools network={network} address={address} now={now} />
          </Suspense>
        </div>
        <aside className="min-w-0 space-y-4">
          <Suspense fallback={<AiSummarySkeleton />}>
            <AiSummaryCard network={network} address={address} now={now} />
          </Suspense>
          <Suspense fallback={<CardSkeleton title="Safety score" lines={7} />}>
            <TokenSafety network={network} address={address} now={now} />
          </Suspense>
          <Suspense fallback={<CardSkeleton title="Holders" lines={8} />}>
            <TokenHolders network={network} address={address} />
          </Suspense>
        </aside>
      </div>
    </div>
  );
}
