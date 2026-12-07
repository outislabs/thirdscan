import { usdShort } from "./build";
import type { Signal } from "./types";

/**
 * The Pulse feed, compacted for reading (storage and /signals keep every
 * signal). Pure and client-safe:
 * - new pools under $250K liquidity fold into one digest per hour: the count
 *   and the biggest by liquidity; bigger pools stay individual;
 * - only the newest off-hours stock digest is kept (each run writes one, and
 *   they read almost the same);
 * - at most 8 rows.
 */

export const FEED_MAX = 8;
/** New pools at or above this liquidity stay individual rows. */
export const NEW_POOL_SOLO_USD = 250_000;
/** Signals read from storage per feed load, so the feed still fills after folding. */
export const FEED_FETCH = 60;

const isOffHoursDigest = (s: Signal) => s.type === "off_hours_move" && s.subject.id.startsWith("digest:");
const hourOf = (iso: string) => Math.floor(Date.parse(iso) / 3_600_000);

function poolDigest(pools: Signal[]): Signal {
  if (pools.length === 1) return pools[0];
  const biggest = pools.reduce((b, s) => (s.metric.value > b.metric.value ? s : b));
  const newest = pools.reduce((b, s) => (s.detectedAt > b.detectedAt ? s : b));
  return {
    ...biggest,
    key: `feed:new_pools:${hourOf(newest.detectedAt)}`,
    severity: "low",
    subject: { ...biggest.subject, kind: "pool", id: `feed:new_pools:${hourOf(newest.detectedAt)}`, label: `${pools.length} new pools` },
    text: "launched this hour",
    detail: `Biggest: ${biggest.subject.label} with ${usdShort(biggest.metric.value)} liquidity · each under ${usdShort(NEW_POOL_SOLO_USD)}`,
    metric: { label: "pools", value: pools.length, display: String(pools.length), tone: "neutral" },
    detectedAt: newest.detectedAt,
    link: "/signals?type=new_pool",
  };
}

export function compactFeed(signals: Signal[], max = FEED_MAX): Signal[] {
  const sorted = [...signals].sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
  const smallPools = new Map<number, Signal[]>();
  for (const s of sorted) {
    if (s.type === "new_pool" && s.metric.value < NEW_POOL_SOLO_USD) {
      const h = hourOf(s.detectedAt);
      smallPools.set(h, [...(smallPools.get(h) ?? []), s]);
    }
  }
  const out: Signal[] = [];
  const seenHours = new Set<number>();
  let digestSeen = false;
  for (const s of sorted) {
    if (s.type === "new_pool" && s.metric.value < NEW_POOL_SOLO_USD) {
      const h = hourOf(s.detectedAt);
      if (seenHours.has(h)) continue;
      seenHours.add(h);
      out.push(poolDigest(smallPools.get(h)!));
    } else if (isOffHoursDigest(s)) {
      if (digestSeen) continue;
      digestSeen = true;
      out.push(s);
    } else {
      out.push(s);
    }
    if (out.length === max) break;
  }
  return out;
}
