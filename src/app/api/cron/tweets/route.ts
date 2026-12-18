import type { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api";
import { checkCronAuth } from "@/lib/cron-auth";
import { runDueTweets } from "@/lib/tweets/runner";
import { storageErrorResponse } from "../storage-error";

export const maxDuration = 120;

/**
 * Tweet drafts by hand, for checking with curl (needs CRON_SECRET). Drafts
 * are normally made by the signals cron; this route is for trying it out.
 *
 *   ?dry=1        build drafts from the live data and return them; nothing is saved
 *   ?force=1      make a batch now and save it, even if this slot has one
 *   ?templates=1  skip Claude and use the built-in templates
 *
 * Nothing is ever posted to X.
 */
export async function GET(req: NextRequest) {
  const denied = checkCronAuth(req.headers.get("authorization"));
  if (denied) return denied;
  const q = req.nextUrl.searchParams;
  try {
    const report = await runDueTweets({ dryRun: q.get("dry") === "1", force: q.get("force") === "1", useAi: q.get("templates") !== "1" });
    return Response.json(report, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return storageErrorResponse(err) ?? errorResponse(err);
  }
}
