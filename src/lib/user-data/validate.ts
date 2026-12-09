import { canonicalKey, validateFilters, type QueryFilters } from "@/lib/query/schema";

/**
 * Input checks for the per-user routes (watchlist, saved screens). Pure and
 * client-safe, so the UI can use the same limits. Anything from a request
 * body is untrusted: unknown fields are ignored, text is trimmed and capped.
 */

export const WATCHLIST_MAX = 100;
export const SCREENS_MAX = 50;
export const SCREEN_NAME_MAX = 60;
export const QUESTION_MAX = 280;

export interface WatchlistItem {
  address: string;
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  addedAt: string;
}

export type ScreenKind = "ask" | "screener";

export interface SavedScreen {
  id: string;
  name: string;
  kind: ScreenKind;
  question: string | null;
  filters: QueryFilters | null;
  createdAt: string;
  updatedAt: string;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Base58, 32-44 characters: the shape of a Solana mint address. */
export const isSolanaAddress = (v: unknown): v is string => typeof v === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v);

export const isScreenId = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Display text: control characters and angle brackets removed, spaces collapsed, capped. Empty is null. */
export function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max).trim() : null;
}

const cleanImage = (v: unknown): string | null =>
  typeof v === "string" && /^https:\/\/[^\s"'<>]+$/.test(v) && v.length <= 500 ? v : null;

export function parseWatchlistAdd(body: unknown): Parsed<Omit<WatchlistItem, "addedAt">> {
  if (!isObj(body)) return { ok: false, error: "Send a JSON object with the token's address." };
  if (!isSolanaAddress(body.address)) return { ok: false, error: "That isn't a Solana token address." };
  return {
    ok: true,
    value: { address: body.address, symbol: cleanText(body.symbol, 40), name: cleanText(body.name, 100), imageUrl: cleanImage(body.imageUrl) },
  };
}

export function parseScreenName(v: unknown): Parsed<string> {
  const name = cleanText(v, SCREEN_NAME_MAX);
  return name ? { ok: true, value: name } : { ok: false, error: `Give the screen a name (up to ${SCREEN_NAME_MAX} characters).` };
}

export interface ScreenInput {
  name: string;
  kind: ScreenKind;
  question: string | null;
  filters: QueryFilters | null;
}

/**
 * A screen to save. Screener screens need filters; Ask screens need the
 * question, the filters, or both. Filters go through the query validator and
 * are stored as it returns them, so a saved screen always opens cleanly.
 */
export function parseScreenInput(body: unknown): Parsed<ScreenInput> {
  if (!isObj(body)) return { ok: false, error: "Send a JSON object with the screen." };
  const name = parseScreenName(body.name);
  if (!name.ok) return name;
  if (body.kind !== "ask" && body.kind !== "screener") return { ok: false, error: 'kind must be "ask" or "screener".' };
  const question = body.kind === "ask" ? cleanText(body.question, QUESTION_MAX) : null;
  let filters: QueryFilters | null = null;
  if (body.filters !== undefined && body.filters !== null) {
    if (!isObj(body.filters)) return { ok: false, error: "filters must be an object." };
    const v = validateFilters(body.filters);
    if (v.issues.some((i) => i.field === "query")) return { ok: false, error: "The filters couldn't be read." };
    filters = JSON.parse(canonicalKey(v.filters)) as QueryFilters;
  }
  if (body.kind === "screener" && !filters) return { ok: false, error: "A Screener screen needs its filters." };
  if (body.kind === "ask" && !question && !filters) return { ok: false, error: "An Ask screen needs the question or its filters." };
  return { ok: true, value: { name: name.value, kind: body.kind, question, filters } };
}

/** Where a saved screen opens: Ask with the question (and edited filters), or the Screener. */
export function screenHref(s: Pick<SavedScreen, "kind" | "question" | "filters">): string {
  const params = new URLSearchParams();
  if (s.kind === "ask" && s.question) params.set("q", s.question);
  if (s.filters) params.set("f", canonicalKey(s.filters));
  return `/${s.kind === "ask" ? "ask" : "screener"}?${params}`;
}
