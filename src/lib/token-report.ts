import type { PoolRow } from "@/lib/coingecko";
import type { TxnCounts } from "@/lib/coingecko/normalize";
import { buyerShare, PRESSURE_SHARE } from "@/lib/query/rank";
import type { Rating, SafetyResult } from "@/lib/safety";

/**
 * Pure helpers for the token intelligence report: the verdict line, trading
 * activity across the token's pools, and the large-trade threshold.
 */

export interface SideActivity extends TxnCounts {
  /** Buyers' share of unique wallets, %, or null when there were too few trades. */
  buyerSharePct: number | null;
  /** "buy" or "sell" when one side has at least 70% of wallets (same bar as the pressure signal). */
  strong: "buy" | "sell" | null;
}

export interface TradingActivity {
  h1: SideActivity | null;
  h24: SideActivity | null;
  /** Pools the totals came from (the ones where this token is the base token). */
  pools: number;
}

function side(t: TxnCounts | null): SideActivity | null {
  if (!t) return null;
  const share = buyerShare(t);
  const strong = share === null ? null : share >= PRESSURE_SHARE ? "buy" : share <= 100 - PRESSURE_SHARE ? "sell" : null;
  return { ...t, buyerSharePct: share, strong };
}

function sum(rows: (TxnCounts | null)[]): TxnCounts | null {
  const present = rows.filter((r): r is TxnCounts => r !== null);
  if (present.length === 0) return null;
  return present.reduce((a, r) => ({ buys: a.buys + r.buys, sells: a.sells + r.sells, buyers: a.buyers + r.buyers, sellers: a.sellers + r.sellers }), {
    buys: 0,
    sells: 0,
    buyers: 0,
    sellers: 0,
  });
}

/**
 * Buys and sells across the token's top pools where it is the base token
 * (in other pools, "buy" means buying the other token). Unique wallets are
 * summed per pool, so a wallet trading in two pools counts twice.
 */
export function tradingActivity(pools: PoolRow[], address: string): TradingActivity {
  const own = pools.filter((p) => p.baseToken?.address === address);
  return { h1: side(sum(own.map((p) => p.txns1h))), h24: side(sum(own.map((p) => p.txns24h))), pools: own.length };
}

/**
 * Trades at least this big count as "large": 1% of the main pool's liquidity,
 * between $1K and $25K (the whale signal's bar), rounded to a readable number.
 */
export function largeTradeMinUsd(mainPoolLiquidityUsd: number | null): number {
  const raw = Math.min(25_000, Math.max(1_000, (mainPoolLiquidityUsd ?? 0) * 0.01));
  const step = raw >= 10_000 ? 5_000 : raw >= 5_000 ? 1_000 : 500;
  return Math.max(1_000, Math.round(raw / step) * step);
}

export interface VerdictPart {
  text: string;
  tone: "up" | "down" | "warn" | "muted";
}

export interface Verdict {
  rating: Rating;
  score: number | null;
  parts: VerdictPart[];
}

const RATING_TONE: Record<Rating, VerdictPart["tone"]> = { lower: "up", caution: "warn", high: "down", unknown: "muted" };

const compactUsd = (n: number) =>
  `$${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: n >= 1e9 ? 2 : 1 }).format(n)}`;

/**
 * One line that says what matters about the token, built only from numbers on
 * the page: the 24h move and volume, failed safety checks, holder
 * concentration and lopsided trading.
 */
export function buildVerdict(input: {
  safety: SafetyResult;
  change24hPct: number | null;
  volume24hUsd: number | null;
  top10HoldersPct: number | null;
  activity24h: SideActivity | null;
}): Verdict {
  const { safety, change24hPct, volume24hUsd, top10HoldersPct, activity24h } = input;
  const parts: VerdictPart[] = [];

  if (change24hPct !== null) {
    const dir = change24hPct > 0 ? "Up" : change24hPct < 0 ? "Down" : "Flat";
    const pct = Math.abs(change24hPct) >= 100 ? Math.round(Math.abs(change24hPct)).toLocaleString("en-US") : Math.abs(change24hPct).toFixed(1);
    const vol = volume24hUsd !== null ? ` on ${compactUsd(volume24hUsd)} volume` : "";
    parts.push({ text: dir === "Flat" ? `Flat over 24h${vol}` : `${dir} ${pct}% in 24h${vol}`, tone: change24hPct > 0 ? "up" : change24hPct < 0 ? "down" : "muted" });
  } else if (volume24hUsd !== null) {
    parts.push({ text: `${compactUsd(volume24hUsd)} volume in 24h`, tone: "muted" });
  }

  if (safety.forcedByHoneypot) {
    parts.push({ text: "Flagged as a possible honeypot", tone: "down" });
  } else {
    const failed = safety.checks.filter((c) => c.weight > 0 && c.status === "fail").map((c) => c.label.toLowerCase());
    if (failed.length) parts.push({ text: `Failed: ${failed.join(", ")}`, tone: "down" });
  }

  if (top10HoldersPct !== null) {
    parts.push({ text: `Top 10 wallets hold ${top10HoldersPct.toFixed(1)}%`, tone: top10HoldersPct > 50 ? "warn" : "muted" });
  }

  if (activity24h?.strong && activity24h.buyerSharePct !== null) {
    const share = activity24h.strong === "buy" ? activity24h.buyerSharePct : 100 - activity24h.buyerSharePct;
    parts.push({
      text: `${Math.round(share)}% of today's wallets ${activity24h.strong === "buy" ? "bought" : "sold"}`,
      tone: activity24h.strong === "buy" ? "up" : "down",
    });
  }

  return { rating: safety.rating, score: safety.score, parts };
}

export { RATING_TONE };
