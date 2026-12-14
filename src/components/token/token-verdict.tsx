import { unstable_rethrow } from "next/navigation";
import type { NetworkId } from "@/lib/networks";
import { computeSafety, topNonLpShare } from "@/lib/safety";
import { loadSafetyInput, loadTokenPools, pickMainPool, type TokenCore } from "@/lib/token-data";
import { buildVerdict, tradingActivity, type VerdictPart } from "@/lib/token-report";
import { RATING_STYLE } from "./safety-gauge";

const TONE: Record<VerdictPart["tone"], string> = {
  up: "text-up",
  down: "text-down",
  warn: "text-warn",
  muted: "text-muted",
};

const BADGE: Record<string, string> = {
  lower: "border-up/30 bg-up/10 text-up",
  caution: "border-warn/30 bg-warn/10 text-warn",
  high: "border-down/30 bg-down/10 text-down",
  unknown: "border-border-strong bg-surface-2 text-muted",
};

/**
 * The report's verdict: rating and score, then what matters, built only from
 * the numbers in the sections below (no AI). Shares the page's cached loaders.
 */
export async function TokenVerdict({ network, token, now }: { network: NetworkId; token: TokenCore; now: number }) {
  let pools: Awaited<ReturnType<typeof loadTokenPools>> = [];
  try {
    pools = await loadTokenPools(network, token.address);
  } catch (err) {
    unstable_rethrow(err);
  }
  const input = await loadSafetyInput(network, token.address, now);
  const safety = computeSafety(input);
  const v = buildVerdict({
    safety,
    change24hPct: pickMainPool(pools, token.address)?.priceChange.h24 ?? null,
    volume24hUsd: token.volume24hUsd,
    top10HoldersPct: topNonLpShare(input.topHolders)?.pct ?? null,
    activity24h: tradingActivity(pools, token.address).h24,
  });

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2" aria-label="Verdict">
      <a href="#risk" className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-[13px] font-medium ${BADGE[v.rating]}`}>
        {RATING_STYLE[v.rating].label}
        {v.score !== null && <span className="num font-normal opacity-80">{v.score}/100</span>}
      </a>
      <p className="text-[14px] leading-relaxed">
        {v.parts.map((p, i) => (
          <span key={p.text}>
            {i > 0 && <span className="px-1.5 text-subtle">·</span>}
            <span className={TONE[p.tone]}>{p.text}</span>
          </span>
        ))}
      </p>
    </div>
  );
}

export function TokenVerdictSkeleton() {
  return (
    <div className="flex items-center gap-3" aria-busy="true" aria-label="Loading verdict">
      <div className="skeleton h-7 w-32 rounded-lg" />
      <div className="skeleton h-4 w-80 max-w-[50%]" />
    </div>
  );
}
