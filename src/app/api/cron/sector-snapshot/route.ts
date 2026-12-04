import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api";
import { checkCronAuth } from "@/lib/cron-auth";
import { DEFAULT_NETWORK } from "@/lib/networks";
import { loadSectorOverview } from "@/lib/sectors/load-sectors";
import { snapshotFromOverview } from "@/lib/sectors/sectors";
import { SNAPSHOTS_TAG, writeSnapshots } from "@/lib/sectors/snapshot-store";
import { storageErrorResponse } from "../storage-error";

export const maxDuration = 60;

/**
 * Daily Vercel Cron (see vercel.json): capture today's sector volumes.
 * Replaces any row already saved for today (e.g. by write-on-first-view).
 */
export async function GET(req: NextRequest) {
  const denied = checkCronAuth(req.headers.get("authorization"));
  if (denied) return denied;
  try {
    const now = Date.now();
    const overview = await loadSectorOverview(DEFAULT_NETWORK);
    if (overview.totalVolume24hUsd <= 0) {
      return Response.json({ error: "No sector volume returned; nothing saved" }, { status: 502 });
    }
    const snapshot = snapshotFromOverview(overview, now);
    await writeSnapshots([snapshot], { overwrite: true });
    revalidateTag(SNAPSHOTS_TAG, { expire: 0 });
    return Response.json({ saved: snapshot.day, totalVolumeUsd: snapshot.totalVolumeUsd });
  } catch (err) {
    return storageErrorResponse(err) ?? errorResponse(err);
  }
}
