import type { NextRequest } from "next/server";
import { checkPulseBrief, generateBrief, STALE_ALERT_MS } from "@/lib/ai/cached-brief";
import { checkCronAuth } from "@/lib/cron-auth";

export const maxDuration = 120;

const errText = (err: unknown) => (err instanceof Error ? `${err.name}: ${err.message}` : String(err));

/**
 * Market brief health, for checking production with curl (needs CRON_SECRET):
 * the brief /pulse is showing and its age (`stale` past an hour), and with
 * `?generate=1` a timed generation that bypasses the cache (one Claude call;
 * nothing is stored). It loads /pulse rather than reading the cache itself:
 * the cache key differs between the page and route bundles.
 */
export async function GET(req: NextRequest) {
  const denied = checkCronAuth(req.headers.get("authorization"));
  if (denied) return denied;
  const out: Record<string, unknown> = { now: new Date().toISOString(), region: process.env.VERCEL_REGION ?? null };
  const t0 = Date.now();
  const pulse = await checkPulseBrief(req.nextUrl.origin);
  out.pulse = { ...pulse, stale: pulse.ageMin === null ? null : pulse.ageMin * 60_000 > STALE_ALERT_MS, ms: Date.now() - t0 };
  if (req.nextUrl.searchParams.get("generate") === "1") {
    const t1 = Date.now();
    try {
      const b = await generateBrief(1);
      out.generate = { ok: true, ms: Date.now() - t1, lead: b.lead };
    } catch (err) {
      out.generate = { ok: false, ms: Date.now() - t1, error: errText(err) };
    }
  }
  return Response.json(out, { headers: { "Cache-Control": "no-store" } });
}
