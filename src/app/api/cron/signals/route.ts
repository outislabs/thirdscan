import { after, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/api";
import { checkCronAuth } from "@/lib/cron-auth";
import { loadCachedBrief } from "@/lib/ai/cached-brief";
import { runDueSignals } from "@/lib/signals/runner";
import { storageErrorResponse } from "../storage-error";

/** Up to three detector groups back to back; the slow group can take a minute. */
export const maxDuration = 300;

/**
 * Signal detection, called every 10 minutes by the Supabase pg_cron job (see
 * supabase/cron/signals-schedule.sql) with `Authorization: Bearer $CRON_SECRET`.
 *
 * Answers right away and runs after the response, so the caller's short
 * timeout is never a problem. `?wait=1` runs first and returns the report
 * (for manual checks with curl).
 */
/**
 * Reads the market brief so a stale one (over 30 minutes old) starts
 * regenerating now, not when the next visitor happens to open Pulse.
 */
async function touchBrief() {
  try {
    const brief = await loadCachedBrief();
    console.log("[signals] market brief age", Math.round((Date.now() - Date.parse(brief.generatedAt)) / 60_000), "min");
  } catch (err) {
    console.error("[signals] market brief unavailable:", err instanceof Error ? err.message : err);
  }
}

export async function GET(req: NextRequest) {
  const denied = checkCronAuth(req.headers.get("authorization"));
  if (denied) return denied;

  if (req.nextUrl.searchParams.get("wait") === "1") {
    try {
      const report = await runDueSignals("manual");
      await touchBrief();
      return Response.json(report);
    } catch (err) {
      return storageErrorResponse(err) ?? errorResponse(err);
    }
  }

  after(async () => {
    try {
      const report = await runDueSignals("cron");
      console.log("[signals] cron run", JSON.stringify(report));
    } catch (err) {
      console.error("[signals] cron run failed:", err instanceof Error ? err.message : err);
    }
    await touchBrief();
  });
  return Response.json({ accepted: true });
}
