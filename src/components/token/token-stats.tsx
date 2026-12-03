import { unstable_rethrow } from "next/navigation";
import { Change } from "@/components/ui/change";
import { SectionError } from "@/components/ui/card";
import { describeError } from "@/lib/describe-error";
import { formatAge, formatPrice, formatUsdCompact } from "@/lib/format";
import type { NetworkId } from "@/lib/networks";
import { loadTokenPools, oldestPoolCreatedAt, pickMainPool, type TokenCore } from "@/lib/token-data";

function Stat({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-4 py-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 text-lg font-medium tabular-nums">{children}</dd>
      {hint && <p className="mt-0.5 text-[11px] text-subtle">{hint}</p>}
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
    <div className="space-y-2">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Stat label="Price">
          <span className="font-mono">{formatPrice(token.priceUsd)}</span>
        </Stat>
        <Stat label="Change 1h / 24h">
          <span className="text-base">
            <Change value={main?.priceChange.h1 ?? null} /> <span className="text-subtle">/</span>{" "}
            <Change value={main?.priceChange.h24 ?? null} />
          </span>
        </Stat>
        <Stat label="Volume 24h">{formatUsdCompact(token.volume24hUsd)}</Stat>
        <Stat label="Liquidity" hint={main ? `Main pool · ${main.dex?.name ?? main.name}` : undefined}>
          {formatUsdCompact(main?.liquidityUsd ?? null)}
        </Stat>
        <Stat label="FDV / Market cap">
          <span className="text-base">
            {formatUsdCompact(token.fdvUsd)} <span className="text-subtle">/</span> {formatUsdCompact(token.marketCapUsd)}
          </span>
        </Stat>
        <Stat label="Pool age" hint="Oldest of the top pools">
          {formatAge(oldest, now)}
        </Stat>
      </dl>
      {poolsError && <SectionError {...poolsError} />}
    </div>
  );
}
