import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api";
import { checkCronAuth } from "@/lib/cron-auth";
import { DEFAULT_NETWORK } from "@/lib/networks";
import { buildEstimatedHistory } from "@/lib/sectors/history";
import { SNAPSHOTS_TAG, writeSnapshots } from "@/lib/sectors/snapshot-store";
import { storageErrorResponse } from "../storage-error";

export const maxDuration = 120;

/**
 * Estimate the last 30 days of sector volume from token candles, calibrated
 * to the first live snapshot, and save them as "estimated". Safe to re-run:
 * it replaces earlier estimates (recalibrating them) but never a day that
 * has a live snapshot. Call with `Authorization: Bearer $CRON_SECRET`; add
 * `?dry=1` to return the estimate without saving it.
 */
export async function GET(req: NextRequest) {
  const denied = checkCronAuth(req.headers.get("authorization"));
  if (denied) return denied;
  try {
    const result = await buildEstimatedHistory(DEFAULT_NETWORK, Date.now());
    const { snapshots, calibration, requested, failed, rateLimited } = result;
    if (!calibration) {
      return Response.json(
        { error: "Couldn't build a calibrated estimate; nothing saved. Try again later.", requested, failed, rateLimited },
        { status: rateLimited ? 429 : 502 },
      );
    }
    if (req.nextUrl.searchParams.get("dry") === "1") {
      return Response.json({ dryRun: true, requested, failed, calibration, snapshots });
    }
    if (snapshots.length === 0) return Response.json({ days: 0, calibration, requested, failed });
    // Only days without a live snapshot are in `snapshots`, so overwriting replaces estimates only.
    await writeSnapshots(snapshots, { overwrite: true });
    revalidateTag(SNAPSHOTS_TAG, { expire: 0 });
    return Response.json({
      days: snapshots.length,
      from: snapshots[0].day,
      to: snapshots.at(-1)!.day,
      calibration,
      requested,
      failed,
    });
  } catch (err) {
    return storageErrorResponse(err) ?? errorResponse(err);
  }
}
