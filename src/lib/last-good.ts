/**
 * Keep the last successful result of a read in memory, and serve it when the
 * next read fails (a timeout, a 5xx). Per server instance: a cold instance
 * has nothing to fall back on, and the caller shows its error state.
 */

export interface LastGood<T> {
  value: T;
  /** When it was read (epoch ms); not null when serving a cached value. */
  staleSince: number | null;
}

export function lastGoodCache<T>(maxEntries = 32) {
  const entries = new Map<string, { value: T; at: number }>();

  return async function read(
    key: string,
    load: () => Promise<T>,
    { canFallBack = () => true, now = Date.now }: { canFallBack?: (err: unknown) => boolean; now?: () => number } = {},
  ): Promise<LastGood<T>> {
    try {
      const value = await load();
      entries.delete(key);
      entries.set(key, { value, at: now() });
      if (entries.size > maxEntries) entries.delete(entries.keys().next().value!);
      return { value, staleSince: null };
    } catch (err) {
      const hit = entries.get(key);
      if (!hit || !canFallBack(err)) throw err;
      return { value: hit.value, staleSince: hit.at };
    }
  };
}
