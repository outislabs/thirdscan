import type { SafetyCheck, SafetyResult } from "@/lib/safety";
import { makeSignal, severityFor, tokenLink } from "../build";
import { SIGNALS_CONFIG } from "../config";
import type { Severity, Signal, TokenLite } from "../types";

export interface RiskSample {
  token: TokenLite;
  safety: SafetyResult;
}

/** Short reason for the detail line: "Mint authority active", "Top 10 non-LP wallets hold 81.2% of supply". */
export function shortReason(c: SafetyCheck): string {
  if ((c.id === "mint" || c.id === "freeze") && c.status === "fail") return `${c.label} active`;
  return c.reason.split(/(?<=\.)\s/)[0].replace(/\.$/, "");
}

/** The failing checks first, then warnings: at most `n` short reasons. */
export function topReasons(safety: SafetyResult, n = 2): string[] {
  const pick = (status: SafetyCheck["status"]) => safety.checks.filter((c) => c.status === status && c.id !== "honeypot");
  return [...pick("fail"), ...pick("warn")].slice(0, n).map(shortReason);
}

/**
 * Trending tokens with a safety score below 40 (the same score the token page
 * shows), or flagged as a honeypot.
 */
export function detectRisks(samples: RiskSample[], now: number): Signal[] {
  const c = SIGNALS_CONFIG.risk;
  const out: Signal[] = [];
  for (const { token, safety } of samples) {
    const honeypot = safety.checks.some((x) => x.id === "honeypot" && x.status === "fail");
    const score = safety.score;
    let severity: Severity | null = honeypot ? "high" : null;
    if (!honeypot) {
      if (score === null) continue;
      severity = severityFor(score, c.severity, true);
    }
    if (!severity) continue;
    out.push(
      makeSignal(
        {
          type: "risk",
          severity,
          direction: "down",
          subject: { kind: "token", id: token.address, label: token.symbol, tokenAddress: token.address, imageUrl: token.imageUrl },
          text: honeypot
            ? "is trending and flagged as a possible honeypot"
            : `is trending with a safety score of ${score} out of 100`,
          detail: topReasons(safety).join(" · ") || "Few safety checks had data",
          metric: {
            label: "safety",
            value: score ?? 0,
            display: honeypot && score === null ? "Honeypot" : String(score),
            tone: "down",
          },
          link: tokenLink(token.address),
        },
        now,
      ),
    );
  }
  return out;
}
