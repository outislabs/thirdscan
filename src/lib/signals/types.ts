/** Signal shapes. Pure and client-safe. */

export type SignalType =
  | "volume_spike"
  | "pressure"
  | "new_pool"
  | "whale_trade"
  | "liquidity_pulled"
  | "holder_surge"
  | "off_hours_move"
  | "sector_shift"
  | "risk";

/** Feed filter groups. "market" signals only show under All. */
export type SignalCategory = "tokens" | "stocks" | "risk" | "market";

export const CATEGORY_BY_TYPE: Record<SignalType, SignalCategory> = {
  volume_spike: "tokens",
  pressure: "tokens",
  new_pool: "tokens",
  whale_trade: "tokens",
  holder_surge: "tokens",
  liquidity_pulled: "risk",
  risk: "risk",
  off_hours_move: "stocks",
  sector_shift: "market",
};

export type Severity = "low" | "medium" | "high";
export const SEVERITY_RANK: Record<Severity, number> = { low: 1, medium: 2, high: 3 };

export type MetricTone = "up" | "down" | "warn" | "accent" | "neutral";

/** The token a signal is about. */
export interface TokenLite {
  address: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
}

export interface SignalSubject {
  kind: "token" | "pool" | "stock" | "sector";
  /** Stable id used for de-duplication (pool address, token address, tx hash, …). */
  id: string;
  /** Short label shown in bold before the text: symbol, ticker or sector name. */
  label: string;
  /** Token address for avatars and links, when there is one. */
  tokenAddress: string | null;
  imageUrl: string | null;
}

export interface SignalMetric {
  label: string;
  value: number;
  /** Ready to show, e.g. "6.2×", "$412K", "−68%", "+3.1 pts". */
  display: string;
  tone: MetricTone;
}

export interface Signal {
  /** Storage key: unique per type, subject, cooldown window and severity. */
  key: string;
  type: SignalType;
  category: SignalCategory;
  severity: Severity;
  /** Buy/sell or up/down, when the type has a side (whale buy vs sell). */
  direction: "up" | "down" | null;
  subject: SignalSubject;
  /** Follows the subject label: "<label> <text>" is the plain-English sentence. */
  text: string;
  /** Secondary line with context (DEX, liquidity, wallet, …). */
  detail: string;
  metric: SignalMetric;
  /** ISO time the signal was detected. */
  detectedAt: string;
  /** Internal link: token page, stocks radar or sector rotation. */
  link: string;
}

/** The full sentence, e.g. "POPCAT 1h volume 6.2× its hourly average". */
export const signalSentence = (s: Pick<Signal, "subject" | "text">) => `${s.subject.label} ${s.text}`.trim();
