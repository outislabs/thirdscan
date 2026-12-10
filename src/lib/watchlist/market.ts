import "server-only";
import { unstable_rethrow } from "next/navigation";
import { getTokens } from "@/lib/coingecko";
import { tokenSafety } from "@/lib/query/execute";
import type { WatchlistItem } from "@/lib/user-data/validate";
import { watchlistRows, type WatchlistRow } from "./rows";

/** Safety scores for the first this-many tokens (each cached 1 hour, 3 CoinGecko calls when cold). */
export const WATCHLIST_SAFETY_MAX = 25;
/** Scores not ready by then show "—" this time and are cached for the next visit. */
const SAFETY_WAIT_MS = 6_000;
const MARKET_TTL_SECONDS = 60;

/**
 * Live data for a watchlist: `/tokens/multi?include=top_pools` (30 tokens a
 * call, cached a minute, shared by every user watching the same set) plus
 * cached safety scores. Missing data stays null; it never fails the list.
 */
export async function loadWatchlistRows(items: WatchlistItem[]): Promise<WatchlistRow[]> {
  if (items.length === 0) return [];
  const sorted = [...new Set(items.map((i) => i.address))].sort();
  const chunks: string[][] = [];
  for (let i = 0; i < sorted.length; i += 30) chunks.push(sorted.slice(i, i + 30));

  const wait = <T,>(p: Promise<T>) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), SAFETY_WAIT_MS))]);
  const [markets, scores] = await Promise.all([
    Promise.allSettled(chunks.map((c) => getTokens("solana", c, { revalidate: MARKET_TTL_SECONDS, includeTopPools: true }))),
    Promise.allSettled(items.slice(0, WATCHLIST_SAFETY_MAX).map((i) => wait(tokenSafety(i.address)).then((s) => [i.address, s] as const))),
  ]);

  const responses = [];
  for (const m of markets) {
    if (m.status === "fulfilled") responses.push(m.value);
    else unstable_rethrow(m.reason);
  }
  const safety = new Map<string, { score: number | null; rating: string }>();
  for (const s of scores) {
    if (s.status === "fulfilled" && s.value[1]) safety.set(s.value[0], s.value[1]);
    else if (s.status === "rejected") unstable_rethrow(s.reason);
  }
  return watchlistRows(items, responses, safety);
}
