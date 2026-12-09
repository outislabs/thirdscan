import type { RestOptions } from "@/lib/supabase/server";

/**
 * Test double for the PostgREST calls the user store makes: `eq.` filters,
 * select, order, limit, insert (ignore-duplicates on the primary key),
 * PATCH and DELETE with `return=representation`. Records every call so tests
 * can check each one is scoped to a user.
 */
export function createFakeRest() {
  const tables: Record<string, Record<string, unknown>[]> = { watchlist: [], saved_screens: [] };
  const calls: { method: string; path: string }[] = [];
  let seq = 0;
  let clock = Date.parse("2026-12-09T00:00:00Z");

  async function rest<T>(path: string, opts: RestOptions = {}): Promise<T> {
    const method = opts.method ?? "GET";
    calls.push({ method, path });
    const [table, qs = ""] = path.split("?");
    const params = new URLSearchParams(qs);
    const rows = tables[table];
    if (!rows) throw new Error(`unknown table ${table}`);
    const filters = [...params.entries()].filter(([, v]) => v.startsWith("eq."));
    const match = (r: Record<string, unknown>) => filters.every(([k, v]) => String(r[k]) === v.slice(3));

    if (method === "GET") {
      let out = rows.filter(match);
      const order = params.get("order");
      if (order) {
        const [col, dir] = order.split(".");
        out = [...out].sort((a, b) => String(a[col]).localeCompare(String(b[col])) * (dir === "desc" ? -1 : 1));
      }
      const limit = Number(params.get("limit") ?? Infinity);
      return structuredClone(out.slice(0, limit)) as T;
    }
    if (method === "POST") {
      const body = { ...(opts.body as Record<string, unknown>) };
      clock += 1000;
      const now = new Date(clock).toISOString();
      if (table === "watchlist") {
        if (rows.some((r) => r.user_id === body.user_id && r.token_address === body.token_address)) return null as T;
        rows.push({ ...body, added_at: now });
        return null as T;
      }
      const row = { id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`, created_at: now, updated_at: now, ...body };
      rows.push(row);
      return structuredClone([row]) as T;
    }
    if (method === "PATCH") {
      const hit = rows.filter(match);
      for (const r of hit) Object.assign(r, opts.body);
      return structuredClone(hit) as T;
    }
    if (method === "DELETE") {
      const hit = rows.filter(match);
      tables[table] = rows.filter((r) => !match(r));
      return structuredClone(hit) as T;
    }
    throw new Error(`unsupported ${method}`);
  }

  return { rest, tables, calls };
}
