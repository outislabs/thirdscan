import { cleanText } from "@/lib/ai/summary-input";
import type { SignalCounts } from "@/lib/signals/store";
import type { SignalRuns } from "@/lib/signals/stats";
import { SEVERITY_RANK, type Signal, type SignalType } from "@/lib/signals/types";
import { BODY_BUDGET, cashtag, tweetLength } from "./compose";
import { TWEETS_CONFIG as C, type InstantSignalType } from "./config";
import type { TweetKind, TweetStory } from "./types";

/**
 * Tweet-worthy stories from what the signal engine already stored (its last
 * runs and recent signals). No CoinGecko calls. Every number is formatted
 * here, and each story carries a template so a draft never depends on Claude.
 * Pure: the runner reads storage and passes the data in.
 */

export interface StorySource {
  runs: SignalRuns;
  counts24h: SignalCounts;
  /** Recent signals, newest first. */
  signals: Signal[];
  now: number;
}

const usdFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumSignificantDigits: 3 });
const usd = (n: number) => usdFormat.format(n);
const int = (n: number) => n.toLocaleString("en-US");
const signedPct = (n: number, digits = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}%`;
const MAX_FIELD = 40;
const name = (s: string | null | undefined) => cleanText(s, MAX_FIELD);

const tokenPath = (address: string) => `/token/${encodeURIComponent(address)}`;

/** The first variant that fits a tweet with its link, longest first; the last one otherwise. */
const fit = (...variants: string[]) => variants.find((v) => tweetLength(v) <= BODY_BUDGET) ?? variants[variants.length - 1];

// ---------- market pulse ----------

export function marketPulseStory({ runs, counts24h }: StorySource): TweetStory | null {
  const sectors = runs.sectors.stats;
  if (!sectors || sectors.totalVolumeUsd <= 0 || counts24h.total === 0) return null;
  const top = [...sectors.sectors].sort((a, b) => b.sharePct - a.sharePct)[0];
  const vol = usd(sectors.totalVolumeUsd);
  const base = sectors.baseline?.totalVolumeUsd;
  const change = base && base > 0 ? signedPct(((sectors.totalVolumeUsd - base) / base) * 100) : null;
  const topName = top ? name(top.name) : null;

  const facts = [
    `Tracked Solana DEX volume, last 24h: ${vol}`,
    ...(change ? [`Change vs a day earlier: ${change}`] : []),
    ...(top && topName ? [`Largest sector: ${topName}, ${top.sharePct.toFixed(1)}% of tracked volume`] : []),
    `Signals detected in the last 24h: ${int(counts24h.total)}, of which ${int(counts24h.high)} high priority`,
  ];
  const lines = [
    `Tracked DEX volume: ${vol}${change ? ` (${change} vs a day earlier)` : ""}`,
    ...(top && topName ? [`${topName} leads with ${top.sharePct.toFixed(1)}% of volume`] : []),
    `${int(counts24h.total)} signals, ${int(counts24h.high)} high priority`,
  ];
  return {
    kind: "market_pulse",
    subjectKey: "market",
    priority: 1,
    facts,
    path: "/pulse",
    template: `Solana in the last 24h:\n\n${lines.join("\n")}`,
  };
}

// ---------- sector rotation ----------

export function sectorRotationStory({ runs }: StorySource): TweetStory | null {
  const sectors = runs.sectors.stats;
  if (!sectors?.baseline) return null;
  const moved = sectors.sectors
    .filter((s) => s.prevSharePct !== null)
    .map((s) => ({ s, change: s.sharePct - s.prevSharePct! }))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))[0];
  if (!moved || Math.abs(moved.change) < C.sectorShiftMinPts) return null;
  const n = name(moved.s.name);
  if (!n) return null;
  const pts = Math.abs(moved.change).toFixed(1);
  const dir = moved.change > 0 ? "up" : "down";
  const from = moved.s.prevSharePct!.toFixed(1);
  const to = moved.s.sharePct.toFixed(1);
  return {
    kind: "sector_rotation",
    subjectKey: `sector:${moved.s.id}`,
    priority: 3 + Math.min(Math.abs(moved.change) / 5, 1),
    facts: [
      `Sector: ${n}`,
      `Share of tracked Solana DEX volume: ${from}% a day earlier, ${to}% now`,
      `Change: ${dir} ${pts} percentage points in about a day`,
    ],
    path: "/sectors",
    template: `Rotation on Solana: ${n} went from ${from}% to ${to}% of tracked DEX volume in a day (${dir} ${pts} pts).`,
  };
}

// ---------- off-hours stock move ----------

export function stockMoveStory({ runs }: StorySource): TweetStory | null {
  const stocks = runs.slow.stats?.stocks;
  if (!stocks || stocks.marketOpen) return null;
  const m = stocks.movers[0];
  if (!m || Math.abs(m.movePct) < C.stockMoveMinPct) return null;
  const symbol = name(m.symbol);
  const asset = name(m.assetName) ?? m.ticker;
  if (!symbol) return null;
  const day = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "America/New_York" }).format(stocks.lastClose);
  const pct = Math.abs(m.movePct).toFixed(1);
  const side = m.movePct > 0 ? "above" : "below";
  return {
    kind: "stock_move",
    subjectKey: `token:${m.address}`,
    priority: 3 + Math.min(Math.abs(m.movePct) / 10, 1),
    facts: [
      `Tokenized stock on Solana: ${symbol} (${asset}, ticker ${m.ticker})`,
      `Token price vs the stock's ${day} close: ${pct}% ${side}`,
      "The US stock market is closed right now",
      ...(m.liquidityUsd ? [`Token liquidity: ${usd(m.liquidityUsd)}`] : []),
    ],
    path: "/stocks",
    template: `US market's shut, ${cashtag(symbol)} isn't.\n\nThe tokenized ${asset} is trading ${pct}% ${side} ${day}'s close on Solana.`,
  };
}

// ---------- safety flag ----------

export function safetyFlagStory({ runs }: StorySource): TweetStory | null {
  const watch = runs.slow.stats?.safetyWatch ?? [];
  const t = watch.find((w) => w.honeypot || (w.score !== null && w.score <= C.safetyFlagMaxScore));
  if (!t) return null;
  const symbol = name(t.symbol);
  if (!symbol) return null;
  const reasons = t.reasons.map((r) => cleanText(r, 90)?.replace(/\.+$/, "")).filter((r): r is string => !!r).slice(0, 2);
  const score = t.score !== null ? `${t.score}/100` : null;
  const tag = cashtag(symbol);
  const lead = t.honeypot
    ? `${tag} is trending on Solana and Thirdscan's checks flag it as a possible honeypot.`
    : `${tag} is trending on Solana with a safety score of ${score} on Thirdscan's checks.`;
  return {
    kind: "safety_flag",
    subjectKey: `token:${t.address}`,
    priority: t.honeypot ? 4 : 2 + (C.safetyFlagMaxScore - (t.score ?? 0)) / C.safetyFlagMaxScore,
    facts: [
      `Token: ${symbol}, trending on Solana`,
      ...(score ? [`Thirdscan safety score: ${score}`] : []),
      ...(t.honeypot ? ["Flagged by Thirdscan's checks as a possible honeypot"] : []),
      ...reasons.map((r) => `Flagged by Thirdscan's checks: ${r}`),
    ],
    path: tokenPath(t.address),
    template: fit(
      ...(reasons.length > 1 ? [`${lead}\n\nFlagged: ${reasons.join("; ")}.`] : []),
      ...(reasons.length ? [`${lead}\n\nFlagged: ${reasons[0]}.`] : []),
      lead,
    ),
  };
}

// ---------- one signal ----------

const SIGNAL_LEAD: Partial<Record<SignalType, (s: Signal) => string>> = {
  volume_spike: () => "Volume spike",
  whale_trade: (s) => (s.direction === "down" ? "Whale sell" : "Whale buy"),
  pressure: (s) => (s.direction === "down" ? "Sell pressure" : "Buy pressure"),
  liquidity_pulled: () => "Liquidity pulled",
  holder_surge: () => "Holder surge",
  new_pool: () => "New pool",
};

/** Signal types a scheduled batch may pick its "top signal" from (risk, sectors and stocks have their own stories). */
const STORY_SIGNAL_TYPES = new Set<SignalType>([...C.instant.types, "new_pool"]);

export function signalStory(s: Signal): TweetStory | null {
  const lead = SIGNAL_LEAD[s.type];
  const label = name(s.subject.label);
  const text = cleanText(s.text, 140);
  if (!lead || !label || !text) return null;
  const detail = (cleanText(s.detail, 160) ?? "")
    .split(" · ")
    // Wallet addresses aren't useful on X and pin a person; leave them on the site.
    .filter((p) => p && !/^Wallet\s/i.test(p))
    .slice(0, 3);
  const tag = cashtag(label);
  return {
    kind: "signal",
    subjectKey: s.subject.tokenAddress ? `token:${s.subject.tokenAddress}` : `${s.subject.kind}:${s.subject.id}`,
    priority: 1 + SEVERITY_RANK[s.severity],
    facts: [
      `Signal type: ${lead(s).toLowerCase()} (${s.severity} priority)`,
      `What happened: ${label} ${text}`,
      ...detail.map((d) => `Context: ${d}`),
      "Network: Solana",
    ],
    path: s.link.startsWith("/") ? s.link : "/signals",
    template: fit(
      ...detail.map((_, i) => `${lead(s)} on Solana\n\n${tag} ${text}\n${detail.slice(0, detail.length - i).join(" · ")}`),
      `${lead(s)} on Solana\n\n${tag} ${text}`,
    ),
    signalKey: s.key,
  };
}

/** The most notable recent signal for a scheduled batch: highest priority, then newest. */
export function topSignalStory({ signals, now }: StorySource, sinceMs: number): TweetStory | null {
  const best = signals
    .filter((s) => STORY_SIGNAL_TYPES.has(s.type) && s.severity !== "low" && Date.parse(s.detectedAt) >= now - sinceMs)
    .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || Date.parse(b.detectedAt) - Date.parse(a.detectedAt));
  for (const s of best) {
    const story = signalStory(s);
    if (story) return story;
  }
  return null;
}

/** High-priority signals that get a draft right away, newest first. */
export function instantSignals(signals: Signal[], now: number): Signal[] {
  const types = new Set<SignalType>(C.instant.types as readonly InstantSignalType[]);
  return signals.filter(
    (s) => s.severity === "high" && types.has(s.type) && Date.parse(s.detectedAt) >= now - C.instant.lookbackMinutes * 60_000,
  );
}

// ---------- picking a batch ----------

/** Every story the stored data supports right now, one per kind. */
export function buildStories(src: StorySource): TweetStory[] {
  return [
    topSignalStory(src, C.scheduledEveryMinutes * 60_000),
    sectorRotationStory(src),
    stockMoveStory(src),
    safetyFlagStory(src),
    marketPulseStory(src),
  ].filter((s): s is TweetStory => s !== null);
}

export interface RecentDraft {
  kind: TweetKind;
  subjectKey: string;
  /** Epoch ms. */
  createdAt: number;
}

/**
 * Up to `n` stories for a batch: skip subjects drafted inside the cooldown,
 * then prefer the kinds drafted least recently (so the feed rotates), then
 * the higher priority.
 */
export function pickStories(stories: TweetStory[], recent: RecentDraft[], now: number, n: number = C.draftsPerBatch): TweetStory[] {
  const cooldown = C.subjectCooldownHours * 3_600_000;
  const blocked = new Set(recent.filter((d) => now - d.createdAt < cooldown).map((d) => d.subjectKey));
  const lastByKind = new Map<TweetKind, number>();
  for (const d of recent) lastByKind.set(d.kind, Math.max(lastByKind.get(d.kind) ?? 0, d.createdAt));
  const out: TweetStory[] = [];
  const sorted = stories
    .filter((s) => !blocked.has(s.subjectKey))
    .sort((a, b) => (lastByKind.get(a.kind) ?? 0) - (lastByKind.get(b.kind) ?? 0) || b.priority - a.priority);
  for (const s of sorted) {
    if (out.length === n) break;
    // One draft per subject per batch (a token's signal and its safety flag are one story).
    if (!out.some((o) => o.subjectKey === s.subjectKey)) out.push(s);
  }
  return out;
}
