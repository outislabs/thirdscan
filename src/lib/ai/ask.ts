import "server-only";

import { unstable_cache } from "next/cache";
import { createRateLimiter } from "@/lib/rate-limit";
import { AskParseError, normalizeQuestion, parseQuestion, questionKey, type ParsedQuestion } from "./ask-parse";

/**
 * Cost control for Ask Thirdscan's Claude calls (parsing now, result
 * summaries next): identical inputs are cached for 10 minutes, and each IP
 * may make 10 uncached AI calls a minute and 100 a day.
 *
 * The limit is charged when this server doesn't know the answer is cached.
 * The cache itself is shared (Next data cache), so a call another instance
 * already cached can still be charged here: conservative, never generous.
 */

export const ASK_TTL_SECONDS = 10 * 60;
export const AI_LIMITS = [
  { windowMs: 60_000, max: 10 },
  { windowMs: 24 * 3_600_000, max: 100 },
];

export class AskRateLimitedError extends Error {
  constructor(public readonly retryAfterSeconds: number) {
    super(`Too many questions; try again in ${retryAfterSeconds}s`);
    this.name = "AskRateLimitedError";
  }
}

/** Builds the budget: a limiter plus this server's record of which cache keys it has filled. */
export function createAiBudget({ ttlMs = ASK_TTL_SECONDS * 1000, maxKnown = 2_000, now = Date.now, limits = AI_LIMITS } = {}) {
  const limiter = createRateLimiter(limits);
  const known = new Map<string, number>(); // cache key -> when it expires

  return async function withAiBudget<T>(ip: string, cacheKey: string, load: () => Promise<T>): Promise<T> {
    const expires = known.get(cacheKey);
    if (!(expires && expires > now())) {
      const r = limiter.consume(ip, now());
      if (!r.ok) throw new AskRateLimitedError(r.retryAfterSeconds);
    }
    const value = await load();
    known.delete(cacheKey);
    known.set(cacheKey, now() + ttlMs);
    if (known.size > maxKnown) known.delete(known.keys().next().value!);
    return value;
  };
}

/** One budget per server instance, shared by parsing and summaries. */
export const withAiBudget = createAiBudget();

/**
 * Query runs (CoinGecko calls, no AI) get their own, looser budget: a chip
 * edit or a crafted `f=` link can't spend the data budget without limit.
 */
export const QUERY_LIMITS = [
  { windowMs: 60_000, max: 30 },
  { windowMs: 24 * 3_600_000, max: 300 },
];
export const withQueryBudget = createAiBudget({ limits: QUERY_LIMITS });

/** Parses are cached per normalized question (case, spacing and trailing "?" ignored). */
const cachedParse = unstable_cache((key: string) => parseQuestion(key), ["ask-parse-v1"], { revalidate: ASK_TTL_SECONDS });

/**
 * The question as filters, from cache or Claude. Throws AskParseError for an
 * empty or unreadable question, AskRateLimitedError past the limit, and the
 * SDK's errors (or AiNotConfiguredError) when Claude is unavailable.
 */
export async function askParse(raw: string, ip: string): Promise<ParsedQuestion> {
  const question = normalizeQuestion(raw);
  if (!question) throw new AskParseError("empty"); // never charged
  const key = questionKey(question);
  const parsed = await withAiBudget(ip, `parse:${key}`, () => cachedParse(key));
  return { ...parsed, question };
}
