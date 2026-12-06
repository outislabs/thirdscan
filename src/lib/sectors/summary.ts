import type { SectorId, SectorSummary } from "./sectors";

/**
 * What the rotation page says as a whole, from the overview and share
 * changes already on the page (no extra calls). Pure and client-safe.
 */

export interface ShareMove {
  sector: SectorSummary;
  /** Change in share, percentage points. */
  pts: number;
}

export interface SectorRead {
  leader: SectorSummary | null;
  /** Days the share changes cover (7, or 1 when there's no comparable week-old day), or null with none. */
  window: 7 | 1 | null;
  gainer: ShareMove | null;
  loser: ShareMove | null;
  /** Sector with the largest absolute 24h price change. */
  mover: SectorSummary | null;
}

/** Share moves smaller than this (points) aren't called a gain or a loss. */
export const MIN_SHARE_MOVE_PTS = 0.5;

export function readSectors(
  sectors: SectorSummary[],
  shareDelta: (id: SectorId, days: number) => number | null,
): SectorRead {
  const leader = sectors.reduce<SectorSummary | null>((b, s) => (s.volume24hUsd > (b?.volume24hUsd ?? -1) ? s : b), null);

  let window: 7 | 1 | null = null;
  let moves: ShareMove[] = [];
  for (const days of [7, 1] as const) {
    moves = sectors.flatMap((sector) => {
      const pts = shareDelta(sector.id, days);
      return pts === null ? [] : [{ sector, pts }];
    });
    if (moves.length > 0) {
      window = days;
      break;
    }
  }
  const sorted = [...moves].sort((a, b) => b.pts - a.pts);
  const gainer = sorted[0] && sorted[0].pts >= MIN_SHARE_MOVE_PTS ? sorted[0] : null;
  const last = sorted.at(-1);
  const loser = last && last.pts <= -MIN_SHARE_MOVE_PTS ? last : null;

  const withChange = sectors.filter((s) => s.change24hPct !== null);
  const mover = withChange.reduce<SectorSummary | null>(
    (b, s) => (!b || Math.abs(s.change24hPct!) > Math.abs(b.change24hPct!) ? s : b),
    null,
  );
  return { leader, window, gainer, loser, mover };
}

/** Sector names that take a plural verb. */
const PLURAL = new Set<SectorId>(["stocks", "memes"]);

const pts = (n: number) => `${Math.abs(n).toFixed(1)} pts`;

/** One or two sentences: who leads, and where share moved. */
export function sectorHeadline(r: SectorRead): string {
  if (!r.leader) return "No sector volume to compare yet.";
  const lead = `${r.leader.name} ${PLURAL.has(r.leader.id) ? "lead" : "leads"} with ${r.leader.sharePct.toFixed(1)}% of tracked volume`;
  if (r.window === null) return `${lead}. Share changes appear once there's a day to compare with.`;
  const since = r.window === 7 ? "over 7 days" : "since yesterday";
  const gain = r.gainer && `gained the most share ${since} (+${pts(r.gainer.pts)})`;
  // The leader is also the biggest gainer: one clause, not the name twice.
  if (gain && r.gainer!.sector.id === r.leader.id) {
    return `${lead} and ${gain}${r.loser ? `; ${r.loser.sector.name} lost the most (−${pts(r.loser.pts)})` : ""}.`;
  }
  const g = r.gainer && `${r.gainer.sector.name} ${gain}`;
  const l = r.loser && `${r.loser.sector.name} lost the most (−${pts(r.loser.pts)})`;
  if (g && l) return `${lead}. ${g}; ${l}.`;
  if (g) return `${lead}. ${g}.`;
  if (l) return `${lead}. ${r.loser!.sector.name} lost the most share ${since} (−${pts(r.loser!.pts)}).`;
  return `${lead}. No sector's share moved ${MIN_SHARE_MOVE_PTS} pts or more ${since}.`;
}
