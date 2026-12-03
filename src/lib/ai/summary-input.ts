import type { PoolRow } from "@/lib/coingecko/normalize";
import type { TokenInfoAttributes } from "@/lib/coingecko/types";
import { formatAge, formatPercent, formatPrice, formatUsdCompact } from "@/lib/format";
import type { SafetyResult } from "@/lib/safety";

/**
 * Compact, pre-formatted facts about a token for the AI summary. Built only
 * from data the token page already loads; no extra API calls. Numbers are
 * formatted here so the model repeats them rather than doing arithmetic.
 */
export interface SummaryInput {
  token: {
    name: string;
    symbol: string;
    categories: string[];
    description: string | null;
    onBondingCurve: boolean;
  };
  /** volume24h is the token's total across all pools. */
  market: {
    price: string;
    change1h: string;
    change24h: string;
    volume24h: string;
    mainPoolLiquidity: string;
    fdv: string;
    marketCap: string;
    oldestPoolAge: string;
  };
  /** The three largest pools only; the token may trade in more. */
  largestPools: { pair: string; dex: string; liquidity: string; volume24h: string }[];
  holders: { count: string; top10SharePct: string } | null;
  safety: {
    score: string;
    rating: string;
    checks: { check: string; result: string; detail: string }[];
  };
}

export interface SummarySource {
  token: {
    name: string;
    symbol: string;
    priceUsd: number | null;
    volume24hUsd: number | null;
    fdvUsd: number | null;
    marketCapUsd: number | null;
    launchpad: { completed: boolean } | null;
  };
  info: TokenInfoAttributes | null;
  pools: PoolRow[];
  mainPool: PoolRow | null;
  oldestPoolCreatedAt: string | null;
  safety: SafetyResult;
  now: number;
}

const MAX_DESCRIPTION = 500;
const MAX_FIELD = 80;

/** Strip control characters / markup-ish noise and cap length. Creator-written text. */
export function cleanText(value: string | null | undefined, max: number): string | null {
  if (!value || value === "null") return null;
  const text = value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const RATING_LABEL = { lower: "lower risk", caution: "caution", high: "high risk", unknown: "not enough data" } as const;

export function buildSummaryInput(src: SummarySource): SummaryInput {
  const { token, info, mainPool, safety } = src;
  const top10 = info?.holders?.distribution_percentage?.top_10;
  return {
    token: {
      name: cleanText(token.name, MAX_FIELD) ?? "Unknown",
      symbol: cleanText(token.symbol, MAX_FIELD) ?? "?",
      categories: (info?.categories ?? []).map((c) => cleanText(c, MAX_FIELD)).filter((c): c is string => !!c).slice(0, 5),
      description: cleanText(info?.description, MAX_DESCRIPTION),
      onBondingCurve: !!token.launchpad && !token.launchpad.completed,
    },
    market: {
      price: formatPrice(token.priceUsd),
      change1h: formatPercent(mainPool?.priceChange.h1 ?? null),
      change24h: formatPercent(mainPool?.priceChange.h24 ?? null),
      volume24h: formatUsdCompact(token.volume24hUsd),
      mainPoolLiquidity: formatUsdCompact(mainPool?.liquidityUsd ?? null),
      fdv: formatUsdCompact(token.fdvUsd),
      marketCap: formatUsdCompact(token.marketCapUsd),
      oldestPoolAge: formatAge(src.oldestPoolCreatedAt, src.now),
    },
    largestPools: src.pools.slice(0, 3).map((p) => ({
      pair: cleanText(p.name, MAX_FIELD) ?? "?",
      dex: cleanText(p.dex?.name, MAX_FIELD) ?? "?",
      liquidity: formatUsdCompact(p.liquidityUsd),
      volume24h: formatUsdCompact(p.volume24hUsd),
    })),
    holders:
      info?.holders?.count != null
        ? { count: info.holders.count.toLocaleString("en-US"), top10SharePct: top10 ? `${Number(top10).toFixed(1)}%` : "—" }
        : null,
    safety: {
      score: safety.score === null ? "n/a" : `${safety.score}/100`,
      rating: RATING_LABEL[safety.rating] + (safety.forcedByHoneypot ? " (forced: flagged as honeypot)" : ""),
      checks: safety.checks.map((c) => ({ check: c.label, result: c.status, detail: c.reason })),
    },
  };
}
