import "server-only";

import Anthropic from "@anthropic-ai/sdk";

/**
 * Server-only Anthropic client. The `server-only` import fails the build if
 * this module reaches a client bundle, so ANTHROPIC_API_KEY never reaches
 * the browser (same rule as the CoinGecko key).
 */

/** Claude Haiku 5.5. */
export const SUMMARY_MODEL = "claude-haiku-5-5";

/** Fail fast so a slow call can't hold up the page's AI card for long. */
const TIMEOUT_MS = 15_000;
const MAX_RETRIES = 1;

export class AiNotConfiguredError extends Error {
  constructor() {
    super("ANTHROPIC_API_KEY is not set. Add it to .env.local (see .env.example).");
    this.name = "AiNotConfiguredError";
  }
}

let client: Anthropic | null = null;

export function getAnthropic(): Anthropic {
  // Read the env var explicitly: in production we want this key only, not
  // whatever other credentials the SDK might discover on the host.
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new AiNotConfiguredError();
  client ??= new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: MAX_RETRIES });
  return client;
}
