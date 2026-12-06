import type { PoolRow } from "@/lib/coingecko/normalize";
import { duration, makeSignal, multiple, pctSigned, severityFor, tokenLink, usdShort } from "../build";
import { SIGNALS_CONFIG } from "../config";
import type { Signal, SignalSubject } from "../types";

/**
 * Pool detectors: volume spike, buy/sell pressure, new pool, liquidity pulled.
 * Pure: they read normalized pools (and earlier readings) and return signals.
 */

/** Optional context that makes the detail line richer, e.g. safety scores by token address. */
export interface PoolContext {
  safetyByToken?: Map<string, number>;
}

const HOUR = 3_600_000;

function poolSubject(p: PoolRow, id = p.address): SignalSubject {
  return {
    kind: "pool",
    id,
    label: p.baseToken?.symbol || p.name.split(" / ")[0] || p.name,
    tokenAddress: p.baseToken?.address ?? null,
    imageUrl: p.baseToken?.imageUrl ?? null,
  };
}

const poolLink = (p: PoolRow) => (p.baseToken ? tokenLink(p.baseToken.address) : "/tokens");

/** "Raydium · $4.1M liquidity · safety 71" */
function poolDetail(p: PoolRow, ctx: PoolContext, lead: string[] = []): string {
  const parts = [...lead];
  if (p.dex) parts.push(p.dex.name);
  if (p.liquidityUsd !== null) parts.push(`${usdShort(p.liquidityUsd)} liquidity`);
  const safety = p.baseToken ? ctx.safetyByToken?.get(p.baseToken.address) : undefined;
  if (safety !== undefined) parts.push(`safety ${safety}`);
  return parts.join(" · ");
}

/** Hours since the pool was created; 24 when unknown (treated as an established pool). */
function ageHours(p: PoolRow, now: number): number {
  const t = p.createdAt ? Date.parse(p.createdAt) : NaN;
  return Number.isFinite(t) ? Math.max(0, (now - t) / HOUR) : 24;
}

/**
 * 1h volume vs the pool's average hour before it. The baseline excludes the
 * current hour and only counts hours the pool existed (up to 23), so young
 * pools aren't flattered by a 24h average they never had.
 */
export function detectVolumeSpikes(pools: PoolRow[], now: number, ctx: PoolContext = {}): Signal[] {
  const c = SIGNALS_CONFIG.volumeSpike;
  const out: Signal[] = [];
  for (const p of pools) {
    const h1 = p.volume1hUsd;
    const h24 = p.volume24hUsd;
    if (h1 === null || h24 === null || h1 < c.minH1VolumeUsd) continue;
    const priorHours = Math.min(ageHours(p, now), 24) - 1;
    if (priorHours < c.minPriorHours) continue;
    const priorAvg = (h24 - h1) / priorHours;
    if (!(priorAvg > 0)) continue;
    const ratio = h1 / priorAvg;
    const severity = severityFor(ratio, c.severity);
    if (!severity) continue;
    const move = p.priceChange.h1;
    out.push(
      makeSignal(
        {
          type: "volume_spike",
          severity,
          direction: null,
          subject: poolSubject(p),
          text: `1h volume ${multiple(ratio)} its hourly average`,
          detail: poolDetail(p, ctx, [
            `${usdShort(h1)} in the last hour`,
            ...(move !== null ? [`price ${pctSigned(move)}`] : []),
          ]),
          metric: { label: "vs average hour", value: ratio, display: multiple(ratio), tone: "accent" },
          link: poolLink(p),
        },
        now,
      ),
    );
  }
  return out;
}

/** 1h imbalance between unique buying and selling wallets. */
export function detectPressure(pools: PoolRow[], now: number, ctx: PoolContext = {}): Signal[] {
  const c = SIGNALS_CONFIG.pressure;
  const out: Signal[] = [];
  for (const p of pools) {
    const tx = p.txns1h;
    if (!tx || p.volume1hUsd === null) continue;
    const wallets = tx.buyers + tx.sellers;
    if (tx.buys + tx.sells < c.minH1Trades || p.volume1hUsd < c.minH1VolumeUsd || wallets < c.minWallets) continue;
    const buyShare = tx.buyers / wallets;
    const buying = buyShare >= 0.5;
    const dominant = buying ? buyShare : 1 - buyShare;
    const severity = severityFor(dominant, c.severity);
    if (!severity) continue;
    const [major, minor] = buying ? [tx.buyers, tx.sellers] : [tx.sellers, tx.buyers];
    const [majorWord, minorWord] = buying ? ["buyers", "sellers"] : ["sellers", "buyers"];
    const text =
      minor === 0
        ? `${major.toLocaleString("en-US")} wallets ${buying ? "bought" : "sold"} and none ${buying ? "sold" : "bought"} in the last hour`
        : `${majorWord} outnumber ${minorWord} ${(major / minor).toFixed(1)} to 1 in the last hour`;
    out.push(
      makeSignal(
        {
          type: "pressure",
          severity,
          direction: buying ? "up" : "down",
          // Buy and sell pressure on one pool are separate stories.
          subject: poolSubject(p, `${p.address}:${buying ? "buy" : "sell"}`),
          text,
          detail: poolDetail(p, ctx, [
            `${tx.buyers.toLocaleString("en-US")} ${tx.buyers === 1 ? "buyer" : "buyers"} vs ${tx.sellers.toLocaleString("en-US")} ${tx.sellers === 1 ? "seller" : "sellers"}`,
            `${usdShort(p.volume1hUsd)} 1h volume`,
          ]),
          metric: {
            label: buying ? "buyers" : "sellers",
            value: dominant,
            display: `${Math.round(dominant * 100)}% ${buying ? "buy" : "sell"}`,
            tone: buying ? "up" : "down",
          },
          link: poolLink(p),
        },
        now,
      ),
    );
  }
  return out;
}

/** Invisible or filler characters used to dress a symbol up as another (e.g. "XAUT" + U+3164). */
const INVISIBLE = /[\u115F\u1160\u200B-\u200F\u2060-\u2064\u3164\uFE0F\uFEFF\uFFA0]/;

/** Why a fresh pool isn't a real launch, or null when it passes. */
export function fakeLaunchReason(p: PoolRow): string | null {
  const c = SIGNALS_CONFIG.newPool;
  const liq = p.liquidityUsd ?? 0;
  const fdv = p.fdvUsd ?? p.marketCapUsd;
  if (fdv !== null && fdv > 0 ? liq > fdv * c.maxLiquidityToFdv : liq > c.maxLiquidityUsd) return "liquidity exceeds what the token is worth";
  const tx = p.txns1h;
  if ((tx?.buys ?? 0) + (tx?.sells ?? 0) < c.minH1Trades) return "barely traded";
  if ((tx?.sellers ?? 0) < c.minUniqueSellers) return "no one has sold";
  if ((p.volume1hUsd ?? 0) < liq * c.minVolumeToLiquidity) return "volume tiny next to stated liquidity";
  const symbol = p.baseToken?.symbol ?? "";
  if (INVISIBLE.test(symbol)) return "symbol hides invisible characters";
  if ((c.impersonatedSymbols as readonly string[]).includes(symbol.toUpperCase())) return "uses a major coin's symbol";
  return null;
}

/**
 * Pools created in the last hour with real liquidity and real two-way
 * trading. Fake-liquidity pools are common on fresh Solana pairs: a whole
 * supply parked in a pool at a made-up price, or a CLMM position nobody
 * trades against. They show no sellers and almost no volume next to their
 * stated liquidity, so those are dropped (see fakeLaunchReason).
 *
 * Copycat launches (several new pools with one symbol) become one signal,
 * for the busiest pool, noting the others.
 */
export function detectNewPools(pools: PoolRow[], now: number): Signal[] {
  const c = SIGNALS_CONFIG.newPool;
  const real = pools.filter((p) => {
    const created = p.createdAt ? Date.parse(p.createdAt) : NaN;
    const age = now - created;
    return (
      p.liquidityUsd !== null &&
      p.liquidityUsd >= c.minLiquidityUsd &&
      Number.isFinite(created) &&
      age >= 0 &&
      age <= c.maxAgeMinutes * 60_000 &&
      fakeLaunchReason(p) === null
    );
  });

  const bySymbol = new Map<string, PoolRow[]>();
  for (const p of real) {
    const sym = (p.baseToken?.symbol || p.name).toUpperCase();
    bySymbol.set(sym, [...(bySymbol.get(sym) ?? []), p]);
  }

  const out: Signal[] = [];
  for (const [sym, group] of bySymbol) {
    const p = [...group].sort((a, b) => (b.volume1hUsd ?? 0) - (a.volume1hUsd ?? 0))[0];
    const liq = p.liquidityUsd!;
    const severity = severityFor(liq, c.severity);
    if (!severity) continue;
    const ageMs = now - Date.parse(p.createdAt!);
    const trades = (p.txns1h?.buys ?? 0) + (p.txns1h?.sells ?? 0);
    const others = group.length - 1;
    out.push(
      makeSignal(
        {
          type: "new_pool",
          severity,
          direction: null,
          // One launch story per symbol: copycats don't each get their own.
          subject: { ...poolSubject(p), id: `symbol:${sym}` },
          text: `launched with ${usdShort(liq)} liquidity`,
          detail: [
            p.dex?.name,
            `${duration(ageMs)} ago`,
            `${trades.toLocaleString("en-US")} trades, ${usdShort(p.volume1hUsd ?? 0)} volume so far`,
            ...(others > 0 ? [`${others} more new ${others === 1 ? "pool" : "pools"} named ${p.baseToken?.symbol || sym}`] : []),
          ]
            .filter(Boolean)
            .join(" · "),
          metric: { label: "liquidity", value: liq, display: usdShort(liq), tone: "neutral" },
          link: poolLink(p),
        },
        now,
      ),
    );
  }
  return out;
}

/** A pool's liquidity and prices at one moment, saved to compare against later. */
export interface PoolReading {
  poolAddress: string;
  liquidityUsd: number;
  basePriceUsd: number | null;
  quotePriceUsd: number | null;
  /** Epoch ms. */
  readAt: number;
}

export function poolReadings(pools: PoolRow[], now: number): PoolReading[] {
  return pools
    .filter((p) => p.liquidityUsd !== null)
    .map((p) => ({
      poolAddress: p.address,
      liquidityUsd: p.liquidityUsd!,
      basePriceUsd: p.priceUsd,
      quotePriceUsd: p.quotePriceUsd,
      readAt: now,
    }));
}

const positive = (n: number | null): n is number => n !== null && Number.isFinite(n) && n > 0;

/**
 * Liquidity removed, not just repriced. A pool's USD liquidity moves with its
 * prices: for a constant-product pool it scales with sqrt(base price × quote
 * price), so a 50% dump alone cuts it ~29%. We compare today's liquidity with
 * the earlier reading scaled by that factor, and require both the raw and the
 * price-adjusted drop to clear the trigger.
 */
export function detectLiquidityPulled(
  pools: PoolRow[],
  previous: Map<string, PoolReading>,
  now: number,
  ctx: PoolContext = {},
): Signal[] {
  const c = SIGNALS_CONFIG.liquidityPulled;
  const out: Signal[] = [];
  for (const p of pools) {
    const prev = previous.get(p.address);
    const cur = p.liquidityUsd;
    if (!prev || cur === null || cur < 0) continue;
    const gap = now - prev.readAt;
    if (gap < c.minGapMinutes * 60_000 || gap > c.maxGapMinutes * 60_000) continue;
    if (prev.liquidityUsd < c.minPrevLiquidityUsd) continue;

    const pricesKnown =
      positive(p.priceUsd) && positive(p.quotePriceUsd) && positive(prev.basePriceUsd) && positive(prev.quotePriceUsd);
    const priceFactor = pricesKnown
      ? Math.sqrt((p.priceUsd! * p.quotePriceUsd!) / (prev.basePriceUsd! * prev.quotePriceUsd!))
      : 1;
    const rawDrop = 1 - cur / prev.liquidityUsd;
    const removed = 1 - cur / (prev.liquidityUsd * priceFactor);
    if (rawDrop < c.severity[0]) continue;
    const severity = severityFor(removed, c.severity);
    if (!severity) continue;

    const priceMove =
      positive(p.priceUsd) && positive(prev.basePriceUsd) ? (p.priceUsd / prev.basePriceUsd - 1) * 100 : null;
    out.push(
      makeSignal(
        {
          type: "liquidity_pulled",
          severity,
          direction: "down",
          subject: poolSubject(p),
          text: `liquidity down ${Math.round(rawDrop * 100)}% in ${duration(gap)}`,
          detail: poolDetail({ ...p, liquidityUsd: null }, ctx, [
            `${usdShort(prev.liquidityUsd)} → ${usdShort(cur)}`,
            ...(priceMove !== null ? [`price ${pctSigned(priceMove)} over the same time`] : []),
          ]),
          metric: { label: "liquidity", value: -rawDrop, display: pctSigned(-rawDrop * 100, 0), tone: "down" },
          link: poolLink(p),
        },
        now,
      ),
    );
  }
  return out;
}
