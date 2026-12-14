import type { LargeTrade } from "./types";

export interface WalletToken {
  address: string | null;
  symbol: string | null;
  image: string | null;
}

/** One wallet's large trades over a window, summed. */
export interface WhaleRow {
  wallet: string;
  trades: number;
  volumeUsd: number;
  buyUsd: number;
  sellUsd: number;
  /** Distinct tokens, by the volume the wallet traded in each (largest first). */
  tokens: WalletToken[];
  /** ISO time of the newest trade. */
  lastAt: string;
}

/**
 * Wallets ranked by large-trade volume (ties: more trades, then newest).
 * Pure: the caller passes the trades of the window it wants.
 */
export function topWallets(trades: LargeTrade[], limit = 50): WhaleRow[] {
  const by = new Map<string, WhaleRow & { tokenVolume: Map<string, { token: WalletToken; usd: number }> }>();
  for (const t of trades) {
    let w = by.get(t.wallet);
    if (!w) {
      w = { wallet: t.wallet, trades: 0, volumeUsd: 0, buyUsd: 0, sellUsd: 0, tokens: [], lastAt: t.tradedAt, tokenVolume: new Map() };
      by.set(t.wallet, w);
    }
    w.trades++;
    w.volumeUsd += t.volumeUsd;
    if (t.kind === "buy") w.buyUsd += t.volumeUsd;
    else w.sellUsd += t.volumeUsd;
    if (Date.parse(t.tradedAt) > Date.parse(w.lastAt)) w.lastAt = t.tradedAt;
    const key = t.tokenAddress ?? t.poolAddress;
    const tv = w.tokenVolume.get(key) ?? { token: { address: t.tokenAddress, symbol: t.tokenSymbol, image: t.tokenImage }, usd: 0 };
    tv.usd += t.volumeUsd;
    w.tokenVolume.set(key, tv);
  }
  return [...by.values()]
    .map(({ tokenVolume, ...w }) => ({ ...w, tokens: [...tokenVolume.values()].sort((a, b) => b.usd - a.usd).map((x) => x.token) }))
    .sort((a, b) => b.volumeUsd - a.volumeUsd || b.trades - a.trades || Date.parse(b.lastAt) - Date.parse(a.lastAt))
    .slice(0, limit);
}

/** Buy share of a wallet's large-trade volume, 0-100 (null without volume). */
export function buySharePct(w: Pick<WhaleRow, "buyUsd" | "volumeUsd">): number | null {
  return w.volumeUsd > 0 ? (w.buyUsd / w.volumeUsd) * 100 : null;
}
