import "server-only";

import { connection } from "next/server";
import { SIGNALS_CONFIG } from "@/lib/signals/config";
import { isMissingTable, SupabaseNotConfiguredError } from "@/lib/supabase/server";
import { topWallets, type WhaleRow } from "./rank";
import { largeTradesSince, walletTrades } from "./store";
import type { LargeTrade } from "./types";

const READ_TIMEOUT_MS = 6_000;
const DAY = 86_400_000;

export type LoadFailure = "not_configured" | "missing_table" | "unavailable";
export type Loaded<T> = { ok: true; data: T; now: number } | { ok: false; reason: LoadFailure };

/** What the whale pages say they cover: the runner's large-trade floor and pool count. */
export const WHALE_SCOPE = { minUsd: SIGNALS_CONFIG.whaleTrade.minUsd, pools: SIGNALS_CONFIG.scope.whalePools, everyMinutes: SIGNALS_CONFIG.schedule.fastMinutes };

function failure(err: unknown, what: string): { ok: false; reason: LoadFailure } {
  if (err instanceof SupabaseNotConfiguredError) return { ok: false, reason: "not_configured" };
  if (isMissingTable(err)) return { ok: false, reason: "missing_table" };
  console.error(`[whales] ${what} failed: ${err instanceof Error ? err.message : "unknown"}`);
  return { ok: false, reason: "unavailable" };
}

/** Top wallets by large-trade volume over the last 24 hours. Never throws. */
export async function loadWhales(): Promise<Loaded<{ rows: WhaleRow[]; trades: number; volumeUsd: number; wallets: number }>> {
  await connection();
  const now = Date.now();
  try {
    const trades = await largeTradesSince(now - DAY, { timeoutMs: READ_TIMEOUT_MS });
    const all = topWallets(trades, Number.MAX_SAFE_INTEGER);
    return {
      ok: true,
      now,
      data: { rows: all.slice(0, 50), trades: trades.length, volumeUsd: trades.reduce((s, t) => s + t.volumeUsd, 0), wallets: all.length },
    };
  } catch (err) {
    return failure(err, "24h load");
  }
}

/** Every large trade Thirdscan has kept for one wallet. Never throws. */
export async function loadWallet(wallet: string): Promise<Loaded<LargeTrade[]>> {
  await connection();
  try {
    return { ok: true, now: Date.now(), data: await walletTrades(wallet, { timeoutMs: READ_TIMEOUT_MS }) };
  } catch (err) {
    return failure(err, "wallet load");
  }
}
