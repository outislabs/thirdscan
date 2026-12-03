import "server-only";

import { getRwaIssuer, getRwaList } from "@/lib/coingecko";
import { getNetwork, type NetworkId } from "@/lib/networks";
import { buildStockUniverse, STOCK_ISSUERS, type StockToken } from "./universe";

/**
 * Tokenized US stocks/ETFs on a network. Five CoinGecko calls (the RWA list
 * and one per issuer), each cached for an hour. An issuer that fails is
 * skipped so one bad response doesn't empty the radar; if all fail, throws.
 */
export async function loadStockUniverse(network: NetworkId): Promise<StockToken[]> {
  const { assetPlatformId } = getNetwork(network);
  const [rwaList, ...issuerResults] = await Promise.all([
    getRwaList(),
    ...STOCK_ISSUERS.map((config) =>
      getRwaIssuer(config.id).then(
        (data) => ({ ok: true as const, config, data }),
        (error: unknown) => ({ ok: false as const, config, error }),
      ),
    ),
  ]);
  const ok = issuerResults.filter((r) => r.ok);
  if (ok.length === 0) {
    const first = issuerResults[0];
    throw first && !first.ok ? first.error : new Error("No stock issuers available");
  }
  for (const r of issuerResults) {
    if (!r.ok) console.error(`[stocks] issuer ${r.config.id} unavailable:`, (r.error as Error)?.name);
  }
  return buildStockUniverse(ok, rwaList, assetPlatformId);
}
