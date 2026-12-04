import "server-only";

import { supabaseRest } from "@/lib/supabase/server";
import type { SectorSnapshot } from "./sectors";

/** Snapshot rows live in Supabase (see supabase/migrations). */

const TABLE = "sector_snapshots";
export const SNAPSHOTS_TAG = "sector-snapshots";
/** Reads are cached briefly; the cron route invalidates the tag after writing. */
const READ_TTL = 300;

interface SnapshotRow {
  day: string;
  taken_at: string;
  estimated: boolean;
  total_volume_usd: number | string;
  sectors: SectorSnapshot["sectors"];
}

const fromRow = (r: SnapshotRow): SectorSnapshot => ({
  day: r.day,
  takenAt: r.taken_at,
  estimated: r.estimated,
  totalVolumeUsd: Number(r.total_volume_usd),
  sectors: r.sectors ?? {},
});

const toRow = (s: SectorSnapshot): SnapshotRow => ({
  day: s.day,
  taken_at: s.takenAt,
  estimated: s.estimated,
  total_volume_usd: s.totalVolumeUsd,
  sectors: s.sectors,
});

/** Snapshots from `sinceDay` (inclusive), oldest first. */
export async function readSnapshots(sinceDay: string): Promise<SectorSnapshot[]> {
  const rows = await supabaseRest<SnapshotRow[]>(
    `${TABLE}?select=day,taken_at,estimated,total_volume_usd,sectors&day=gte.${encodeURIComponent(sinceDay)}&order=day.asc`,
    { revalidate: READ_TTL, tags: [SNAPSHOTS_TAG] },
  );
  return rows.map(fromRow);
}

/**
 * Save snapshots. `overwrite` replaces existing days (the daily cron's live
 * capture, which should win over an estimate, and the backfill, which only
 * passes days without a live snapshot); otherwise existing days are left
 * alone (write-on-first-view).
 */
export async function writeSnapshots(snapshots: SectorSnapshot[], { overwrite }: { overwrite: boolean }) {
  if (snapshots.length === 0) return;
  await supabaseRest<null>(`${TABLE}?on_conflict=day`, {
    method: "POST",
    body: snapshots.map(toRow),
    prefer: `resolution=${overwrite ? "merge-duplicates" : "ignore-duplicates"},return=minimal`,
  });
}
