import { after, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/api";
import { checkCronAuth } from "@/lib/cron-auth";
import { checkPulseBrief } from "@/lib/ai/cached-brief";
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
export async function GET(req: NextRequest) {
  const denied = checkCronAuth(req.headers.get("authorization"));
  if (denied) return denied;

  if (req.nextUrl.searchParams.get("wait") === "1") {
    try {
      const report = await runDueSignals("manual");
      const brief = await checkPulseBrief(req.nextUrl.origin);
      return Response.json({ ...report, brief });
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
    // Warms the brief for this 30-minute slot and logs STALE past an hour.
    const brief = await checkPulseBrief(req.nextUrl.origin);
    console.log("[signals] market brief on /pulse", JSON.stringify(brief));
  });
  return Response.json({ accepted: true });
}
