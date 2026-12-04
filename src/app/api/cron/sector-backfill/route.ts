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
 * One-off (safe to re-run): estimate the last 30 days of sector volume from
 * token candles and save them as "estimated". Days that already have a row
 * are left alone. Call with `Authorization: Bearer $CRON_SECRET`; add
 * `?dry=1` to return the estimate without saving it.
 */
export async function GET(req: NextRequest) {
  const denied = checkCronAuth(req.headers.get("authorization"));
  if (denied) return denied;
  try {
    const result = await buildEstimatedHistory(DEFAULT_NETWORK, Date.now());
    const { snapshots, requested, failed, rateLimited } = result;
    if (snapshots.length === 0) {
      return Response.json(
        { error: "Too many candle requests failed; nothing saved. Try again later.", requested, failed, rateLimited },
        { status: rateLimited ? 429 : 502 },
      );
    }
    if (req.nextUrl.searchParams.get("dry") === "1") return Response.json({ dryRun: true, requested, failed, snapshots });
    await writeSnapshots(snapshots, { overwrite: false });
    revalidateTag(SNAPSHOTS_TAG, { expire: 0 });
    return Response.json({
      days: snapshots.length,
      from: snapshots[0].day,
      to: snapshots.at(-1)!.day,
      requested,
      failed,
    });
  } catch (err) {
    return storageErrorResponse(err) ?? errorResponse(err);
  }
}
