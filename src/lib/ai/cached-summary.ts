import "server-only";

import { unstable_cache } from "next/cache";
import type { NetworkId } from "@/lib/networks";
import { computeSafety } from "@/lib/safety";
import {
  loadSafetyInput,
  loadToken,
  loadTokenInfo,
  loadTokenPools,
  oldestPoolCreatedAt,
  pickMainPool,
} from "@/lib/token-data";
import { SUMMARY_MODEL } from "./client";
import { buildSummaryInput, type SummaryInput } from "./summary-input";
import { generateTokenSummary } from "./token-summary";

/** Each token's summary is reused for 20 minutes. */
export const SUMMARY_TTL_SECONDS = 20 * 60;

export interface TokenSummary {
  text: string;
  generatedAt: string;
  model: string;
}

/**
 * Assemble the summary input from the token page's own loaders. Those hit
 * the CoinGecko fetch cache the page just filled, so no extra API calls.
 */
async function assembleInput(network: NetworkId, address: string): Promise<SummaryInput> {
  const now = Date.now();
  const token = await loadToken(network, address);
  if (!token) throw new Error("Token not found");
  const [info, pools, safetyInput] = await Promise.all([
    loadTokenInfo(network, address).catch(() => null),
    loadTokenPools(network, address).catch(() => []),
    loadSafetyInput(network, address, now),
  ]);
  return buildSummaryInput({
    token,
    info,
    pools,
    mainPool: pickMainPool(pools, address),
    oldestPoolCreatedAt: oldestPoolCreatedAt(pools),
    safety: computeSafety(safetyInput),
    now,
  });
}

/**
 * Cached per (network, address) only: the cache key is the arguments, so the
 * input data must be built inside, not passed in. A throw is never cached,
 * so a failed generation is retried on the next page view. Nothing runs in
 * the background: generation happens only when a token page is rendered.
 */
const cachedSummary = unstable_cache(
  async (network: NetworkId, address: string): Promise<TokenSummary> => {
    const input = await assembleInput(network, address);
    const text = await generateTokenSummary(input);
    return { text, generatedAt: new Date().toISOString(), model: SUMMARY_MODEL };
  },
  ["token-summary-v2"],
  { revalidate: SUMMARY_TTL_SECONDS, tags: ["token-summary"] },
);

/** In-flight generations, so simultaneous opens of one token share one Claude call. */
const inflight = new Map<string, Promise<TokenSummary>>();

export function getTokenSummary(network: NetworkId, address: string): Promise<TokenSummary> {
  const key = `${network}:${address}`;
  const existing = inflight.get(key);
  if (existing) return existing;
  const p = cachedSummary(network, address).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
