import "server-only";

/**
 * Minimal Supabase REST (PostgREST) client for the server. Server-only:
 * SUPABASE_SERVICE_ROLE_KEY bypasses row level security, so it must never
 * reach the browser; the `server-only` import fails the build if this module
 * is pulled into client code.
 */

export class SupabaseError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    /** PostgREST error code, e.g. PGRST205 (table missing). */
    public readonly code?: string,
  ) {
    super(message);
    this.name = "SupabaseError";
  }
}

export class SupabaseNotConfiguredError extends SupabaseError {
  constructor() {
    super("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set (see .env.example).", 500);
    this.name = "SupabaseNotConfiguredError";
  }
}

/** The table doesn't exist yet: the migration hasn't been applied. */
export const isMissingTable = (e: unknown) =>
  e instanceof SupabaseError && (e.code === "PGRST205" || e.code === "42P01");

function config() {
  const url = process.env.SUPABASE_URL?.replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new SupabaseNotConfiguredError();
  return { url, key };
}

export interface RestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  /** PostgREST Prefer header, e.g. "resolution=merge-duplicates" or "return=representation". */
  prefer?: string;
  /** Seconds to keep a GET in the Next.js data cache (0 = no cache). */
  revalidate?: number;
  tags?: string[];
  /** Give up after this long (default 8s). Page reads use less so a slow database can't stall a render. */
  timeoutMs?: number;
}

/** Call `/rest/v1/{path}` and return parsed JSON (or null for empty bodies). */
export async function supabaseRest<T>(path: string, opts: RestOptions = {}): Promise<T> {
  const { url, key } = config();
  const { method = "GET", body, prefer, revalidate = 0, tags, timeoutMs = 8_000 } = opts;
  const res = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    ...(method === "GET" && revalidate > 0
      ? { next: { revalidate, tags } }
      : { cache: "no-store" as const }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) {
    let code: string | undefined;
    let message = `Supabase responded ${res.status}`;
    try {
      const err = JSON.parse(text) as { code?: string; message?: string };
      code = err.code;
      if (err.message) message = err.message;
    } catch {
      /* not JSON */
    }
    throw new SupabaseError(message, res.status, code);
  }
  return (text ? JSON.parse(text) : null) as T;
}
