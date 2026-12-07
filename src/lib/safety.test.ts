import { describe, expect, it } from "vitest";
import { computeSafety, isPumpFunLaunch, PUMP_FUN_REVOKED, ratingForScore, type SafetyInput } from "./safety";

const NOW = Date.parse("2026-12-03T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

const safe: SafetyInput = {
  mintAuthority: "no",
  freezeAuthority: "no",
  isHoneypot: "no",
  topHolders: Array.from({ length: 12 }, () => ({ percentage: 2, label: null })),
  mainPoolLiquidityUsd: 1_000_000,
  oldestPoolCreatedAt: daysAgo(400),
  gtScore: 90,
  now: NOW,
};

const byId = (r: ReturnType<typeof computeSafety>, id: string) => r.checks.find((c) => c.id === id)!;

describe("computeSafety", () => {
  it("scores a clean token 100 / lower risk", () => {
    const r = computeSafety(safe);
    expect(r.score).toBe(100);
    expect(r.rating).toBe("lower");
    expect(r.checksUsed).toBe(6);
    expect(r.checks.every((c) => c.status === "pass")).toBe(true);
  });

  it("fails active mint and freeze authorities", () => {
    const r = computeSafety({ ...safe, mintAuthority: "yes", freezeAuthority: "yes" });
    expect(byId(r, "mint").status).toBe("fail");
    expect(byId(r, "freeze").status).toBe("fail");
    expect(r.score).toBe(65); // 100 - 20 - 15
    expect(r.rating).toBe("caution");
  });

  it("excludes LP-labelled wallets from concentration", () => {
    const holders = [
      { percentage: 40, label: "LP" },
      { percentage: 30, label: "Raydium LP" },
      ...Array.from({ length: 10 }, () => ({ percentage: 1, label: null })),
    ];
    const c = byId(computeSafety({ ...safe, topHolders: holders }), "concentration");
    expect(c.status).toBe("pass");
    expect(c.reason).toContain("10.0%");
  });

  it("applies concentration thresholds (25 pass, 50 warn)", () => {
    const at = (pct: number) =>
      byId(computeSafety({ ...safe, topHolders: Array.from({ length: 10 }, () => ({ percentage: pct / 10, label: null })) }), "concentration").status;
    expect(at(25)).toBe("pass");
    expect(at(30)).toBe("warn");
    expect(at(50)).toBe("warn");
    expect(at(51)).toBe("fail");
  });

  it("applies liquidity, pool age and GT thresholds", () => {
    expect(byId(computeSafety({ ...safe, mainPoolLiquidityUsd: 250_000 }), "liquidity").status).toBe("pass");
    expect(byId(computeSafety({ ...safe, mainPoolLiquidityUsd: 50_000 }), "liquidity").status).toBe("warn");
    expect(byId(computeSafety({ ...safe, mainPoolLiquidityUsd: 49_999 }), "liquidity").status).toBe("fail");
    expect(byId(computeSafety({ ...safe, oldestPoolCreatedAt: daysAgo(30) }), "pool_age").status).toBe("pass");
    expect(byId(computeSafety({ ...safe, oldestPoolCreatedAt: daysAgo(5) }), "pool_age").status).toBe("warn");
    expect(byId(computeSafety({ ...safe, oldestPoolCreatedAt: daysAgo(1) }), "pool_age").status).toBe("fail");
    expect(byId(computeSafety({ ...safe, gtScore: 70 }), "gt_score").status).toBe("pass");
    expect(byId(computeSafety({ ...safe, gtScore: 40 }), "gt_score").status).toBe("warn");
    expect(byId(computeSafety({ ...safe, gtScore: 39 }), "gt_score").status).toBe("fail");
  });

  it("gives half points for warn", () => {
    const r = computeSafety({ ...safe, mainPoolLiquidityUsd: 100_000 }); // liquidity warn: 10 of 20
    expect(r.score).toBe(90);
  });

  it("drops unknown checks and rescales over the rest", () => {
    const r = computeSafety({ ...safe, topHolders: null, gtScore: null, mintAuthority: "yes" });
    // known weights: mint 20 (fail), freeze 15, liquidity 20, age 10 => 45/65
    expect(r.checksUsed).toBe(4);
    expect(r.checksTotal).toBe(6);
    expect(r.score).toBe(Math.round((45 / 65) * 100));
    expect(byId(r, "concentration").status).toBe("unknown");
  });

  it("returns null score / unknown rating when nothing is known", () => {
    const r = computeSafety({
      mintAuthority: null, freezeAuthority: "unknown", isHoneypot: null, topHolders: [],
      mainPoolLiquidityUsd: null, oldestPoolCreatedAt: null, gtScore: null, now: NOW,
    });
    expect(r.score).toBeNull();
    expect(r.rating).toBe("unknown");
  });

  it("forces high risk when flagged as a honeypot, regardless of score", () => {
    const r = computeSafety({ ...safe, isHoneypot: "yes" });
    expect(r.score).toBe(100);
    expect(r.rating).toBe("high");
    expect(r.forcedByHoneypot).toBe(true);
    expect(byId(r, "honeypot")).toMatchObject({ status: "fail", weight: 0 });
  });

  it("honeypot unknown/no does not affect the score", () => {
    expect(computeSafety({ ...safe, isHoneypot: "unknown" }).score).toBe(100);
    expect(computeSafety({ ...safe, isHoneypot: "unknown" }).forcedByHoneypot).toBe(false);
  });

  it("maps score to rating bands", () => {
    expect(ratingForScore(75)).toBe("lower");
    expect(ratingForScore(74)).toBe("caution");
    expect(ratingForScore(50)).toBe("caution");
    expect(ratingForScore(49)).toBe("high");
  });
});

describe("pump.fun authorities", () => {
  const empty = { ...safe, mintAuthority: null, freezeAuthority: null } satisfies SafetyInput;

  it("counts empty authorities as revoked on a confirmed pump.fun launch", () => {
    const r = computeSafety({ ...empty, pumpFunLaunch: true });
    expect(byId(r, "mint")).toMatchObject({ status: "pass", reason: PUMP_FUN_REVOKED, points: 20 });
    expect(byId(r, "freeze")).toMatchObject({ status: "pass", reason: PUMP_FUN_REVOKED, points: 15 });
    expect(r.checksUsed).toBe(6);
    expect(r.score).toBe(100);
  });

  it("leaves empty authorities unknown otherwise", () => {
    const r = computeSafety(empty);
    expect(byId(r, "mint").status).toBe("unknown");
    expect(byId(r, "freeze").status).toBe("unknown");
    expect(r.checksUsed).toBe(4);
  });

  it("still trusts reported values over the launchpad", () => {
    const r = computeSafety({ ...safe, mintAuthority: "yes", freezeAuthority: "unknown", pumpFunLaunch: true });
    expect(byId(r, "mint").status).toBe("fail");
    expect(byId(r, "freeze")).toMatchObject({ status: "pass", reason: PUMP_FUN_REVOKED });
  });

  it("needs the launchpad flag plus a pump pool or the pump suffix", () => {
    const suffix = "FugyvQb7hrg71eL8iWu6cpZvg9HyJBXN761dzxNFpump";
    const plain = "CiYjMv6g6QvsAExDtdpcHPraCcZPRNu28Fad4ekEETCH";
    expect(isPumpFunLaunch({ address: suffix, hasLaunchpad: true, poolDexIds: [] })).toBe(true);
    expect(isPumpFunLaunch({ address: plain, hasLaunchpad: true, poolDexIds: ["raydium", "pumpswap"] })).toBe(true);
    expect(isPumpFunLaunch({ address: plain, hasLaunchpad: true, poolDexIds: ["pump-fun"] })).toBe(true);
    // Launchpad flag on a Raydium-only token (another launchpad): not pump.fun.
    expect(isPumpFunLaunch({ address: plain, hasLaunchpad: true, poolDexIds: ["raydium", null] })).toBe(false);
    // Pump pool or suffix without the launchpad flag: not confirmed.
    expect(isPumpFunLaunch({ address: suffix, hasLaunchpad: false, poolDexIds: ["pumpswap"] })).toBe(false);
  });
});
