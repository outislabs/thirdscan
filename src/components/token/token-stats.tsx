import { unstable_rethrow } from "next/navigation";
import { Change } from "@/components/ui/change";
import { SectionError, Skeleton } from "@/components/ui/card";
import { describeError } from "@/lib/describe-error";
import { formatAge, formatUsdCompact } from "@/lib/format";
import type { NetworkId } from "@/lib/networks";
import { loadTokenPools, oldestPoolCreatedAt, pickMainPool, type TokenCore } from "@/lib/token-data";

function Stat({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="panel min-w-0 px-4 py-3.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="num mt-1.5 truncate text-xl font-light tracking-tight">{children}</dd>
      {hint && <p className="mt-0.5 truncate text-[11px] text-subtle">{hint}</p>}
    </div>
  );
}

export async function TokenStats({ network, token, now }: { network: NetworkId; token: TokenCore; now: number }) {
  let pools: Awaited<ReturnType<typeof loadTokenPools>> | null = null;
  let poolsError: ReturnType<typeof describeError> | null = null;
  try {
    pools = await loadTokenPools(network, token.address);
  } catch (err) {
    unstable_rethrow(err);
    poolsError = describeError(err, "Pool data");
  }
  const main = pools ? pickMainPool(pools, token.address) : null;
  const oldest = pools ? oldestPoolCreatedAt(pools) : null;

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Volume 24h">{formatUsdCompact(token.volume24hUsd)}</Stat>
        <Stat label="Liquidity" hint={main ? `Main pool · ${main.dex?.name ?? main.name}` : undefined}>
          {formatUsdCompact(main?.liquidityUsd ?? null)}
        </Stat>
        <Stat label="Change 1h">
          <Change value={main?.priceChange.h1 ?? null} />
        </Stat>
        <Stat label="Market cap">{formatUsdCompact(token.marketCapUsd)}</Stat>
        <Stat label="FDV">{formatUsdCompact(token.fdvUsd)}</Stat>
        <Stat label="Pool age" hint="Oldest of the top pools">
          {formatAge(oldest, now)}
        </Stat>
      </dl>
      {poolsError && <SectionError {...poolsError} />}
    </div>
  );
}

export function StatsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-busy="true" aria-label="Loading market stats">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="panel space-y-2.5 px-4 py-4">
          <Skeleton className="h-2.5 w-16" />
          <Skeleton className="h-5 w-24" />
        </div>
      ))}
    </div>
  );
}
