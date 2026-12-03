import { Card } from "@/components/ui/card";
import type { NetworkId } from "@/lib/networks";
import { computeSafety, type CheckStatus, type Rating } from "@/lib/safety";
import { loadSafetyInput } from "@/lib/token-data";

const RATING: Record<Rating, { label: string; className: string }> = {
  lower: { label: "Lower risk", className: "text-up border-up/40" },
  caution: { label: "Caution", className: "text-warn border-warn/40" },
  high: { label: "High risk", className: "text-down border-down/40" },
  unknown: { label: "Not enough data", className: "text-muted border-border" },
};

const STATUS: Record<CheckStatus, { icon: string; label: string; className: string }> = {
  pass: { icon: "✓", label: "Pass", className: "bg-up/15 text-up" },
  warn: { icon: "!", label: "Warning", className: "bg-warn/15 text-warn" },
  fail: { icon: "✕", label: "Fail", className: "bg-down/15 text-down" },
  unknown: { icon: "?", label: "Unknown", className: "bg-surface-2 text-muted" },
};

export async function TokenSafety({ network, address, now }: { network: NetworkId; address: string; now: number }) {
  // loadSafetyInput tolerates failed sources; missing data becomes "unknown" checks.
  const result = computeSafety(await loadSafetyInput(network, address, now));
  const rating = RATING[result.rating];

  return (
    <Card title="Safety score">
      <div className="flex items-center gap-4">
        <div className="text-4xl font-semibold tabular-nums">
          {result.score ?? "—"}
          <span className="text-base font-normal text-subtle">/100</span>
        </div>
        <div className="space-y-1">
          <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium ${rating.className}`}>
            {rating.label}
          </span>
          <p className="text-xs text-muted">
            Based on {result.checksUsed} of {result.checksTotal} checks
          </p>
        </div>
      </div>
      {result.forcedByHoneypot && (
        <p role="alert" className="mt-3 rounded-md bg-down/10 px-3 py-2 text-xs text-down">
          Flagged as a honeypot, so the rating is High risk regardless of score.
        </p>
      )}
      <ul className="mt-4 space-y-3">
        {result.checks.map((c) => {
          const s = STATUS[c.status];
          return (
            <li key={c.id} className="flex gap-3">
              <span
                aria-label={s.label}
                className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${s.className}`}
              >
                {s.icon}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium">{c.label}</span>
                  <span className="text-xs text-subtle tabular-nums">
                    {c.weight > 0 ? (c.status === "unknown" ? "n/a" : `${c.points}/${c.weight}`) : "flag"}
                  </span>
                </div>
                <p className="text-xs text-muted">{c.reason}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-[11px] leading-relaxed text-subtle">
        Rule-based checks on public data. Pass = full points, warning = half, fail = none; unknown checks are left
        out. Not financial advice.
      </p>
    </Card>
  );
}
