import { after, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/api";
import { runDueSignalsOnView } from "@/lib/signals/runner";
import { lastGoodCache } from "@/lib/last-good";
import { parseSignalQuery } from "@/lib/signals/query";
import { cursorFor, listSignals, READ_TIMEOUT_MS } from "@/lib/signals/store";
import type { Signal } from "@/lib/signals/types";
import { isMissingTable, SupabaseNotConfiguredError } from "@/lib/supabase/server";

export const maxDuration = 300;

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
    const parsed = parseSignalQuery(params);
    if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
    const { category, type, minSeverity, before, cursor, limit } = parsed.query;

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
