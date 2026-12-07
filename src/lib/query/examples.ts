/** Example questions for Ask Thirdscan: each one runs on data Thirdscan has. Client-safe. */
export const ASK_EXAMPLES = [
  "AI tokens with over $1M liquidity, by volume",
  "Biggest 1h gainers with at least $100K liquidity",
  "New pools in the last 6 hours with buy pressure",
  "Tokenized stocks trading below their last close",
  "Memecoins up today with a safety score of 70+",
  "Small cap DeFi tokens with over $500K volume",
] as const;

export const askHref = (q: string) => `/ask?q=${encodeURIComponent(q)}`;
