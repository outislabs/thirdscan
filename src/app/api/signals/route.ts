import { after, type NextRequest } from "next/server";
import { errorResponse, intParam } from "@/lib/api";
import { runDueSignalsOnView } from "@/lib/signals/runner";
import { lastGoodCache } from "@/lib/last-good";
import { cursorFor, listSignals, parseCursor, READ_TIMEOUT_MS } from "@/lib/signals/store";
import { CATEGORY_BY_TYPE, type Signal, type SignalCategory, type SignalType } from "@/lib/signals/types";
import { isMissingTable, SupabaseNotConfiguredError } from "@/lib/supabase/server";

export const maxDuration = 300;

const CATEGORIES: SignalCategory[] = ["tokens", "stocks", "risk", "market"];
const TYPES = Object.keys(CATEGORY_BY_TYPE) as SignalType[];
const SEVERITIES = ["medium", "high"] as const;

/** Last good first page per filter, served (with `stale`) if Supabase doesn't answer in 4s. */
const lastGood = lastGoodCache<Signal[]>();

/**
 * GET /api/signals?category=tokens&type=whale_trade&severity=high&cursor=<nextCursor>&limit=50
 *
 * Newest signals first. `severity` is a minimum (medium = medium and high).
 * Pass the response's `nextCursor` as `cursor` to page back through history;
 * `before=<ISO>` starts from a point in time instead. Viewing the feed
 * also nudges detection if a group is overdue (fallback for the cron job);
 * that runs after the response. If Supabase is slow, the first page falls
 * back to the last good copy with `stale` set to when it was read.
 */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  try {
    const raw = params.get("category");
    const category = raw && raw !== "all" ? (raw as SignalCategory) : undefined;
    if (category && !CATEGORIES.includes(category)) {
      return Response.json({ error: `Unknown category "${raw}"` }, { status: 400 });
    }
    const type = (params.get("type") || undefined) as SignalType | undefined;
    if (type && !TYPES.includes(type)) {
      return Response.json({ error: `Unknown type "${type}"` }, { status: 400 });
    }
    const minSeverity = (params.get("severity") || undefined) as (typeof SEVERITIES)[number] | undefined;
    if (minSeverity && !SEVERITIES.includes(minSeverity)) {
      return Response.json({ error: "severity must be medium or high" }, { status: 400 });
    }
    const before = params.get("before") ?? undefined;
    if (before && !Number.isFinite(Date.parse(before))) {
      return Response.json({ error: "before must be an ISO time" }, { status: 400 });
    }
    const cursor = params.get("cursor") ?? undefined;
    if (cursor && !parseCursor(cursor)) {
      return Response.json({ error: "cursor must be a nextCursor from this API" }, { status: 400 });
    }
    const limit = intParam(params.get("limit"), { min: 1, max: 100 }) ?? 50;

    after(runDueSignalsOnView);

    const load = () => listSignals({ category, type, minSeverity, before, cursor, limit, timeoutMs: READ_TIMEOUT_MS });
    const { value: signals, staleSince } =
      before || cursor
        ? { value: await load(), staleSince: null }
        : await lastGood(`${category ?? "all"}:${type ?? "any"}:${minSeverity ?? "low"}:${limit}`, load, {
          canFallBack: (err) => !(err instanceof SupabaseNotConfiguredError || isMissingTable(err)),
        });
    return Response.json(
      {
        signals,
        nextCursor: signals.length === limit ? cursorFor(signals[signals.length - 1]) : null,
        stale: staleSince === null ? null : new Date(staleSince).toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError || isMissingTable(err)) {
      return Response.json({ error: "Signal storage is not set up", signals: [], nextCursor: null }, { status: 503 });
    }
    return errorResponse(err);
  }
}
