import { Card } from "@/components/ui/card";
import type { NetworkId } from "@/lib/networks";
import { computeSafety, type CheckStatus } from "@/lib/safety";
import { loadSafetyInput } from "@/lib/token-data";
import { SafetyGauge } from "./safety-gauge";

const STATUS: Record<CheckStatus, { label: string; className: string; path: string }> = {
  pass: { label: "Pass", className: "bg-up/12 text-up", path: "M6.5 12.5l3.5 3.5 7.5-8" },
  warn: { label: "Warning", className: "bg-warn/12 text-warn", path: "M12 7v6M12 16.5v.5" },
  fail: { label: "Fail", className: "bg-down/12 text-down", path: "M8 8l8 8M16 8l-8 8" },
  unknown: { label: "Unknown", className: "bg-surface-3 text-muted", path: "M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.4v.3M12 16.5v.5" },
};

function StatusIcon({ status }: { status: CheckStatus }) {
  const s = STATUS[status];
  return (
    <span role="img" aria-label={s.label} className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${s.className}`}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={s.path} />
      </svg>
    </span>
  );
}

export async function TokenSafety({ network, address, now }: { network: NetworkId; address: string; now: number }) {
  // loadSafetyInput tolerates failed sources; missing data becomes "unknown" checks.
  const result = computeSafety(await loadSafetyInput(network, address, now));

  return (
    <Card title="Safety score" action={<span className="num text-xs text-subtle">{result.checksUsed}/{result.checksTotal} checks</span>}>
      <div className="grid gap-6 md:grid-cols-[minmax(0,280px)_minmax(0,1fr)] md:items-start lg:gap-10">
      <div>
        <SafetyGauge score={result.score} rating={result.rating} />
        {result.forcedByHoneypot && (
          <p role="alert" className="mt-3 rounded-xl border border-down/25 bg-down/10 px-3 py-2 text-xs text-down">
            Flagged as a honeypot, so the rating is High risk regardless of score.
          </p>
        )}
      </div>
      <ul className="divide-y divide-border border-t border-border md:border-t-0">
        {result.checks.map((c) => (
          <li key={c.id} className="flex gap-3 py-3">
            <StatusIcon status={c.status} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-medium">{c.label}</span>
                <span className="num text-xs text-subtle">
                  {c.weight > 0 ? (c.status === "unknown" ? "n/a" : `${c.points}/${c.weight}`) : "flag"}
                </span>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">{c.reason}</p>
            </div>
          </li>
        ))}
      </ul>
      </div>
      <p className="mt-4 text-[11px] leading-relaxed text-subtle">
        Rule-based checks on public data. Pass = full points, warning = half, fail = none; unknown checks are left
        out. Not financial advice.
      </p>
    </Card>
  );
}

export function SafetySkeleton() {
  return (
    <Card title="Safety score">
      <div aria-busy="true" aria-label="Loading safety score">
        <div className="mx-auto grid aspect-[260/200] w-full max-w-[300px] place-items-center">
          <div className="skeleton size-40 rounded-full opacity-60" />
        </div>
        <div className="mt-5 space-y-4">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex gap-3">
              <div className="skeleton size-6 rounded-full" />
              <div className="flex-1 space-y-2">
                <div className="skeleton h-3 w-1/2" />
                <div className="skeleton h-2.5 w-4/5" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
