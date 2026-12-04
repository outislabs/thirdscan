import { SIGNALS_CONFIG } from "./config";
import { SEVERITY_RANK, type Severity, type Signal, type SignalType } from "./types";

/** What we need to know about a stored signal to de-duplicate against it. */
export interface RecentSignal {
  type: SignalType;
  subjectId: string;
  severity: Severity;
  /** Epoch ms. */
  detectedAt: number;
}

const subjectKey = (type: SignalType, subjectId: string) => `${type}|${subjectId}`;

/**
 * Keep only signals worth adding to the feed:
 * - within one batch, one signal per type and subject (the most severe);
 * - against stored signals, nothing for the same type and subject inside its
 *   cooldown (or ever, for once-only types), unless the new one is more severe.
 *
 * Storage keys (see signalKey) back this up at the database level, so two
 * overlapping runs can't insert the same signal twice.
 */
export function selectNew(candidates: Signal[], recent: RecentSignal[], now: number): Signal[] {
  const best = new Map<string, Signal>();
  for (const s of candidates) {
    const k = subjectKey(s.type, s.subject.id);
    const cur = best.get(k);
    if (!cur || SEVERITY_RANK[s.severity] > SEVERITY_RANK[cur.severity]) best.set(k, s);
  }

  const worstRecent = new Map<string, number>();
  for (const r of recent) {
    const cooldown = SIGNALS_CONFIG.cooldownMinutes[r.type];
    if (cooldown !== null && r.detectedAt < now - cooldown * 60_000) continue;
    const k = subjectKey(r.type, r.subjectId);
    worstRecent.set(k, Math.max(worstRecent.get(k) ?? 0, SEVERITY_RANK[r.severity]));
  }

  return [...best.entries()]
    .filter(([k, s]) => SEVERITY_RANK[s.severity] > (worstRecent.get(k) ?? 0))
    .map(([, s]) => s);
}
