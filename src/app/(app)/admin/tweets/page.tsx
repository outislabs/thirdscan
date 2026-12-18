import type { Metadata } from "next";
import { TweetDrafts } from "@/components/admin/tweet-drafts";

export const metadata: Metadata = { title: { absolute: "Thirdscan" }, robots: { index: false, follow: false } };

/**
 * Tweet drafts made from Thirdscan's data, for the admins in
 * TWEET_ADMIN_USER_IDS. Rendered in the browser: the drafts come from
 * /api/admin/tweets with the Privy access token, and anyone else sees
 * "page not found".
 */
export default function TweetDraftsPage() {
  return <TweetDrafts />;
}
