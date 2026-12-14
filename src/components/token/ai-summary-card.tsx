import Anthropic from "@anthropic-ai/sdk";
import { unstable_rethrow } from "next/navigation";
import { SparkleIcon } from "@/components/icons";
import { Card, Skeleton } from "@/components/ui/card";
import { getTokenSummary, type TokenSummary } from "@/lib/ai/cached-summary";
import { updatedLabel } from "@/lib/format";
import type { NetworkId } from "@/lib/networks";

const TITLE = (
  <span className="flex items-center gap-2 text-[13px] font-medium text-accent">
    <SparkleIcon size={14} />
    AI insight
  </span>
);

/** Log the failure kind only: never prompt contents or the API key. */
function logFailure(err: unknown) {
  const kind =
    err instanceof Anthropic.APIError
      ? `${err.constructor.name}${err.status ? ` ${err.status}` : ""}`
      : err instanceof Error
        ? err.name
        : "unknown";
  console.error(`[ai-summary] unavailable: ${kind}`);
}

async function loadSummary(network: NetworkId, address: string): Promise<TokenSummary | null> {
  try {
    return await getTokenSummary(network, address);
  } catch (err) {
    unstable_rethrow(err);
    logFailure(err);
    return null;
  }
}

/**
 * Claude-written summary of the token. Rendered in its own Suspense boundary
 * so the rest of the page never waits on it; any failure (rate limit,
 * timeout, refusal, rejected output, missing key) degrades to a message.
 */
export async function AiSummaryCard({ network, address, now }: { network: NetworkId; address: string; now: number }) {
  const summary = await loadSummary(network, address);

  if (!summary) {
    return (
      <Card title={TITLE} accent>
        <p className="text-sm text-muted">Summary unavailable right now.</p>
      </Card>
    );
  }

  return (
    <Card
      title={TITLE}
      accent
      action={<span className="text-[11px] text-muted">{updatedLabel(summary.generatedAt, now)}</span>}
    >
      <p className="max-w-[76ch] text-[16px] leading-relaxed text-foreground/90">{summary.text}</p>
    </Card>
  );
}

export function AiSummarySkeleton() {
  return (
    <Card title={TITLE} accent>
      <div className="space-y-3" aria-busy="true" aria-label="Loading AI insight">
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-11/12" />
        <Skeleton className="h-3.5 w-4/5" />
        <Skeleton className="h-3.5 w-2/3" />
      </div>
    </Card>
  );
}
