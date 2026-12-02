/**
 * Error types thrown by the CoinGecko client. These carry no secrets and are
 * safe to inspect anywhere (route handlers map them to HTTP responses).
 */

export class CoinGeckoError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    /** CoinGecko error code from the body, e.g. 10005, when present. */
    public readonly code?: number,
  ) {
    super(message);
    this.name = "CoinGeckoError";
  }
}

/** HTTP 429 after retries were exhausted. */
export class RateLimitError extends CoinGeckoError {
  constructor(
    message: string,
    /** Seconds the caller should wait before retrying. */
    public readonly retryAfter: number,
  ) {
    super(message, 429);
    this.name = "RateLimitError";
  }
}

/** Endpoint not available on the current plan (error code 10005). */
export class PlanRestrictedError extends CoinGeckoError {
  constructor(message: string, status: number) {
    super(message, status, 10005);
    this.name = "PlanRestrictedError";
  }
}

export class NotFoundError extends CoinGeckoError {
  constructor(message: string) {
    super(message, 404);
    this.name = "NotFoundError";
  }
}

export function isRateLimitError(e: unknown): e is RateLimitError {
  return e instanceof RateLimitError;
}
