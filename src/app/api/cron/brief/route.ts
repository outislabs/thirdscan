import type { NextRequest } from "next/server";
import { checkCronAuth } from "@/lib/cron-auth";
import { generateBrief, loadCachedBrief } from "@/lib/ai/cached-brief";

export const maxDuration = 120;

const errText = (err: unknown) => (err instanceof Error ? `${err.name}: ${err.message}` : String(err));

/**
 * Market brief health, for checking production with curl (needs CRON_SECRET):
 * the cached brief's age, and with `?generate=1` a timed generation that
 * bypasses the cache (one Claude call; nothing is stored).
 */
export async function GET(req: NextRequest) {
  const denied = checkCronAuth(req.headers.get("authorization"));
  if (denied) return denied;
  const out: Record<string, unknown> = { now: new Date().toISOString(), region: process.env.VERCEL_REGION ?? null };
  const t0 = Date.now();
  try {
    const b = await loadCachedBrief();
    out.cached = { generatedAt: b.generatedAt, ageMin: Math.round((Date.now() - Date.parse(b.generatedAt)) / 60_000), readMs: Date.now() - t0 };
  } catch (err) {
    out.cached = { error: errText(err), readMs: Date.now() - t0 };
  }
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
