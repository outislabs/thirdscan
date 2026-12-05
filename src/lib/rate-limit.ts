/**
 * A small in-memory rate limiter: a sliding log of hits per key (an IP),
 * checked against several windows at once (e.g. 10 a minute and 100 a day).
 *
 * Per server instance, like the last-good cache: a deployment running several
 * instances allows a little more in total. Keys are evicted oldest first past
 * `maxKeys`, so memory stays bounded.
 */

export interface RateWindow {
  windowMs: number;
  max: number;
}

export type RateResult = { ok: true } | { ok: false; retryAfterSeconds: number };

export function createRateLimiter(windows: RateWindow[], { maxKeys = 10_000 }: { maxKeys?: number } = {}) {
  const longest = Math.max(...windows.map((w) => w.windowMs));
  const hits = new Map<string, number[]>();

  function recent(key: string, now: number): number[] {
    const list = (hits.get(key) ?? []).filter((t) => now - t < longest);
    if (list.length === 0) hits.delete(key);
    else hits.set(key, list);
    return list;
  }

  return {
    /** Records a hit if every window has room; otherwise says when to retry. */
    consume(key: string, now = Date.now()): RateResult {
      const list = recent(key, now);
      let wait = 0;
      for (const w of windows) {
        const inWindow = list.filter((t) => now - t < w.windowMs);
        if (inWindow.length >= w.max) wait = Math.max(wait, inWindow[inWindow.length - w.max] + w.windowMs - now);
      }
      if (wait > 0) return { ok: false, retryAfterSeconds: Math.max(Math.ceil(wait / 1000), 1) };
      hits.delete(key); // re-insert: Map order doubles as least-recently-used
      hits.set(key, [...list, now]);
      if (hits.size > maxKeys) hits.delete(hits.keys().next().value!);
      return { ok: true };
    },
  };
}

/** The caller's IP from proxy headers (Vercel sets x-forwarded-for), or "unknown". */
export function clientIp(headers: Pick<Headers, "get">): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}
