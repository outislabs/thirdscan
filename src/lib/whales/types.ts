/** One large swap Thirdscan saw (client-safe shape). */
export interface LargeTrade {
  txHash: string;
  wallet: string;
  poolAddress: string;
  tokenAddress: string | null;
  tokenSymbol: string | null;
  tokenImage: string | null;
  dex: string | null;
  kind: "buy" | "sell";
  volumeUsd: number;
  /** ISO time. */
  tradedAt: string;
}

/** Large trades kept for the whale pages. */
export const LARGE_TRADES_DAYS = 7;
