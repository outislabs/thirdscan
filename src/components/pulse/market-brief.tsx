import Anthropic from "@anthropic-ai/sdk";
import { connection } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { SparkleIcon } from "@/components/icons";
import { Card, Skeleton } from "@/components/ui/card";
import { getMarketBrief, reportBriefAge, type MarketBrief } from "@/lib/ai/cached-brief";
import { formatAge } from "@/lib/format";

const TITLE = (
  <span className="flex items-center gap-2 text-[11px] font-medium tracking-[0.08em] text-accent uppercase">
    <SparkleIcon size={14} />
    AI market brief
  </span>
);

const TONE: Record<MarketBrief["stats"][number]["tone"], string> = {
  up: "text-up",
  down: "text-down",
  warn: "text-warn",
  neutral: "text-foreground",
};

/** Log the failure kind only: never prompt contents or the API key. */
function logFailure(err: unknown) {
  const kind =
    err instanceof Anthropic.APIError
      ? `${err.constructor.name}${err.status ? ` ${err.status}` : ""}`
      : err instanceof Error
        ? `${err.name}: ${err.message}`
        : "unknown";
  console.error(`[market-brief] unavailable: ${kind}`);
}

async function load() {
  await connection();
  try {
    const result = await getMarketBrief();
    reportBriefAge(result.value, "Pulse");
    return { result, now: Date.now() };
  } catch (err) {
    unstable_rethrow(err);
    logFailure(err);
    return { result: null, now: Date.now() };
  }
}

/**
 * Claude-written read of the market from the latest signal runs: a lead and
 * three stats. The stat values come from the data; Claude picks which ones
 * and says why. In its own Suspense boundary; any failure degrades to a line.
 */
export async function MarketBriefCard() {
  const { result, now } = await load();

  if (!result) {
    return (
      <Card title={TITLE} accent>
        <p className="text-sm text-muted">The market brief is unavailable right now. The signals below are live.</p>
      </Card>
    );
  }

  const { value: brief } = result;
  return (
    <Card
      title={TITLE}
      accent
      action={
        <span className="text-[11px] text-subtle">
          Updated <time dateTime={brief.generatedAt}>{formatAge(brief.generatedAt, now)}</time> ago · not financial advice
        </span>
      }
    >
      <p className="text-[17px] leading-snug tracking-tight text-foreground sm:text-[19px]">{brief.lead}</p>
      <dl className="mt-5 grid gap-2.5 sm:grid-cols-3">
        {brief.stats.map((s) => (
          <div key={s.id} className="rounded-[14px] border border-border bg-background/80 px-4 py-3.5">
            <dt className="label-caps truncate text-[10px]">{s.label}</dt>
            <dd className={`num mt-1.5 text-[17px] leading-tight font-medium sm:text-[19px] ${TONE[s.tone]}`}>{s.value}</dd>
            <dd className="mt-1 text-xs leading-snug text-muted">{s.note}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-[11px] text-subtle">
        Written by Claude Haiku 5.5 from Thirdscan&apos;s latest signals. Numbers come from the data, not the model.
      </p>
    </Card>
  );
}

export function MarketBriefSkeleton() {
  return (
    <Card title={TITLE} accent>
      <div aria-busy="true" aria-label="Loading market brief">
        <div className="space-y-2.5">
          <Skeleton className="h-4.5 w-full" />
          <Skeleton className="h-4.5 w-3/4" />
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2 rounded-xl border border-accent/10 px-4 py-3.5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-3 w-full" />
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
