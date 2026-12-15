import { unstable_rethrow } from "next/navigation";
import { Card, SectionError } from "@/components/ui/card";
import { Change } from "@/components/ui/change";
import { describeError } from "@/lib/describe-error";
import { formatAge, formatPrice, formatUsdCompact } from "@/lib/format";
import { NETWORKS, type NetworkId } from "@/lib/networks";
import { isLookalikePool } from "@/lib/query/rank";
import { loadTokenPools } from "@/lib/token-data";

const th = "px-2 pb-3 font-normal whitespace-nowrap sm:px-3 first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6";
const td = "px-2 py-3.5 whitespace-nowrap sm:px-3 first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6";

export async function TokenPools({ network, address, now }: { network: NetworkId; address: string; now: number }) {
  let pools;
  let hidden = 0;
  try {
    // Same noise filters as the query engine: lookalike pools with made-up reserves stay out.
    const all = await loadTokenPools(network, address);
    const real = all.filter((p) => !isLookalikePool(p, now));
    hidden = all.length - real.length;
    pools = real.slice(0, 10);
  } catch (err) {
    unstable_rethrow(err);
    return (
      <Card title="Top pools">
        <SectionError {...describeError(err, "Pools")} />
      </Card>
    );
  }

  return (
    <section className="card overflow-hidden pt-5 sm:pt-6">
      <h2 className="mb-3 px-5 text-[15px] font-medium tracking-tight sm:px-6">Top pools</h2>
      {pools.length === 0 ? (
        <p className="px-6 pb-6 text-sm text-muted">{hidden > 0 ? "No pools with real two-way trading." : "No pools found."}</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs text-subtle">
              <tr>
                <th className={th}>Pair</th>
                <th className={`${th} hidden sm:table-cell`}>DEX</th>
                <th className={`${th} hidden text-right sm:table-cell`}>Price</th>
                <th className={`${th} text-right`}>24h</th>
                <th className={`${th} hidden text-right sm:table-cell`}>Volume 24h</th>
                <th className={`${th} text-right`}>Liquidity</th>
                <th className={`${th} hidden text-right md:table-cell`}>Age</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pools.map((p) => {
                // Price/change are for this token: pool APIs report the base side,
                // so use the quote price (and no % change) when it's the quote token.
                const isQuote = p.quoteToken?.address === address && p.baseToken?.address !== address;
                const price = isQuote ? p.quotePriceUsd : p.priceUsd;
                const change = isQuote ? null : p.priceChange.h24;
                return (
                <tr key={p.id} className="transition-colors hover:bg-white/[0.025]">
                  <td className={`${td} max-w-36 truncate font-medium sm:max-w-64`}>
                    <a
                      href={`https://www.geckoterminal.com/${NETWORKS[network].onchainId}/pools/${p.address}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-accent"
                    >
                      {p.name}
                    </a>
                  </td>
                  <td className={`${td} hidden sm:table-cell`}>
                    {p.dex?.name ? (
                      <span className="rounded-lg border border-border bg-surface-2/60 px-2 py-1 text-xs text-muted">{p.dex.name}</span>
                    ) : (
                      <span className="text-subtle">—</span>
                    )}
                  </td>
                  <td className={`${td} num hidden text-right sm:table-cell`}>{formatPrice(price)}</td>
                  <td className={`${td} text-right`}>
                    <Change value={change} />
                  </td>
                  <td className={`${td} num hidden text-right sm:table-cell`}>{formatUsdCompact(p.volume24hUsd)}</td>
                  <td className={`${td} num text-right`}>{formatUsdCompact(p.liquidityUsd)}</td>
                  <td className={`${td} num hidden text-right text-muted md:table-cell`}>{formatAge(p.createdAt, now)}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {hidden > 0 && (
        <p className="border-t border-border px-5 py-3 text-xs text-subtle sm:px-6">
          {hidden} lookalike {hidden === 1 ? "pool" : "pools"} hidden: liquidity near the token&apos;s whole value, almost no trading or sells, or over $1M in a pool under a day old.
        </p>
      )}
    </section>
  );
}
