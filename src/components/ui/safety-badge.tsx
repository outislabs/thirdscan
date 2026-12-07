import { THRESHOLDS } from "@/lib/safety";

/** A safety score in a small box, coloured by rating; a dash when not scored. */
export function SafetyBadge({ score }: { score: number | null }) {
  if (score === null) {
    return (
      <span aria-label="Not scored" className="num inline-block w-9 text-center text-xs text-subtle">
        –
      </span>
    );
  }
  const tone = score >= THRESHOLDS.ratingLower ? "text-up" : score >= THRESHOLDS.ratingCaution ? "text-warn" : "text-down";
  return (
    <span aria-label={`Safety score ${score}`} className={`num inline-grid h-6 w-9 place-items-center rounded-md border border-border bg-surface-2 text-xs ${tone}`}>
      {score}
    </span>
  );
}
