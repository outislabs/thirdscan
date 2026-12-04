import { countShort, duration, makeSignal, pctSigned, severityFor, tokenLink } from "../build";
import { SIGNALS_CONFIG } from "../config";
import type { Signal, TokenLite } from "../types";

/** A token's holder count at one moment (from `/tokens/{address}/info`). */
export interface HolderReading {
  tokenAddress: string;
  holders: number;
  /** Share of supply held by the top 10 wallets, %. */
  top10Pct: number | null;
  /** Epoch ms. */
  readAt: number;
}

export interface HolderSample {
  token: TokenLite;
  holders: number;
  top10Pct: number | null;
}

export function holderReadings(samples: HolderSample[], now: number): HolderReading[] {
  return samples.map((s) => ({ tokenAddress: s.token.address, holders: s.holders, top10Pct: s.top10Pct, readAt: now }));
}

/** Holder count jump vs an earlier reading 30 min to 6 h old. */
export function detectHolderSurges(samples: HolderSample[], previous: Map<string, HolderReading>, now: number): Signal[] {
  const c = SIGNALS_CONFIG.holderSurge;
  const out: Signal[] = [];
  for (const s of samples) {
    const prev = previous.get(s.token.address);
    if (!prev || prev.holders <= 0) continue;
    const gap = now - prev.readAt;
    if (gap < c.minGapMinutes * 60_000 || gap > c.maxGapMinutes * 60_000) continue;
    const increase = s.holders - prev.holders;
    if (increase < c.minIncrease) continue;
    const rel = increase / prev.holders;
    const severity = severityFor(rel, c.severity);
    if (!severity) continue;

    const parts = [`${s.holders.toLocaleString("en-US")} holders now (${pctSigned(rel * 100)})`];
    if (s.top10Pct !== null) {
      parts.push(
        prev.top10Pct !== null && Math.abs(prev.top10Pct - s.top10Pct) >= 1
          ? `top-10 share ${prev.top10Pct.toFixed(0)}% → ${s.top10Pct.toFixed(0)}%`
          : `top-10 share ${prev.top10Pct !== null ? "unchanged at " : ""}${s.top10Pct.toFixed(0)}%`,
      );
    }
    out.push(
      makeSignal(
        {
          type: "holder_surge",
          severity,
          direction: "up",
          subject: {
            kind: "token",
            id: s.token.address,
            label: s.token.symbol,
            tokenAddress: s.token.address,
            imageUrl: s.token.imageUrl,
          },
          text: `+${increase.toLocaleString("en-US")} holders in the last ${duration(gap)}`,
          detail: parts.join(" · "),
          metric: { label: "holders", value: increase, display: countShort(increase), tone: "up" },
          link: tokenLink(s.token.address),
        },
        now,
      ),
    );
  }
  return out;
}
