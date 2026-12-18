import { adminRoute, jsonNoStore } from "@/lib/tweets/admin";
import { setDraftStatus } from "@/lib/tweets/store";
import { TWEET_STATUSES, type TweetStatus } from "@/lib/tweets/types";

type Ctx = RouteContext<"/api/admin/tweets/[id]">;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** PATCH /api/admin/tweets/:id {status: "new" | "posted" | "dismissed"} -> the updated draft (admins only). */
export const PATCH = adminRoute<Ctx>(async (req, ctx) => {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return jsonNoStore({ error: "Unknown draft." }, 404);
  const text = await req.text();
  let status: unknown;
  try {
    status = text.length <= 1_024 ? (JSON.parse(text) as { status?: unknown })?.status : undefined;
  } catch {
    status = undefined;
  }
  if (typeof status !== "string" || !(TWEET_STATUSES as readonly string[]).includes(status)) {
    return jsonNoStore({ error: "Status must be new, posted or dismissed." }, 400);
  }
  const draft = await setDraftStatus(id, status as TweetStatus);
  return draft ? jsonNoStore({ draft }) : jsonNoStore({ error: "Unknown draft." }, 404);
});
