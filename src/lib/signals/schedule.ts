import { SIGNALS_CONFIG } from "./config";

/**
 * When each detector group runs, and the CoinGecko budget guard. Pure, so the
 * runner's timing decisions are testable.
 */

export type DetectorGroup = "fast" | "slow" | "sectors";

/** Runs triggered a little early (cron jitter) still count as on time. */
const TOLERANCE_MS = 60_000;

/** Calendar-month usage of CoinGecko credits, from `/key`. */
export interface BudgetUsage {
  usedThisMonth: number;
  /** Epoch ms the usage was read. */
  readAt: number;
}

/**
 * Projected share of the monthly budget at the current pace, e.g. 0.62.
 * Assumes the credit month is the UTC calendar month. Early in the month the
 * projection is noisy, so the first day is projected as if a day had passed.
 */
export function projectedShare(usage: BudgetUsage, monthlyCredits: number = SIGNALS_CONFIG.budget.monthlyCredits): number {
  const d = new Date(usage.readAt);
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  const end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  const elapsed = Math.max(usage.readAt - start, 86_400_000);
  return (usage.usedThisMonth * ((end - start) / elapsed)) / monthlyCredits;
}

/** Fast-group interval in minutes: the normal schedule, or a slower step when over pace. */
export function fastIntervalMinutes(usage: BudgetUsage | null): number {
  const normal = SIGNALS_CONFIG.schedule.fastMinutes;
  if (!usage) return normal;
  const share = projectedShare(usage);
  let minutes: number = normal;
  for (const step of SIGNALS_CONFIG.budget.slowdown) if (share > step.aboveShare) minutes = step.minutes;
  return minutes;
}

export function intervalMinutes(group: DetectorGroup, usage: BudgetUsage | null): number {
  if (group === "fast") return fastIntervalMinutes(usage);
  return group === "slow" ? SIGNALS_CONFIG.schedule.slowMinutes : SIGNALS_CONFIG.schedule.sectorMinutes;
}

/** Whether a group is due, given when it last ran (epoch ms, null = never). */
export function isDue(lastRunAt: number | null, minutes: number, now: number): boolean {
  return lastRunAt === null || now - lastRunAt >= minutes * 60_000 - TOLERANCE_MS;
}

/** Groups due now, in run order. */
export function dueGroups(
  lastRuns: Partial<Record<DetectorGroup, number | null>>,
  usage: BudgetUsage | null,
  now: number,
): DetectorGroup[] {
  return (["fast", "slow", "sectors"] as const).filter((g) => isDue(lastRuns[g] ?? null, intervalMinutes(g, usage), now));
}

/** Whether the budget reading is stale enough to spend a `/key` call on. */
export function budgetCheckDue(usage: BudgetUsage | null, now: number): boolean {
  return !usage || now - usage.readAt >= SIGNALS_CONFIG.budget.checkEveryMinutes * 60_000;
}
