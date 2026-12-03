import { RateLimitError } from "@/lib/coingecko/errors";

/** User-facing title/message for a failed data section. Never includes raw error text. */
export function describeError(err: unknown, what: string): { title: string; message: string } {
  if (err instanceof RateLimitError) {
    return {
      title: "Rate limited by data provider",
      message: `Too many requests to CoinGecko. ${what} will load again in ~${err.retryAfter}s.`,
    };
  }
  return { title: `Couldn't load ${what.toLowerCase()}`, message: "The data provider didn't respond. Refresh to try again." };
}
