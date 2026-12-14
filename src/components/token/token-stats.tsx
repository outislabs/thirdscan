import { unstable_rethrow } from "next/navigation";
import { Change } from "@/components/ui/change";
import { SectionError, Skeleton } from "@/components/ui/card";
import { describeError } from "@/lib/describe-error";
import { formatAge, formatUsdCompact } from "@/lib/format";
import type { NetworkId } from "@/lib/networks";
import { loadTokenPools, oldestPoolCreatedAt, pickMainPool, type TokenCore } from "@/lib/token-data";

function Stat({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="min-w-0 border-t border-border py-3 pr-3 sm:py-4 sm:pr-4">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="num mt-1 truncate text-lg font-light tracking-tight sm:mt-1.5 sm:text-xl">{children}</dd>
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
      <dl className="grid grid-cols-2 gap-x-4 sm:grid-cols-3 sm:gap-x-6">
        {/* Tiles with no data are left out rather than shown as "—". */}
        {token.volume24hUsd !== null && <Stat label="Volume 24h">{formatUsdCompact(token.volume24hUsd)}</Stat>}
        {main?.liquidityUsd != null && (
          <Stat label="Liquidity" hint={`Main pool · ${main.dex?.name ?? main.name}`}>
            {formatUsdCompact(main.liquidityUsd)}
          </Stat>
        )}
        {main?.priceChange.h1 != null && (
          <Stat label="Change 1h">
            <Change value={main.priceChange.h1} />
          </Stat>
        )}
        {token.marketCapUsd !== null && <Stat label="Market cap">{formatUsdCompact(token.marketCapUsd)}</Stat>}
        {token.fdvUsd !== null && <Stat label="FDV">{formatUsdCompact(token.fdvUsd)}</Stat>}
        {oldest && formatAge(oldest, now) !== "—" && (
          <Stat label="Pool age" hint="Oldest of the top pools">
            {formatAge(oldest, now)}
          </Stat>
        )}
      </dl>
      {poolsError && <SectionError {...poolsError} />}
    </div>
  );
}

export function StatsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3 sm:gap-x-6" aria-busy="true" aria-label="Loading market stats">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="space-y-2.5 border-t border-border py-3 sm:py-4">
          <Skeleton className="h-2.5 w-16" />
          <Skeleton className="h-5 w-24" />
        </div>
      ))}
    </div>
  );
}
