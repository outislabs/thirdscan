import Anthropic from "@anthropic-ai/sdk";
import { connection } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { SparkleIcon } from "@/components/icons";
import { Card, Skeleton } from "@/components/ui/card";
import { getMarketBrief, reportBriefAge, type MarketBrief } from "@/lib/ai/cached-brief";
import { splitFigure, updatedLabel } from "@/lib/format";

const TITLE = (
  <span className="flex items-center gap-2 text-[13px] font-medium text-accent">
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
          <time dateTime={brief.generatedAt}>{updatedLabel(brief.generatedAt, now)}</time> · not financial advice
        </span>
      }
    >
      <p className="text-[16px] leading-snug tracking-tight text-foreground sm:text-[19px]">{brief.lead}</p>
      {/* One divided row (a list on phones): no boxes inside the card. */}
      <dl className="mt-3 divide-y divide-border border-t border-border sm:mt-5 sm:grid sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {brief.stats.map((s) => {
          const { subject, figure } = splitFigure(s.value);
          return (
            <div key={s.id} className="py-3 sm:px-5 sm:pt-4 sm:pb-0 sm:first:pl-0 sm:last:pr-0">
              <dt className="label-caps truncate">{s.label}</dt>
              <dd className="mt-1 text-[15px] leading-tight font-medium sm:mt-1.5 sm:text-[18px]">
                {subject && <span className="mr-1.5">{subject}</span>}
                <span className={`num ${TONE[s.tone]}`}>{figure}</span>
              </dd>
              <dd className="mt-1 text-xs leading-snug text-muted">{s.note}</dd>
            </div>
          );
        })}
      </dl>
      <p className="mt-3 text-[11px] text-subtle sm:mt-4">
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
        <div className="mt-3 grid gap-2 sm:mt-5 sm:grid-cols-3 sm:gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2 py-1.5">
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
