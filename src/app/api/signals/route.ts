import { after, type NextRequest } from "next/server";
import { errorResponse, intParam } from "@/lib/api";
import { runDueSignalsOnView } from "@/lib/signals/runner";
import { listSignals } from "@/lib/signals/store";
import type { SignalCategory } from "@/lib/signals/types";
import { isMissingTable, SupabaseNotConfiguredError } from "@/lib/supabase/server";

export const maxDuration = 300;

const CATEGORIES: SignalCategory[] = ["tokens", "stocks", "risk", "market"];

/**
 * GET /api/signals?category=tokens&before=<ISO>&limit=50
 *
 * Newest signals first. `before` pages back through history. Viewing the feed
 * also nudges detection if a group is overdue (fallback for the cron job);
 * that runs after the response.
 */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  try {
    const raw = params.get("category");
    const category = raw && raw !== "all" ? (raw as SignalCategory) : undefined;
    if (category && !CATEGORIES.includes(category)) {
      return Response.json({ error: `Unknown category "${raw}"` }, { status: 400 });
    }
    const before = params.get("before") ?? undefined;
    if (before && !Number.isFinite(Date.parse(before))) {
      return Response.json({ error: "before must be an ISO time" }, { status: 400 });
    }
    const limit = intParam(params.get("limit"), { min: 1, max: 100 }) ?? 50;

    after(runDueSignalsOnView);

    const signals = await listSignals({ category, before, limit });
    return Response.json(
      { signals, nextBefore: signals.length === limit ? signals[signals.length - 1].detectedAt : null },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError || isMissingTable(err)) {
      return Response.json({ error: "Signal storage is not set up", signals: [], nextBefore: null }, { status: 503 });
    }
    return errorResponse(err);
  }
}
