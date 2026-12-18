/**
 * Tweet drafts: every schedule and limit in one place. Pure data: safe to
 * import from server and client code.
 *
 * Drafts are only ever drafts. Nothing here posts to X: the admin page at
 * /admin/tweets opens X's composer with the text filled in, and the post is
 * sent by hand.
 */

export const TWEETS_CONFIG = {
  /**
   * Scheduled drafts for the slower stories (market pulse, sector rotation,
   * stocks, safety, the best recent signal): one batch per slot this long.
   * The signals cron (every 10 minutes) checks whether a slot is due.
   */
  scheduledEveryMinutes: 120,
  /** Drafts per scheduled batch. */
  draftsPerBatch: 3,

  /** A draft right away for each new high-priority signal of these types. */
  instant: {
    enabled: true,
    types: ["volume_spike", "whale_trade", "pressure", "liquidity_pulled", "holder_surge"] as const,
    /** Only signals detected this recently (a missed cron tick shouldn't draft stale news). */
    lookbackMinutes: 30,
    /** At most this many instant drafts per cron tick. */
    maxPerRun: 2,
  },

  /** Don't draft about the same token, sector or stock again within this window. */
  subjectCooldownHours: 12,
  /** Recent drafts read for de-duplication and kind rotation. */
  historyHours: 48,
  /** Drafts older than this are deleted. */
  retentionDays: 30,

  /** Safety flags only for trending tokens scoring at or below this (or flagged as honeypots). */
  safetyFlagMaxScore: 40,
  /** Off-hours stock moves smaller than this (abs %) aren't worth a tweet. */
  stockMoveMinPct: 3,
  /** Sector share shifts smaller than this (pts) aren't worth a tweet. */
  sectorShiftMinPts: 1,

  /** X counts every link as this many characters. */
  linkLength: 23,
  maxLength: 280,
  maxHashtags: 2,

  /** Links in tweets point here. Override with TWEET_SITE_URL (no trailing slash). */
  defaultSiteUrl: "https://thirdscan.com",
} as const;

export type InstantSignalType = (typeof TWEETS_CONFIG.instant.types)[number];
