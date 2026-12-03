import { unstable_rethrow } from "next/navigation";
import { Card, SectionError } from "@/components/ui/card";
import { Change } from "@/components/ui/change";
import { describeError } from "@/lib/describe-error";
import { formatAge, formatPrice, formatUsdCompact } from "@/lib/format";
import { NETWORKS, type NetworkId } from "@/lib/networks";
import { loadTokenPools } from "@/lib/token-data";

const th = "px-2 py-2.5 font-medium whitespace-nowrap sm:px-3";
const td = "px-2 py-2.5 whitespace-nowrap tabular-nums sm:px-3";

export async function TokenPools({ network, address, now }: { network: NetworkId; address: string; now: number }) {
  let pools;
  try {
    pools = (await loadTokenPools(network, address)).slice(0, 10);
  } catch (err) {
    unstable_rethrow(err);
    return (
      <Card title="Top pools">
        <SectionError {...describeError(err, "Pools")} />
      </Card>
    );
  }

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-surface">
      <h2 className="border-b border-border px-4 py-3 text-sm font-medium">Top pools</h2>
      {pools.length === 0 ? (
        <p className="p-4 text-sm text-muted">No pools found.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs text-muted">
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
                <tr key={p.id} className="hover:bg-surface-2">
                  <td className={`${td} max-w-36 truncate font-medium sm:max-w-none`}>
                    <a
                      href={`https://www.geckoterminal.com/${NETWORKS[network].onchainId}/pools/${p.address}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-accent"
                    >
                      {p.name}
                    </a>
                  </td>
                  <td className={`${td} hidden text-muted sm:table-cell`}>{p.dex?.name ?? "—"}</td>
                  <td className={`${td} hidden text-right font-mono sm:table-cell`}>{formatPrice(price)}</td>
                  <td className={`${td} text-right`}>
                    <Change value={change} />
                  </td>
                  <td className={`${td} hidden text-right sm:table-cell`}>{formatUsdCompact(p.volume24hUsd)}</td>
                  <td className={`${td} text-right`}>{formatUsdCompact(p.liquidityUsd)}</td>
                  <td className={`${td} hidden text-right text-muted md:table-cell`}>{formatAge(p.createdAt, now)}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
