/**
 * Every signal threshold, schedule and limit in one place. Pure data: safe to
 * import from server and client code.
 *
 * Severity ladders are [low, medium, high]: the first value is also the
 * trigger, so a reading below it produces no signal at all.
 */

export const SIGNALS_CONFIG = {
  /** Pool 1h volume vs its average hour before that (up to 23 prior hours). */
  volumeSpike: {
    minH1VolumeUsd: 25_000,
    /** Pools need this many full hours before the current one for a fair baseline. */
    minPriorHours: 2,
    /** Multiples of the prior hourly average. */
    severity: [3, 5, 10],
  },

  /** 1h buy/sell imbalance by unique wallets (harder to inflate than trade counts). */
  pressure: {
    minH1Trades: 100,
    minH1VolumeUsd: 20_000,
    minWallets: 40,
    /** Share of wallets on the dominant side. */
    severity: [0.7, 0.8, 0.9],
  },

  /** Pools created in the last hour with real liquidity (megafilter). */
  newPool: {
    minLiquidityUsd: 50_000,
    maxAgeMinutes: 60,
    /** A real launch trades; a pool with liquidity and no trades is usually a placeholder. */
    minH1Trades: 5,
    /** Real launches have sellers within the hour; fake-liquidity pools only show buys. */
    minUniqueSellers: 3,
    /** 1h volume must be at least this share of stated liquidity (fake pools trade ~0.5%). */
    minVolumeToLiquidity: 0.1,
    /** Liquidity can't honestly exceed ~2x the token's FDV (one side is the token itself). */
    maxLiquidityToFdv: 2,
    /** Without an FDV to compare, liquidity above this in a pool under an hour old is treated as bogus. */
    maxLiquidityUsd: 50_000_000,
    /** New tokens using a major coin's symbol are impersonations, not launches of the real thing. */
    impersonatedSymbols: ["SOL", "WSOL", "BTC", "WBTC", "ETH", "WETH", "USDC", "USDT", "BCH", "BNB", "XRP", "JUP", "BONK"],
    severity: [50_000, 250_000, 1_000_000],
  },

  /** Single large swaps in the busiest trending pools. */
  whaleTrade: {
    minUsd: 25_000,
    /** The trade must also be large for the pool it hit. */
    minShareOfLiquidity: 0.02,
    /** On the first run (no previous run time), look back this far. */
    lookbackMinutes: 60,
    severity: [25_000, 100_000, 500_000],
  },

  /** Liquidity drop beyond what the price move explains (see detectLiquidityPulled). */
  liquidityPulled: {
    minPrevLiquidityUsd: 50_000,
    minGapMinutes: 10,
    maxGapMinutes: 360,
    /** Fraction of liquidity gone, after adjusting for price. */
    severity: [0.3, 0.5, 0.75],
  },

  /** Holder count jump vs an earlier reading. */
  holderSurge: {
    minIncrease: 500,
    minGapMinutes: 30,
    maxGapMinutes: 360,
    /** Relative increase. */
    severity: [0.1, 0.25, 0.5],
  },

  /** Tokenized stock vs the stock's last close while the US market is shut (abs %). */
  offHoursMove: {
    /** Moves at or above this get their own signal (medium from 5%, high from 10%). */
    severity: [3, 5, 10],
    individualMinPct: 5,
    /** Moves from 3% up to individualMinPct are summed up in one digest signal per run. */
    digestMinPct: 3,
  },

  /** Sector share of tracked volume vs the previous live daily snapshot. */
  sectorShift: {
    /** Percentage points (abs). */
    severity: [3, 5, 8],
    /** An overtake is only reported when both sectors hold at least this share. */
    minShareForOvertakePct: 5,
    /** The baseline snapshot must be at least this old. */
    minBaselineAgeHours: 18,
  },

  /** Trending tokens with a low safety score (same score as the token page). */
  risk: {
    /** Scores below these are low / medium / high severity. */
    severity: [40, 30, 20],
  },

  /**
   * After a signal, the same type on the same subject is suppressed for this
   * long unless the new one is more severe. null = once per subject (e.g. a
   * trade or a pool launch only happens once).
   */
  cooldownMinutes: {
    volume_spike: 120,
    pressure: 120,
    new_pool: null,
    whale_trade: null,
    liquidity_pulled: 360,
    holder_surge: 360,
    off_hours_move: null, // subject already includes the close it's measured from
    sector_shift: 1440,
    risk: 1440,
  },

  /** How often each group of detectors runs (minutes). */
  schedule: {
    /** Trending pools, new pools, whale trades, liquidity readings. */
    fastMinutes: 10,
    /** Safety + holder checks on trending tokens, stocks radar. */
    slowMinutes: 30,
    /** Sector overview (~110 calls when its cache is cold). */
    sectorMinutes: 180,
  },

  /** How much each run looks at. */
  scope: {
    trendingPages: 2,
    /** Trending pools (by 1h volume) whose trades are scanned for whales. */
    whalePools: 10,
    /** Trending tokens that get a safety and holder check. */
    riskTokens: 15,
  },

  /** CoinGecko monthly budget guard. */
  budget: {
    monthlyCredits: 500_000,
    /** Check usage (`/key`, 1 call) at most this often. */
    checkEveryMinutes: 60,
    /**
     * Fast-run interval while the month's projected usage is above a share of
     * the budget. The 30-minute and 3-hour groups keep their own schedules.
     */
    slowdown: [
      { aboveShare: 0.8, minutes: 15 },
      { aboveShare: 0.9, minutes: 20 },
    ],
  },

  retention: {
    signalsDays: 14,
    readingsHours: 24,
  },
} as const;

export type SignalsConfig = typeof SIGNALS_CONFIG;
