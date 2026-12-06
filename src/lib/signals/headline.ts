import type { SignalCounts } from "./store";
import type { SignalType } from "./types";

/**
 * The Signals page's read of the last 24 hours, from the counts it already
 * loads (no extra calls). Pure and client-safe.
 */

const NOUN: Record<SignalType, [one: string, many: string]> = {
  volume_spike: ["volume spike", "volume spikes"],
  pressure: ["buy/sell pressure signal", "buy/sell pressure signals"],
  whale_trade: ["whale trade", "whale trades"],
  new_pool: ["new pool", "new pools"],
  holder_surge: ["holder surge", "holder surges"],
  off_hours_move: ["off-hours stock move", "off-hours stock moves"],
  liquidity_pulled: ["liquidity pull", "liquidity pulls"],
  risk: ["failed safety check", "failed safety checks"],
  sector_shift: ["sector shift", "sector shifts"],
};

/** Signal types that warn about risk, called out on their own. */
const RISK_TYPES: SignalType[] = ["liquidity_pulled", "risk"];

const int = new Intl.NumberFormat("en-US");
const count = (n: number, t: SignalType) => `${int.format(n)} ${NOUN[t][n === 1 ? 0 : 1]}`;

function list(parts: string[]): string {
  return parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

export function signalsHeadline(c: SignalCounts): string {
  if (c.total === 0) return "No signals in the last 24 hours. Detection runs every 10 minutes.";
  const high = c.high === 0 ? "none of them high priority" : c.high === c.total ? "all high priority" : `${int.format(c.high)} high priority`;
  const lead = `${int.format(c.total)} ${c.total === 1 ? "signal" : "signals"} in the last 24 hours, ${high}.`;

  const top = (Object.entries(c.byType) as [SignalType, number][])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2);
  const most = top.length ? ` Most were ${list(top.map(([t, n]) => count(n, t)))}.` : "";

  // Risk types not already named among the biggest.
  const risks = RISK_TYPES.filter((t) => !top.some(([x]) => x === t))
    .map((t) => [t, c.byType[t] ?? 0] as const)
    .filter(([, n]) => n > 0);
  const risk = risks.length ? ` Risk: ${list(risks.map(([t, n]) => count(n, t)))}.` : "";
  return `${lead}${most}${risk}`;
}
