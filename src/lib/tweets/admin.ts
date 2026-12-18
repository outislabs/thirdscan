import "server-only";

import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth/privy";
import { requireUser } from "@/lib/auth/server";
import { isMissingTable, SupabaseNotConfiguredError } from "@/lib/supabase/server";

/**
 * The tweet drafts admin: only Privy user IDs listed in TWEET_ADMIN_USER_IDS
 * (comma-separated "did:privy:…") get in. Everyone else, signed in or not,
 * gets a plain 404, so the routes don't reveal that they exist.
 */

const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

export const jsonNoStore = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });
const notFound = () => jsonNoStore({ error: "Not found." }, 404);

/** Admin user IDs from the environment. Empty when unset: then nobody is an admin. */
export function adminIds(env: Record<string, string | undefined> = process.env): Set<string> {
  return new Set(
    (env.TWEET_ADMIN_USER_IDS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^did:privy:[A-Za-z0-9]{1,64}$/.test(s)),
  );
}

export function adminRoute<C = unknown>(handler: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    const ids = adminIds();
    if (ids.size === 0) return notFound();
    try {
      const user = await requireUser(req);
      if (!ids.has(user.userId)) return notFound();
    } catch (err) {
      if (err instanceof AuthError) return notFound();
      throw err;
    }
    try {
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof SupabaseNotConfiguredError || isMissingTable(err)) {
        return jsonNoStore({ error: "Tweet drafts storage isn't set up. Apply the tweet_drafts migration." }, 503);
      }
      console.error(`[tweets admin] ${err instanceof Error ? `${err.name}: ${err.message}` : "unknown error"}`);
      return jsonNoStore({ error: "Something went wrong. Try again." }, 500);
    }
  };
}
