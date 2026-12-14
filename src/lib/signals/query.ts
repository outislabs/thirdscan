import { intParam } from "@/lib/api";
import { parseCursor, type ListOptions } from "./store";
import { CATEGORY_BY_TYPE, type SignalCategory, type SignalType } from "./types";

const CATEGORIES: SignalCategory[] = ["tokens", "stocks", "risk", "market"];
const TYPES = Object.keys(CATEGORY_BY_TYPE) as SignalType[];
const SEVERITIES = ["medium", "high"] as const;

export type SignalQuery = Required<Pick<ListOptions, "limit">> & Pick<ListOptions, "category" | "type" | "minSeverity" | "before" | "cursor">;

/**
 * The shared query of /api/signals and /api/me/signals:
 * category, type, severity (a minimum), before, cursor, limit (1-100, default 50).
 */
export function parseSignalQuery(params: URLSearchParams): { ok: true; query: SignalQuery } | { ok: false; error: string } {
  const raw = params.get("category");
  const category = raw && raw !== "all" ? (raw as SignalCategory) : undefined;
  if (category && !CATEGORIES.includes(category)) return { ok: false, error: `Unknown category "${raw}"` };
  const type = (params.get("type") || undefined) as SignalType | undefined;
  if (type && !TYPES.includes(type)) return { ok: false, error: `Unknown type "${type}"` };
  const minSeverity = (params.get("severity") || undefined) as (typeof SEVERITIES)[number] | undefined;
  if (minSeverity && !SEVERITIES.includes(minSeverity)) return { ok: false, error: "severity must be medium or high" };
  const before = params.get("before") ?? undefined;
  if (before && !Number.isFinite(Date.parse(before))) return { ok: false, error: "before must be an ISO time" };
  const cursor = params.get("cursor") ?? undefined;
  if (cursor && !parseCursor(cursor)) return { ok: false, error: "cursor must be a nextCursor from this API" };
  const limit = intParam(params.get("limit"), { min: 1, max: 100 }) ?? 50;
  return { ok: true, query: { category, type, minSeverity, before, cursor, limit } };
}
