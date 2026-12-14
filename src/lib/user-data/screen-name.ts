import { filterChips } from "@/lib/query/chips";
import type { QueryFilters } from "@/lib/query/schema";
import { cleanText, SCREEN_NAME_MAX, type ScreenKind } from "./validate";

/**
 * The name a Save box starts with: the question for Ask, else the filters
 * as their chips read ("sector = AI, 24h change > 10%"). Fits the name limit.
 * Client-safe.
 */
export function defaultScreenName(kind: ScreenKind, question: string | null, filters: QueryFilters): string {
  const chips = filterChips(filters).map((c) => c.label).join(", ");
  const text = cleanText(kind === "ask" && question ? question : chips, 500) ?? "Busiest tokens";
  return text.length > SCREEN_NAME_MAX ? `${text.slice(0, SCREEN_NAME_MAX - 1).trimEnd()}…` : text;
}

/** One line under a saved screen's name: the question (Ask) or the filters. */
export function screenSummary(s: { kind: ScreenKind; question: string | null; filters: QueryFilters | null }): string {
  if (s.kind === "ask" && s.question) return s.question;
  const chips = s.filters ? filterChips(s.filters).map((c) => c.label) : [];
  return chips.length ? chips.join(" · ") : "Busiest tokens";
}
