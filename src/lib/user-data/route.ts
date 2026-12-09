import "server-only";
import { NextResponse } from "next/server";
import { AuthError, type VerifiedUser } from "@/lib/auth/privy";
import { authErrorResponse, requireUser } from "@/lib/auth/server";
import { createRateLimiter } from "@/lib/rate-limit";
import { isMissingTable, SupabaseNotConfiguredError } from "@/lib/supabase/server";
import { LimitError } from "./store";

/**
 * Shared shell for `/api/me/*`: verify the Privy token, rate-limit per user,
 * and map failures to plain JSON errors. Responses are never cached.
 */

const NO_STORE = { "Cache-Control": "no-store" };

/** Per user, per server instance: plenty for clicking stars, not for scripting. */
const limiter = createRateLimiter([
  { windowMs: 60_000, max: 60 },
  { windowMs: 86_400_000, max: 2_000 },
]);

export class BadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BadRequestError";
  }
}

export const jsonNoStore = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/** The request body as JSON (max 8 KB), or a 400. */
export async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  if (text.length > 8_192) throw new BadRequestError("The request body is too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new BadRequestError("The request body isn't valid JSON.");
  }
}

export function userRoute<C = unknown>(handler: (req: Request, user: VerifiedUser, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      const user = await requireUser(req);
      const rate = limiter.consume(user.userId);
      if (!rate.ok) {
        return NextResponse.json(
          { error: `Too many requests. Try again in ${rate.retryAfterSeconds}s.` },
          { status: 429, headers: { ...NO_STORE, "Retry-After": String(rate.retryAfterSeconds) } },
        );
      }
      return await handler(req, user, ctx);
    } catch (err) {
      if (err instanceof AuthError) return authErrorResponse(err);
      if (err instanceof BadRequestError) return jsonNoStore({ error: err.message }, 400);
      if (err instanceof LimitError) return jsonNoStore({ error: err.message }, 409);
      if (err instanceof SupabaseNotConfiguredError || isMissingTable(err)) {
        return jsonNoStore({ error: "Saving isn't available right now." }, 503);
      }
      console.error(`[me] ${err instanceof Error ? `${err.name}: ${err.message}` : "unknown error"}`);
      return jsonNoStore({ error: "Something went wrong. Try again." }, 500);
    }
  };
}
