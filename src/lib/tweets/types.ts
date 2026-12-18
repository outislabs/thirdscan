/** Tweet draft shapes. Pure and client-safe. */

export const TWEET_KINDS = ["market_pulse", "sector_rotation", "stock_move", "safety_flag", "signal"] as const;
export type TweetKind = (typeof TWEET_KINDS)[number];

export const TWEET_STATUSES = ["new", "posted", "dismissed"] as const;
export type TweetStatus = (typeof TWEET_STATUSES)[number];

/** Why a draft was made: the 2-hourly batch, a high-priority signal, or a manual run. */
export type TweetSource = "scheduled" | "instant" | "manual";

/**
 * One thing worth tweeting about, built from Thirdscan's stored data. The
 * facts are already formatted: the writer (Claude or the template) repeats
 * them and never computes its own numbers.
 */
export interface TweetStory {
  kind: TweetKind;
  /** What the story is about, for the cooldown: "token:<address>", "sector:memes", "market". */
  subjectKey: string;
  /** Higher first when picking a batch. */
  priority: number;
  /** Plain facts, each "label: value". Everything the tweet may say. */
  facts: string[];
  /** Site path the tweet links to, e.g. "/token/<address>" or "/sectors". */
  path: string;
  /** The tweet body without its link, used when Claude is unavailable or its answer is rejected. */
  template: string;
  /** For drafts made from one signal: its storage key (one draft per signal). */
  signalKey?: string;
}

export interface TweetDraft {
  id: string;
  kind: TweetKind;
  source: TweetSource;
  /** The full tweet, link included. */
  text: string;
  link: string;
  subjectKey: string;
  /** The model that wrote it, or null for the template. */
  model: string | null;
  status: TweetStatus;
  createdAt: string;
  updatedAt: string;
}

export const KIND_LABEL: Record<TweetKind, string> = {
  market_pulse: "Market pulse",
  sector_rotation: "Sector rotation",
  stock_move: "Off-hours stock move",
  safety_flag: "Safety flag",
  signal: "Signal",
};
