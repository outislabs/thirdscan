import "server-only";

import { timingSafeEqual } from "node:crypto";

/**
 * Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Returns an error
 * Response when the request isn't authorised, or null when it is.
 */
export function checkCronAuth(authorization: string | null, secret = process.env.CRON_SECRET): Response | null {
  if (!secret) return Response.json({ error: "CRON_SECRET is not set" }, { status: 500 });
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(authorization ?? "");
  const ok = given.length === expected.length && timingSafeEqual(given, expected);
  return ok ? null : Response.json({ error: "Unauthorized" }, { status: 401 });
}
