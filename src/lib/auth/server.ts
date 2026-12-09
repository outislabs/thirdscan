import "server-only";
import { NextResponse } from "next/server";
import { AuthError, bearerToken, privyConfigFromEnv, verifyAccessToken, type VerifiedUser } from "./privy";

/**
 * The signed-in user behind a request, from its `Authorization: Bearer`
 * Privy access token. Throws AuthError (401, or 503 when sign-in isn't
 * configured). Only `/api/me/*` routes use it: every page stays public.
 */
export function requireUser(req: Request): Promise<VerifiedUser> {
  return verifyAccessToken(bearerToken(req.headers.get("authorization")), privyConfigFromEnv());
}

/** JSON error for a failed sign-in check; never cached. */
export function authErrorResponse(err: AuthError): NextResponse {
  return NextResponse.json(
    { error: err.message, reason: err.reason },
    { status: err.status, headers: { "Cache-Control": "no-store", ...(err.status === 401 ? { "WWW-Authenticate": "Bearer" } : {}) } },
  );
}
