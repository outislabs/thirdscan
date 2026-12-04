import "server-only";

import { isMissingTable, SupabaseError, SupabaseNotConfiguredError } from "@/lib/supabase/server";

/** Readable responses for storage problems (snapshots, signals); null for anything else. */
export function storageErrorResponse(err: unknown): Response | null {
  if (err instanceof SupabaseNotConfiguredError) {
    return Response.json({ error: "Storage (Supabase) is not configured" }, { status: 500 });
  }
  if (isMissingTable(err)) {
    return Response.json(
      { error: "Storage table not found: apply supabase/migrations first" },
      { status: 500 },
    );
  }
  if (err instanceof SupabaseError) {
    console.error("[supabase]", err.status, err.code ?? "", err.message);
    return Response.json({ error: "Storage error" }, { status: 502 });
  }
  return null;
}
