import { TWEETS_CONFIG as C } from "./config";

/**
 * Tweet text helpers: X's length count, cashtags, the final text with its
 * link, the checks every draft passes, and the composer link. Pure and
 * client-safe.
 */

/**
 * Length the way X counts it: a link is 23, most Latin text 1 per character,
 * everything else (emoji, CJK, most symbols) 2.
 */
export function tweetLength(text: string): number {
  let n = 0;
  const withoutLinks = text.replace(/https?:\/\/\S+/g, () => {
    n += C.linkLength;
    return "";
  });
  for (const ch of withoutLinks) {
    const cp = ch.codePointAt(0)!;
    const light =
      cp <= 0x10ff || (cp >= 0x2000 && cp <= 0x200d) || (cp >= 0x2010 && cp <= 0x201f) || (cp >= 0x2032 && cp <= 0x2037);
    n += light ? 1 : 2;
  }
  return n;
}

/** "$POPCAT" when the symbol makes a valid cashtag, otherwise the symbol as is. */
export function cashtag(symbol: string): string {
  return /^[A-Za-z][A-Za-z0-9_]{0,9}$/.test(symbol) ? `$${symbol}` : symbol;
}

/** Absolute link for a site path, from TWEET_SITE_URL or thirdscan.com. */
export function siteLink(path: string, siteUrl: string = C.defaultSiteUrl): string {
  return `${siteUrl.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Body, a blank line, then the link. */
export const withLink = (body: string, link: string) => `${body.trim()}\n\n${link}`;

/** Room left for the body once the link and the blank line before it are added. */
export const BODY_BUDGET = C.maxLength - C.linkLength - 2;

export type BodyProblem = "empty" | "too_long" | "link" | "mention" | "hashtags" | "advice" | "format" | "number";

const ADVICE =
  /\b(buy now|sell now|ape (in|into)|load(ing)? up|get in|don'?t miss|to the moon|moon(ing|shot)?|price target|will (pump|dump|moon|explode|rally|crash)|going to (pump|dump|moon)|guaranteed|financial advice|nfa|dyor|send it|lfg)\b/i;
const MARKDOWN = /```|\*\*|__|^\s*#{1,6}\s|\[[^\]]+\]\(/m;

/** Digits in `text` that don't appear in `data` (same rule as the market brief). */
export function unsupportedNumbers(text: string, data: string): string[] {
  const haystack = data.replace(/,/g, "");
  return (text.match(/\d[\d,]*(\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, "")).filter((n) => !haystack.includes(n));
}

/**
 * Problems with a tweet body (before the link is added), or [] when it can be
 * used. `data` is the story's facts as one string: every number in the body
 * must appear there.
 */
export function bodyProblems(body: string, data: string): BodyProblem[] {
  const out: BodyProblem[] = [];
  const text = body.trim();
  if (!text) return ["empty"];
  if (tweetLength(text) > BODY_BUDGET) out.push("too_long");
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|io|xyz|fun|app|so)\b/i.test(text)) out.push("link");
  if (/(^|[^\w])@\w/.test(text)) out.push("mention");
  if ((text.match(/(^|\s)#\w+/g) ?? []).length > C.maxHashtags) out.push("hashtags");
  if (ADVICE.test(text)) out.push("advice");
  if (MARKDOWN.test(text)) out.push("format");
  if (unsupportedNumbers(text, data).length > 0) out.push("number");
  return out;
}

/** X's composer with the text filled in. Opening it posts nothing: the user presses Post on X. */
export function composerUrl(text: string): string {
  return `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
}
