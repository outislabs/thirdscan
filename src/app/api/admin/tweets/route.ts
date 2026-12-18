import { adminRoute, jsonNoStore } from "@/lib/tweets/admin";
import { listDrafts } from "@/lib/tweets/store";
import { TWEET_STATUSES, type TweetStatus } from "@/lib/tweets/types";

/** GET /api/admin/tweets?status=new|posted|dismissed|all -> the newest drafts (admins only; 404 for everyone else). */
export const GET = adminRoute(async (req) => {
  const raw = new URL(req.url).searchParams.get("status") ?? "new";
  const status = raw === "all" || (TWEET_STATUSES as readonly string[]).includes(raw) ? (raw as TweetStatus | "all") : null;
  if (!status) return jsonNoStore({ error: "Unknown status." }, 400);
  return jsonNoStore({ drafts: await listDrafts(status, 60) });
});
