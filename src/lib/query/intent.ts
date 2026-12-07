/**
 * Search box routing: is this a question for Ask Thirdscan, or a token name
 * to look up? Addresses are handled before this. Pure and client-safe.
 */

const QUESTION_WORDS = /^(what|which|who|where|when|why|how|show|find|list|give|top|best|biggest|largest|most|any|are|is|tokens?|coins?|new|newest|stocks?|memes?|memecoins?|ai|defi|depin|rwa)\b/i;
const QUERY_HINTS = /[?%$\d]|\b(up|down|over|under|above|below|more|less|than|with|by|today|this week|gainers|losers|volume|liquidity|pressure|safety|market cap|mcap|fdv)\b/i;

export function looksLikeQuestion(input: string): boolean {
  const q = input.trim();
  if (!q) return false;
  const words = q.split(/\s+/);
  if (q.endsWith("?")) return true;
  if (words.length >= 4) return true;
  if (words.length === 1) return false; // a name, symbol or ticker
  return QUESTION_WORDS.test(q) || QUERY_HINTS.test(q);
}
