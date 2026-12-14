import { parseSignalQuery } from "@/lib/signals/query";
import { cursorFor, listSignals, READ_TIMEOUT_MS } from "@/lib/signals/store";
import { userStore } from "@/lib/user-data/store";
import { BadRequestError, jsonNoStore, userRoute } from "@/lib/user-data/route";

/**
 * GET /api/me/signals -> signals about the signed-in user's watchlist tokens,
 * newest first. Same query as /api/signals (category, type, severity,
 * cursor, limit). `watching` is how many tokens the list covers.
 */
export const GET = userRoute(async (req, user) => {
  const parsed = parseSignalQuery(new URL(req.url).searchParams);
  if (!parsed.ok) throw new BadRequestError(parsed.error);
  const { limit } = parsed.query;
  const tokens = await userStore.watchlistAddresses(user.userId);
  const signals = await listSignals({ ...parsed.query, tokens, timeoutMs: READ_TIMEOUT_MS });
  return jsonNoStore({
    signals,
    nextCursor: signals.length === limit ? cursorFor(signals[signals.length - 1]) : null,
    stale: null,
    watching: tokens.length,
  });
});
