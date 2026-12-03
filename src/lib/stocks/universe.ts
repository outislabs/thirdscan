import type { RwaAssetType, RwaIssuer, RwaListItem } from "@/lib/coingecko/types";

/**
 * Which tokens are tokenized US stocks/ETFs on a chain, and which ticker each
 * one tracks. Pure: the caller fetches the issuer and RWA lists.
 *
 * CoinGecko links issuers to tokens but not tokens to their underlying RWA,
 * so the ticker comes from the token symbol: issuers append a fixed suffix
 * ("aaplx" for xStocks, "aaplon" for Ondo; Backpack and Securitize use the
 * bare ticker). Token names are too loose to require a match ("SP500
 * xStock" tracks SPY, "Gold xStock" tracks GLD), so names only break ties
 * when two RWAs share a ticker. A wrong pairing would show up as a huge
 * premium, which the radar flags as "check ratio" rather than a real gap.
 */

export interface StockIssuer {
  /** CoinGecko RWA issuer ID. */
  id: string;
  /** Short display name. */
  name: string;
  /** Lowercase suffix the issuer appends to the ticker ("" = bare ticker). */
  suffix: string;
}

export const STOCK_ISSUERS: readonly StockIssuer[] = [
  { id: "xstocks-ecosystem", name: "xStocks", suffix: "x" },
  { id: "ondo-tokenized-assets", name: "Ondo", suffix: "on" },
  { id: "backpack-securities-ecosystem", name: "Backpack", suffix: "" },
  { id: "securitize-ecosystem", name: "Securitize", suffix: "" },
];

export type StockAssetType = Exclude<RwaAssetType, "commodity">;

export interface StockToken {
  address: string;
  /** CoinGecko coin ID of the token. */
  coinId: string;
  /** Token symbol as issued, e.g. "AAPLx". */
  symbol: string;
  name: string;
  /** Underlying ticker, uppercase, e.g. "AAPL", "BRK.B". */
  ticker: string;
  /** Underlying asset name, e.g. "Apple". */
  assetName: string;
  assetType: StockAssetType;
  issuer: { id: string; name: string };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Strip the issuer suffix from a token symbol; null if it doesn't fit the pattern. */
export function tickerCandidate(symbol: string, suffix: string): string | null {
  const s = symbol.trim().toLowerCase();
  if (!suffix) return s || null;
  if (!s.endsWith(suffix) || s.length <= suffix.length) return null;
  return s.slice(0, -suffix.length);
}

/** Does the token's name agree with an RWA? Used to pick between RWAs sharing a ticker. */
export function namesAgree(tokenName: string, rwa: Pick<RwaListItem, "name" | "symbol">): boolean {
  const assetPrefix = norm(rwa.name).slice(0, 5);
  if (assetPrefix && norm(tokenName).includes(assetPrefix)) return true;
  // Names like "AMD xStock" use the ticker instead of the company name.
  return new RegExp(`(^|[^a-z0-9])${escapeRe(rwa.symbol.toLowerCase())}([^a-z0-9]|$)`).test(
    tokenName.toLowerCase(),
  );
}

const isPreIpo = (r: RwaListItem) => /pre-?ipo/i.test(r.id) || /pre-?ipo/i.test(r.name);

export function buildStockUniverse(
  issuers: { config: StockIssuer; data: RwaIssuer }[],
  rwaList: RwaListItem[],
  platformId: string,
): StockToken[] {
  const bySymbol = new Map<string, RwaListItem[]>();
  for (const r of rwaList) {
    if (r.asset_type === "commodity" || isPreIpo(r)) continue;
    const key = r.symbol.toLowerCase();
    bySymbol.set(key, [...(bySymbol.get(key) ?? []), r]);
  }

  const out = new Map<string, StockToken>();
  for (const { config, data } of issuers) {
    for (const t of data.tokens ?? []) {
      const address = t.platforms?.[platformId];
      if (!address || out.has(address)) continue;
      const base = tickerCandidate(t.symbol, config.suffix);
      if (!base) continue;
      const candidates = bySymbol.get(base) ?? [];
      const rwa =
        candidates.length > 1 ? candidates.find((r) => namesAgree(t.name, r)) : candidates[0];
      if (!rwa) continue;
      out.set(address, {
        address,
        coinId: t.id,
        symbol: t.symbol,
        name: t.name,
        ticker: rwa.symbol.toUpperCase(),
        assetName: rwa.name,
        assetType: rwa.asset_type as StockAssetType,
        issuer: { id: config.id, name: config.name },
      });
    }
  }
  return [...out.values()];
}
