import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth/privy";
import { authErrorResponse, requireUser } from "@/lib/auth/server";

/** GET /api/me -> the signed-in user's Privy ID (Bearer access token required). */
export async function GET(req: Request) {
  try {
    const user = await requireUser(req);
    return NextResponse.json({ userId: user.userId }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof AuthError) return authErrorResponse(err);
    console.error(`[me] ${err instanceof Error ? err.message : "unknown error"}`);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
