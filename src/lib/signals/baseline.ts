/**
 * Which earlier reading to compare a new one with. Pure.
 *
 * Preference: the oldest reading within the last hour (so a drain spread
 * over several runs still adds up), else the newest one within the allowed
 * gap (after a pause in runs). Readings newer than `minGapMinutes` are never
 * used: the change would be noise.
 */

export interface TimedReading {
  subject: string;
  /** Epoch ms. */
  readAt: number;
}

export const PREFERRED_WINDOW_MINUTES = 60;

export function pickBaselines<T extends TimedReading>(
  readings: T[],
  now: number,
  { minGapMinutes, maxGapMinutes }: { minGapMinutes: number; maxGapMinutes: number },
): Map<string, T> {
  const minGap = minGapMinutes * 60_000;
  const maxGap = maxGapMinutes * 60_000;
  const preferred = Math.max(PREFERRED_WINDOW_MINUTES * 60_000, minGap);
  const recent = new Map<string, T>();
  const older = new Map<string, T>();
  for (const r of readings) {
    const gap = now - r.readAt;
    if (gap < minGap || gap > maxGap) continue;
    if (gap <= preferred) {
      const cur = recent.get(r.subject);
      if (!cur || r.readAt < cur.readAt) recent.set(r.subject, r);
    } else {
      const cur = older.get(r.subject);
      if (!cur || r.readAt > cur.readAt) older.set(r.subject, r);
    }
  }
  for (const [k, v] of older) if (!recent.has(k)) recent.set(k, v);
  return recent;
}
