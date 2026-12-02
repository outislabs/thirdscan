import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { getTrendingPools, isRateLimitError, type PoolRow } from "@/lib/coingecko";
import type { NetworkId } from "@/lib/networks";
import { TrendingPoolsTable } from "./trending-pools-table";

async function load(network: NetworkId): Promise<{ pools: PoolRow[]; fetchedAt: number }> {
  const pools = await getTrendingPools(network);
  return { pools, fetchedAt: Date.now() };
}

/** Server component: fetches trending pools and renders the table or an error state. */
export async function TrendingPools({ network }: { network: NetworkId }) {
  // Render at request time (inside the page's Suspense boundary). CoinGecko
  // calls are still served from the data cache (30s TTL), so traffic doesn't
  // multiply API usage, and an outage only shows an error when nothing is
  // cached yet.
  await connection();
  let data: Awaited<ReturnType<typeof load>>;
  try {
    data = await load(network);
  } catch (err) {
    unstable_rethrow(err);
    const rateLimited = isRateLimitError(err);
    if (!rateLimited) console.error("[trending-pools]", err);
    return (
      <div role="alert" className="rounded-lg border border-border bg-surface p-6 text-sm">
        <p className="font-medium">{rateLimited ? "Rate limited by data provider" : "Couldn't load trending pools"}</p>
        <p className="mt-1 text-muted">
          {rateLimited
            ? `Too many requests to CoinGecko. Retrying automatically in ~${err.retryAfter}s.`
            : "The data provider didn't respond. This page retries automatically."}
        </p>
      </div>
    );
  }
  return <TrendingPoolsTable pools={data.pools} now={data.fetchedAt} />;
}
