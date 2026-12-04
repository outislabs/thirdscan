import type { SectorId, SectorSnapshot } from "@/lib/sectors/sectors";
import { makeSignal, ptsSigned, severityFor } from "../build";
import { SIGNALS_CONFIG } from "../config";
import type { Severity, Signal } from "../types";

export interface SectorShare {
  id: SectorId;
  name: string;
  sharePct: number;
}

const HOUR = 3_600_000;

function sinceLabel(ageHours: number): string {
  return ageHours < 36 ? "yesterday" : `${Math.round(ageHours / 24)} days ago`;
}

/**
 * Sector share of tracked volume vs the previous live daily snapshot: big
 * share changes, and one sector overtaking another. Estimated (backfilled)
 * snapshots are never used as a baseline, since they're measured differently.
 */
export function detectSectorShifts(current: SectorShare[], baseline: SectorSnapshot | null, now: number): Signal[] {
  const c = SIGNALS_CONFIG.sectorShift;
  if (!baseline || baseline.estimated) return [];
  const ageHours = (now - Date.parse(baseline.takenAt)) / HOUR;
  if (!Number.isFinite(ageHours) || ageHours < c.minBaselineAgeHours) return [];
  const since = sinceLabel(ageHours);

  const rows = current
    .map((s) => ({ ...s, prev: baseline.sectors[s.id]?.sharePct ?? null }))
    .filter((s): s is SectorShare & { prev: number } => s.prev !== null && Number.isFinite(s.prev));

  const out: Signal[] = [];
  const sectorSubject = (id: string, label: string) =>
    ({ kind: "sector", id, label, tokenAddress: null, imageUrl: null }) as const;

  for (const s of rows) {
    const delta = s.sharePct - s.prev;
    const severity = severityFor(Math.abs(delta), c.severity);
    if (!severity) continue;
    out.push(
      makeSignal(
        {
          type: "sector_shift",
          severity,
          direction: delta > 0 ? "up" : "down",
          subject: sectorSubject(s.id, s.name),
          text: `share of tracked volume ${delta > 0 ? "up" : "down"} ${Math.abs(delta).toFixed(1)} pts since ${since}`,
          detail: `${s.prev.toFixed(1)}% → ${s.sharePct.toFixed(1)}% of volume across the six tracked sectors`,
          metric: { label: "share", value: delta, display: ptsSigned(delta), tone: delta > 0 ? "up" : "down" },
          link: "/sectors",
        },
        now,
      ),
    );
  }

  for (const a of rows) {
    for (const b of rows) {
      if (a.id === b.id || a.sharePct < c.minShareForOvertakePct || b.sharePct < c.minShareForOvertakePct) continue;
      if (!(a.sharePct > b.sharePct && a.prev < b.prev)) continue;
      const severity: Severity = severityFor(Math.abs(a.sharePct - a.prev), c.severity) ?? "low";
      const lead = a.sharePct - b.sharePct;
      out.push(
        makeSignal(
          {
            type: "sector_shift",
            severity,
            direction: "up",
            subject: sectorSubject(`${a.id}>${b.id}`, a.name),
            text: `passed ${b.name} in share of tracked volume`,
            detail: `${a.sharePct.toFixed(1)}% vs ${b.sharePct.toFixed(1)}% · ${since} ${a.prev.toFixed(1)}% vs ${b.prev.toFixed(1)}%`,
            metric: { label: "lead", value: lead, display: ptsSigned(lead), tone: "accent" },
            link: "/sectors",
          },
          now,
        ),
      );
    }
  }
  return out;
}
