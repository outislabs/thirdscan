import "server-only";

import { isMissingTable, SupabaseError, SupabaseNotConfiguredError } from "@/lib/supabase/server";

/** Readable responses for snapshot storage problems; null for anything else. */
export function storageErrorResponse(err: unknown): Response | null {
  if (err instanceof SupabaseNotConfiguredError) {
    return Response.json({ error: "Snapshot storage is not configured" }, { status: 500 });
  }
  if (isMissingTable(err)) {
    return Response.json(
      { error: "sector_snapshots table not found: apply supabase/migrations first" },
      { status: 500 },
    );
  }
  if (err instanceof SupabaseError) {
    console.error("[supabase]", err.status, err.code ?? "", err.message);
    return Response.json({ error: "Snapshot storage error" }, { status: 502 });
  }
  return null;
}
