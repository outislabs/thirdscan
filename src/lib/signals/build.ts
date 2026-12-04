import { SIGNALS_CONFIG } from "./config";
import { CATEGORY_BY_TYPE, type Severity, type Signal, type SignalType } from "./types";

/** Shared helpers for detectors: severity ladders, keys and short formats. */

const LEVELS: Severity[] = ["low", "medium", "high"];

/**
 * Severity for `value` on a [low, medium, high] ladder. Ascending ladders
 * trigger at or above each step; pass `descending` for ladders where lower is
 * worse (safety score). null = below the trigger, no signal.
 */
export function severityFor(value: number, ladder: readonly number[], descending = false): Severity | null {
  let level: Severity | null = null;
  ladder.forEach((step, i) => {
    if (descending ? value < step : value >= step) level = LEVELS[i];
  });
  return level;
}

/**
 * Storage key: type, subject, cooldown window and severity. Two runs inside
 * one window produce the same key (so a racing insert is ignored), and a more
 * severe reading gets its own key (so escalations are kept).
 */
export function signalKey(type: SignalType, subjectId: string, severity: Severity, now: number): string {
  const cooldown = SIGNALS_CONFIG.cooldownMinutes[type];
  const window = cooldown === null ? "once" : String(Math.floor(now / (cooldown * 60_000)));
  return `${type}:${subjectId}:${window}:${severity}`;
}

export function makeSignal(
  s: Omit<Signal, "key" | "category" | "detectedAt">,
  now: number,
): Signal {
  return {
    ...s,
    key: signalKey(s.type, s.subject.id, s.severity, now),
    category: CATEGORY_BY_TYPE[s.type],
    detectedAt: new Date(now).toISOString(),
  };
}

const usd3 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumSignificantDigits: 3,
});

/** "$412K", "$4.12M". */
export const usdShort = (n: number) => usd3.format(n);

const count3 = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 2 });

/** "+3.1K", "+640". */
export const countShort = (n: number) => `${n >= 0 ? "+" : "−"}${count3.format(Math.abs(n))}`;

/** "+4.8%" / "−5.6%" with a true minus sign. */
export function pctSigned(n: number, digits = 1): string {
  const s = Math.abs(n).toFixed(digits);
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${s}%`;
}

/** "+2.4 pts" / "−3.1 pts". */
export function ptsSigned(n: number): string {
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)} pts`;
}

/** "6.2×". */
export const multiple = (n: number) => `${n >= 10 ? Math.round(n) : n.toFixed(1)}×`;

/** "40 min", "2h 10m", "5h". */
export function duration(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m >= 5 ? `${h}h ${m}m` : `${h}h`;
}

/** 1st, 2nd, 3rd, 4th, 11th, 21st… */
export function ordinal(n: number): string {
  const mod100 = n % 100;
  const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${suffix}`;
}

export const tokenLink = (address: string) => `/token/${address}`;
