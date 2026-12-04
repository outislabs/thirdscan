/**
 * Solana sector rotation: which sectors on-chain money is trading in.
 * Pure and client-safe; the server loader supplies members and volumes.
 *
 * Membership comes from CoinGecko categories (filtered to coins with a
 * Solana contract), GeckoTerminal's pump.fun category, and the stock radar's
 * token list. Volume is Solana DEX volume per token. A token in several
 * sectors counts once, for the first sector in SECTORS order, so shares add
 * up to 100% of the tracked volume.
 */

export type SectorId = "stocks" | "rwa" | "depin" | "ai" | "memes" | "defi";

export interface SectorDef {
  id: SectorId;
  name: string;
  /** CoinGecko categories whose Solana coins belong here. */
  coingeckoCategories: string[];
  /** GeckoTerminal categories whose Solana pools' base tokens belong here. */
  onchainCategories: string[];
  /** Chart colour (CSS colour). */
  color: string;
}

/**
 * Priority order (a token in several sectors counts for the first) and stack
 * order in the rotation chart. Colours are categorical steps validated for the
 * dark surface in this order (lightness band, CVD and normal-vision separation
 * of neighbours, 3:1 contrast); they avoid the up/down greens and reds.
 */
export const SECTORS: readonly SectorDef[] = [
  { id: "stocks", name: "Tokenized stocks", coingeckoCategories: [], onchainCategories: [], color: "#338ced" },
  { id: "rwa", name: "RWA", coingeckoCategories: ["real-world-assets-rwa"], onchainCategories: [], color: "#d28e05" },
  { id: "depin", name: "DePIN", coingeckoCategories: ["depin"], onchainCategories: [], color: "#e24d8b" },
  { id: "ai", name: "AI", coingeckoCategories: ["artificial-intelligence", "ai-agents"], onchainCategories: [], color: "#9887ef" },
  { id: "memes", name: "Memes", coingeckoCategories: ["solana-meme-coins"], onchainCategories: ["pump-fun"], color: "#e76624" },
  { id: "defi", name: "DeFi", coingeckoCategories: ["decentralized-finance-defi"], onchainCategories: [], color: "#00a888" },
];

export const SECTOR_IDS = SECTORS.map((s) => s.id);
export const sectorById = (id: SectorId) => SECTORS.find((s) => s.id === id)!;

/** A token that belongs to a sector, with CoinGecko market data when it's listed there. */
export interface SectorMember {
  address: string;
  coinId: string | null;
  marketCapUsd: number | null;
  change24hPct: number | null;
  change7dPct: number | null;
}

/** Solana DEX data for one token. */
export interface TokenActivity {
  symbol: string;
  name: string;
  imageUrl: string | null;
  volume24hUsd: number | null;
  liquidityUsd: number | null;
}

export interface SectorTopToken {
  address: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  volume24hUsd: number;
  change24hPct: number | null;
}

export interface SectorSummary {
  id: SectorId;
  name: string;
  color: string;
  volume24hUsd: number;
  /** % of the volume across all tracked sectors. */
  sharePct: number;
  /** Market-cap-weighted price change of members listed on CoinGecko. */
  change24hPct: number | null;
  change7dPct: number | null;
  /** Members counted in this sector (after de-duplication). */
  tokenCount: number;
  topTokens: SectorTopToken[];
}

export interface SectorOverview {
  sectors: SectorSummary[];
  totalVolume24hUsd: number;
}

/** First sector (in SECTORS order) that lists each address. */
export function assignSectors(members: Record<SectorId, SectorMember[]>): Map<string, SectorId> {
  const owner = new Map<string, SectorId>();
  for (const { id } of SECTORS) {
    for (const m of members[id] ?? []) if (!owner.has(m.address)) owner.set(m.address, id);
  }
  return owner;
}

/** Each sector's own addresses (see assignSectors), highest 24h volume first, at most `n`. */
export function topOwnedAddresses(
  members: Record<SectorId, SectorMember[]>,
  activity: Map<string, TokenActivity>,
  n: number,
): Record<SectorId, string[]> {
  const owner = assignSectors(members);
  const out = {} as Record<SectorId, string[]>;
  for (const { id } of SECTORS) {
    const own = [...new Set((members[id] ?? []).map((m) => m.address))].filter((a) => owner.get(a) === id);
    out[id] = own
      .map((a) => ({ a, v: activity.get(a)?.volume24hUsd ?? 0 }))
      .filter((x) => x.v > 0)
      .sort((x, y) => y.v - x.v)
      .slice(0, n)
      .map((x) => x.a);
  }
  return out;
}

/** Σ(cap × change) / Σ(cap) over members that have both; null when none do. */
export function capWeightedChange(
  members: SectorMember[],
  pick: (m: SectorMember) => number | null,
): number | null {
  let weight = 0;
  let sum = 0;
  for (const m of members) {
    const cap = m.marketCapUsd;
    const chg = pick(m);
    if (cap === null || !(cap > 0) || chg === null || !Number.isFinite(chg)) continue;
    weight += cap;
    sum += cap * chg;
  }
  return weight > 0 ? sum / weight : null;
}

export function buildSectorOverview(
  members: Record<SectorId, SectorMember[]>,
  activity: Map<string, TokenActivity>,
  topN = 5,
): SectorOverview {
  const owner = assignSectors(members);

  const perSector = SECTORS.map((def) => {
    // Unique members owned by this sector.
    const seen = new Set<string>();
    const own: SectorMember[] = [];
    for (const m of members[def.id] ?? []) {
      if (owner.get(m.address) !== def.id || seen.has(m.address)) continue;
      seen.add(m.address);
      own.push(m);
    }
    const volume = own.reduce((s, m) => s + (activity.get(m.address)?.volume24hUsd ?? 0), 0);
    const topTokens = own
      .map((m) => ({ m, a: activity.get(m.address) }))
      .filter((x): x is { m: SectorMember; a: TokenActivity } => !!x.a && (x.a.volume24hUsd ?? 0) > 0)
      .sort((x, y) => (y.a.volume24hUsd ?? 0) - (x.a.volume24hUsd ?? 0))
      .slice(0, topN)
      .map(({ m, a }) => ({
        address: m.address,
        symbol: a.symbol,
        name: a.name,
        imageUrl: a.imageUrl,
        volume24hUsd: a.volume24hUsd ?? 0,
        change24hPct: m.change24hPct,
      }));
    return {
      def,
      volume,
      own,
      topTokens,
    };
  });

  const total = perSector.reduce((s, x) => s + x.volume, 0);
  return {
    totalVolume24hUsd: total,
    sectors: perSector.map(({ def, volume, own, topTokens }) => ({
      id: def.id,
      name: def.name,
      color: def.color,
      volume24hUsd: volume,
      sharePct: total > 0 ? (volume / total) * 100 : 0,
      change24hPct: capWeightedChange(own, (m) => m.change24hPct),
      change7dPct: capWeightedChange(own, (m) => m.change7dPct),
      tokenCount: own.length,
      topTokens,
    })),
  };
}

// ---------- Snapshots and rotation ----------

/** One day's sector volumes, as stored. */
export interface SectorSnapshot {
  /** UTC date, "YYYY-MM-DD". */
  day: string;
  /** ISO time the snapshot was taken. */
  takenAt: string;
  /** True for days rebuilt from token OHLCV rather than captured live. */
  estimated: boolean;
  totalVolumeUsd: number;
  sectors: Partial<Record<SectorId, SnapshotSector>>;
}

export interface SnapshotSector {
  volumeUsd: number;
  sharePct: number;
  /** Estimated days only: the calibration factor applied to the raw candle volume. */
  factor?: number;
}

export function snapshotFromOverview(overview: SectorOverview, now: number, estimated = false): SectorSnapshot {
  const iso = new Date(now).toISOString();
  return {
    day: iso.slice(0, 10),
    takenAt: iso,
    estimated,
    totalVolumeUsd: overview.totalVolume24hUsd,
    sectors: Object.fromEntries(
      overview.sectors.map((s) => [s.id, { volumeUsd: s.volume24hUsd, sharePct: s.sharePct }]),
    ),
  };
}

/** Share of each sector by day, oldest first. Live snapshots win over estimates for the same day. */
export function rotationSeries(snapshots: SectorSnapshot[]): SectorSnapshot[] {
  const byDay = new Map<string, SectorSnapshot>();
  for (const s of snapshots) {
    const existing = byDay.get(s.day);
    if (!existing || (existing.estimated && !s.estimated)) byDay.set(s.day, s);
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/**
 * Change in share (percentage points) from `days` before the latest snapshot
 * to the latest. Null when either end is an estimate and the other isn't:
 * the two are measured differently, so the difference would mostly be method.
 */
export function shareChange(series: SectorSnapshot[], id: SectorId, days = 7): number | null {
  const latest = series.at(-1);
  if (!latest) return null;
  const target = new Date(Date.parse(`${latest.day}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
  const past = series.find((s) => s.day === target);
  if (past && past.estimated !== latest.estimated) return null;
  const now = latest.sectors[id]?.sharePct;
  const then = past?.sectors[id]?.sharePct;
  return now === undefined || then === undefined ? null : now - then;
}

/**
 * Rebuild past snapshots from daily token candles ("estimated"). Each
 * sector's candles are summed per UTC day. A candle for day X covers X's
 * 24 hours, which is what a live snapshot taken just after midnight on X+1
 * captures, so it's stored under X+1. Only days in [today - days, today)
 * are returned; today is left to the live snapshot.
 */
export function estimateSnapshots(
  candlesBySector: Partial<Record<SectorId, [number, number, number, number, number, number][][]>>,
  today: string,
  days: number,
  takenAt: string,
): SectorSnapshot[] {
  const dayMs = 86_400_000;
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  const firstMs = todayMs - days * dayMs;
  const totals = new Map<string, Partial<Record<SectorId, number>>>();

  for (const [id, tokens] of Object.entries(candlesBySector) as [SectorId, [number, number, number, number, number, number][][]][]) {
    for (const candles of tokens) {
      for (const [ts, , , , , volume] of candles) {
        const dayStart = Math.floor((ts * 1000) / dayMs) * dayMs;
        const snapMs = dayStart + dayMs;
        if (snapMs < firstMs || snapMs >= todayMs || !Number.isFinite(volume)) continue;
        const key = new Date(snapMs).toISOString().slice(0, 10);
        const row = totals.get(key) ?? {};
        row[id] = (row[id] ?? 0) + volume;
        totals.set(key, row);
      }
    }
  }

  return [...totals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, row]) => {
      const total = Object.values(row).reduce((s, v) => s + (v ?? 0), 0);
      return {
        day,
        takenAt,
        estimated: true,
        totalVolumeUsd: total,
        sectors: Object.fromEntries(
          SECTORS.map(({ id }) => [
            id,
            { volumeUsd: row[id] ?? 0, sharePct: total > 0 ? ((row[id] ?? 0) / total) * 100 : 0 },
          ]),
        ),
      };
    });
}

/** Bounds for a calibration factor; outside them the reference day is probably an outlier. */
export const CALIBRATION_MIN = 0.25;
export const CALIBRATION_MAX = 20;

const clampFactor = (f: number) => Math.min(CALIBRATION_MAX, Math.max(CALIBRATION_MIN, f));

/** Estimated days before the first live day that set the calibration level. */
export const CALIBRATION_WINDOW_DAYS = 7;

/**
 * Per-sector factors that turn estimate-method volume into live-method
 * volume: the first live day's volume ÷ the sector's average estimated volume
 * over the days just before it (`window`, usually 7).
 *
 * Why a level over several days rather than the same day measured both ways:
 * the estimate follows today's top tokens, which capture most of the volume
 * on the live day itself but often barely traded a few days earlier (fresh
 * memes, new stock listings). A same-day factor therefore leaves the jump at
 * the boundary; matching the recent level removes it while each estimated
 * day keeps its own movement. It assumes no trend across that week, so share
 * changes across the boundary aren't reported (see shareChange).
 *
 * A sector with no estimated volume gets the overall factor, so it isn't
 * left at its raw (understated) level.
 */
export function calibrationFactors(window: SectorSnapshot[], live: SectorSnapshot): Record<SectorId, number> {
  const n = Math.max(window.length, 1);
  const mean = (id: SectorId) => window.reduce((a, s) => a + (s.sectors[id]?.volumeUsd ?? 0), 0) / n;
  const meanTotal = window.reduce((a, s) => a + s.totalVolumeUsd, 0) / n;
  const overall = meanTotal > 0 && live.totalVolumeUsd > 0 ? clampFactor(live.totalVolumeUsd / meanTotal) : 1;
  return Object.fromEntries(
    SECTORS.map(({ id }) => {
      const est = mean(id);
      const liv = live.sectors[id]?.volumeUsd ?? 0;
      return [id, est > 0 && liv > 0 ? clampFactor(liv / est) : overall];
    }),
  ) as Record<SectorId, number>;
}

/** Scale each estimated day's sector volumes by `factors` and recompute total and shares. */
export function applyCalibration(snapshots: SectorSnapshot[], factors: Record<SectorId, number>): SectorSnapshot[] {
  return snapshots.map((snap) => {
    const volumes = SECTORS.map(({ id }) => (snap.sectors[id]?.volumeUsd ?? 0) * factors[id]);
    const total = volumes.reduce((a, b) => a + b, 0);
    return {
      ...snap,
      totalVolumeUsd: total,
      sectors: Object.fromEntries(
        SECTORS.map(({ id }, i) => [
          id,
          { volumeUsd: volumes[i], sharePct: total > 0 ? (volumes[i] / total) * 100 : 0, factor: factors[id] },
        ]),
      ),
    };
  });
}
