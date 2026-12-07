/**
 * Rule-based token safety score (0-100). Pure and client-safe: no I/O.
 *
 * Each check is pass (full weight), warn (half) or fail (0). Checks with
 * missing data are "unknown" and left out; the score is rescaled over the
 * weights that remain, so it's always out of 100. The honeypot check carries
 * no weight but forces the rating to "high" when CoinGecko flags it.
 */

export type CheckStatus = "pass" | "warn" | "fail" | "unknown";
export type Rating = "lower" | "caution" | "high" | "unknown";
export type YesNoUnknown = "yes" | "no" | "unknown" | null | undefined;

export interface SafetyInput {
  mintAuthority: YesNoUnknown;
  freezeAuthority: YesNoUnknown;
  isHoneypot: YesNoUnknown;
  /** Top holders in rank order (percentages of supply). null = unavailable. */
  topHolders: { percentage: number | null; label: string | null }[] | null;
  /** Liquidity (USD) of the token's main pool. */
  mainPoolLiquidityUsd: number | null;
  /** Creation time (ISO) of the oldest of the token's top pools. */
  oldestPoolCreatedAt: string | null;
  /** CoinGecko GT score, 0-100. */
  gtScore: number | null;
  /**
   * Confirmed pump.fun launch (see isPumpFunLaunch). Pump.fun revokes mint and
   * freeze authority at launch, so empty authority data counts as revoked.
   */
  pumpFunLaunch?: boolean;
  /** Epoch ms used for age calculations (injected for testability). */
  now: number;
}

export interface SafetyCheck {
  id: "mint" | "freeze" | "concentration" | "liquidity" | "pool_age" | "gt_score" | "honeypot";
  label: string;
  status: CheckStatus;
  reason: string;
  /** Max points; 0 for informational checks (honeypot). */
  weight: number;
  /** Points earned (0 when unknown). */
  points: number;
}

export interface SafetyResult {
  /** 0-100, or null when no weighted check had data. */
  score: number | null;
  rating: Rating;
  /** True when the rating was forced to "high" by the honeypot flag. */
  forcedByHoneypot: boolean;
  checks: SafetyCheck[];
  /** Weighted checks that had data / weighted checks in total. */
  checksUsed: number;
  checksTotal: number;
}

export const WEIGHTS = {
  mint: 20,
  freeze: 15,
  concentration: 20,
  liquidity: 20,
  pool_age: 10,
  gt_score: 15,
} as const;

export const THRESHOLDS = {
  /** Top-10 non-LP holder share of supply (%). */
  concentrationPass: 25,
  concentrationWarn: 50,
  /** Main pool liquidity (USD). */
  liquidityPass: 250_000,
  liquidityWarn: 50_000,
  /** Oldest pool age (days). */
  poolAgePass: 30,
  poolAgeWarn: 3,
  /** GT score. */
  gtPass: 70,
  gtWarn: 40,
  /** Overall rating bands. */
  ratingLower: 75,
  ratingCaution: 50,
} as const;

const LP_LABEL = /\bLP\b/i;
const DAY_MS = 86_400_000;

const usd = (n: number) =>
  n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`;

function check(
  id: SafetyCheck["id"],
  label: string,
  status: CheckStatus,
  reason: string,
): SafetyCheck {
  const weight = id === "honeypot" ? 0 : WEIGHTS[id];
  const points = status === "pass" ? weight : status === "warn" ? weight / 2 : 0;
  return { id, label, status, reason, weight, points };
}

export const PUMP_FUN_REVOKED = "Revoked by Pump.fun (set at launch)";

/** Pool DEX ids that only pump.fun tokens trade on. */
const PUMP_DEX = /^(pumpswap|pump-fun|pump-swap|pumpfun)$/i;

/**
 * A token counts as launched via pump.fun only with CoinGecko's launchpad flag
 * plus either a PumpSwap / pump.fun pool or a mint address ending in "pump".
 * The flag alone isn't enough: other launchpads set it too.
 */
export function isPumpFunLaunch(t: { address: string; hasLaunchpad: boolean; poolDexIds: (string | null | undefined)[] }): boolean {
  if (!t.hasLaunchpad) return false;
  return t.address.endsWith("pump") || t.poolDexIds.some((id) => !!id && PUMP_DEX.test(id));
}

function authorityCheck(
  id: "mint" | "freeze",
  value: YesNoUnknown,
  pumpFunLaunch = false,
): SafetyCheck {
  const label = id === "mint" ? "Mint authority" : "Freeze authority";
  if (value === "no") {
    return check(id, label, "pass", id === "mint"
      ? "Revoked: no one can mint new tokens."
      : "Revoked: no one can freeze holders' tokens.");
  }
  if (value === "yes") {
    return check(id, label, "fail", id === "mint"
      ? "Active: the authority can mint more tokens and dilute holders."
      : "Active: the authority can freeze holders' tokens.");
  }
  if (pumpFunLaunch) return check(id, label, "pass", PUMP_FUN_REVOKED);
  return check(id, label, "unknown", "Not reported by the data provider.");
}

/** Share of supply held by the top 10 non-LP wallets (%), and how many wallets that was; null without data. */
export function topNonLpShare(holders: SafetyInput["topHolders"]): { pct: number; wallets: number } | null {
  const nonLp = (holders ?? []).filter((h) => !(h.label && LP_LABEL.test(h.label)) && h.percentage !== null);
  if (nonLp.length === 0) return null;
  const top = nonLp.slice(0, 10);
  return { pct: top.reduce((sum, h) => sum + (h.percentage ?? 0), 0), wallets: top.length };
}

function concentrationCheck(holders: SafetyInput["topHolders"]): SafetyCheck {
  const label = "Top 10 holders";
  const share = topNonLpShare(holders);
  if (!share) return check("concentration", label, "unknown", "Holder data unavailable.");
  const pct = share.pct;
  const reason = `Top ${share.wallets} non-LP wallets hold ${pct.toFixed(1)}% of supply.`;
  if (pct <= THRESHOLDS.concentrationPass) return check("concentration", label, "pass", reason);
  if (pct <= THRESHOLDS.concentrationWarn) return check("concentration", label, "warn", reason);
  return check("concentration", label, "fail", reason);
}

function liquidityCheck(liq: number | null): SafetyCheck {
  const label = "Liquidity depth";
  if (liq === null || !Number.isFinite(liq)) return check("liquidity", label, "unknown", "No pool liquidity data.");
  const reason = `Main pool has ${usd(liq)} in liquidity.`;
  if (liq >= THRESHOLDS.liquidityPass) return check("liquidity", label, "pass", reason);
  if (liq >= THRESHOLDS.liquidityWarn) return check("liquidity", label, "warn", `${reason} Large trades will move the price.`);
  return check("liquidity", label, "fail", `${reason} Thin: easy to manipulate, hard to exit.`);
}

function poolAgeCheck(createdAt: string | null, now: number): SafetyCheck {
  const label = "Pool age";
  const t = createdAt ? Date.parse(createdAt) : NaN;
  if (Number.isNaN(t)) return check("pool_age", label, "unknown", "Pool creation date unavailable.");
  const days = Math.max(0, (now - t) / DAY_MS);
  const age =
    days < 1
      ? `${Math.max(1, Math.round(days * 24))}h`
      : days < 365
        ? `${Math.floor(days)}d`
        : `${(days / 365).toFixed(1)}y`;
  const reason = `Oldest pool is ${age} old.`;
  if (days >= THRESHOLDS.poolAgePass) return check("pool_age", label, "pass", reason);
  if (days >= THRESHOLDS.poolAgeWarn) return check("pool_age", label, "warn", reason);
  return check("pool_age", label, "fail", `${reason} Very new tokens carry more rug risk.`);
}

function gtCheck(score: number | null): SafetyCheck {
  const label = "GT score";
  if (score === null || !Number.isFinite(score)) return check("gt_score", label, "unknown", "No GeckoTerminal score.");
  const reason = `GeckoTerminal trust score is ${Math.round(score)}/100.`;
  if (score >= THRESHOLDS.gtPass) return check("gt_score", label, "pass", reason);
  if (score >= THRESHOLDS.gtWarn) return check("gt_score", label, "warn", reason);
  return check("gt_score", label, "fail", reason);
}

function honeypotCheck(value: YesNoUnknown): SafetyCheck {
  const label = "Honeypot";
  if (value === "yes") return check("honeypot", label, "fail", "Flagged as a honeypot: you may be unable to sell.");
  if (value === "no") return check("honeypot", label, "pass", "Not flagged as a honeypot.");
  return check("honeypot", label, "unknown", "Honeypot status not determined.");
}

export function ratingForScore(score: number | null): Rating {
  if (score === null) return "unknown";
  if (score >= THRESHOLDS.ratingLower) return "lower";
  if (score >= THRESHOLDS.ratingCaution) return "caution";
  return "high";
}

export function computeSafety(input: SafetyInput): SafetyResult {
  const weighted = [
    authorityCheck("mint", input.mintAuthority, input.pumpFunLaunch),
    authorityCheck("freeze", input.freezeAuthority, input.pumpFunLaunch),
    concentrationCheck(input.topHolders),
    liquidityCheck(input.mainPoolLiquidityUsd),
    poolAgeCheck(input.oldestPoolCreatedAt, input.now),
    gtCheck(input.gtScore),
  ];
  const honeypot = honeypotCheck(input.isHoneypot);

  const known = weighted.filter((c) => c.status !== "unknown");
  const maxPoints = known.reduce((s, c) => s + c.weight, 0);
  const earned = known.reduce((s, c) => s + c.points, 0);
  const score = maxPoints > 0 ? Math.round((earned / maxPoints) * 100) : null;

  const forcedByHoneypot = honeypot.status === "fail";
  return {
    score,
    rating: forcedByHoneypot ? "high" : ratingForScore(score),
    forcedByHoneypot,
    checks: [...weighted, honeypot],
    checksUsed: known.length,
    checksTotal: weighted.length,
  };
}
