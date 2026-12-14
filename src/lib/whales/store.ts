import "server-only";

import type { PoolRow, TradeRow } from "@/lib/coingecko/normalize";
import { isMissingTable, supabaseRest } from "@/lib/supabase/server";
import type { LargeTrade } from "./types";

/**
 * Large-trade storage in Supabase (supabase/migrations/*_large_trades.sql).
 * Writes come from the signal runner; reads from /whales and /wallet.
 */

const enc = encodeURIComponent;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

interface Row {
  tx_hash: string;
  wallet: string;
  pool_address: string;
  token_address: string | null;
  token_symbol: string | null;
  token_image: string | null;
  dex: string | null;
  kind: "buy" | "sell";
  volume_usd: number | string;
  traded_at: string;
}

const COLS = "tx_hash,wallet,pool_address,token_address,token_symbol,token_image,dex,kind,volume_usd,traded_at";

const fromRow = (r: Row): LargeTrade => ({
  txHash: r.tx_hash,
  wallet: r.wallet,
  poolAddress: r.pool_address,
  tokenAddress: r.token_address,
  tokenSymbol: r.token_symbol,
  tokenImage: r.token_image,
  dex: r.dex,
  kind: r.kind,
  volumeUsd: Number(r.volume_usd),
  tradedAt: r.traded_at,
});

/** Rows for one pool's large trades (anomalous ones and odd wallets left out). Pure. */
export function largeTradeRows(pool: PoolRow, trades: TradeRow[], minUsd: number): Row[] {
  const base = pool.baseToken;
  const image = base?.imageUrl && /^https:\/\/\S+$/.test(base.imageUrl) && base.imageUrl.length <= 500 ? base.imageUrl : null;
  return trades
    .filter((t) => !t.isAnomalous && t.volumeUsd >= minUsd && BASE58.test(t.wallet) && t.txHash)
    .map((t) => ({
      tx_hash: t.txHash,
      wallet: t.wallet,
      pool_address: pool.address,
      token_address: base?.address && BASE58.test(base.address) ? base.address : null,
      token_symbol: (base?.symbol || pool.name.split(" / ")[0] || "").slice(0, 40) || null,
      token_image: image,
      dex: pool.dex?.name.slice(0, 60) ?? null,
      kind: t.kind,
      volume_usd: Math.round(t.volumeUsd * 100) / 100,
      traded_at: new Date(t.timestamp).toISOString(),
    }));
}

/** Saves large trades (duplicates ignored). Never throws: the runner must not fail over this. */
export async function saveLargeTrades(rows: Row[]): Promise<number> {
  if (rows.length === 0) return 0;
  try {
    await supabaseRest<null>("large_trades?on_conflict=tx_hash", {
      method: "POST",
      body: rows,
      prefer: "resolution=ignore-duplicates,return=minimal",
    });
    return rows.length;
  } catch (err) {
    if (!isMissingTable(err)) console.warn(`[whales] saving large trades failed: ${err instanceof Error ? err.message : "unknown"}`);
    return 0;
  }
}

/** Deletes trades older than `before` (epoch ms). Never throws. */
export async function pruneLargeTrades(before: number): Promise<void> {
  try {
    await supabaseRest<null>(`large_trades?traded_at=lt.${enc(new Date(before).toISOString())}`, { method: "DELETE", prefer: "return=minimal" });
  } catch (err) {
    if (!isMissingTable(err)) console.warn("[whales] pruning large trades failed");
  }
}

/** Every large trade since `since` (epoch ms), newest first. */
export async function largeTradesSince(since: number, { timeoutMs }: { timeoutMs?: number } = {}): Promise<LargeTrade[]> {
  const rows = await supabaseRest<Row[]>(
    `large_trades?select=${COLS}&traded_at=gte.${enc(new Date(since).toISOString())}&order=traded_at.desc&limit=10000`,
    { timeoutMs },
  );
  return rows.map(fromRow);
}

/** One wallet's large trades, newest first. */
export async function walletTrades(wallet: string, { limit = 500, timeoutMs }: { limit?: number; timeoutMs?: number } = {}): Promise<LargeTrade[]> {
  const rows = await supabaseRest<Row[]>(`large_trades?select=${COLS}&wallet=eq.${enc(wallet)}&order=traded_at.desc&limit=${limit}`, { timeoutMs });
  return rows.map(fromRow);
}
