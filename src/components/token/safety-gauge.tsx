import { THRESHOLDS, type Rating } from "@/lib/safety";

const TICKS = 49; // one every ~2.08 points; every 6th is a long tick
const START = 150; // degrees, SVG coords (0° = right, clockwise)
const SWEEP = 240;
const CX = 130;
const CY = 124;

export const RATING_STYLE: Record<Rating, { label: string; color: string }> = {
  lower: { label: "Lower risk", color: "var(--color-up)" },
  caution: { label: "Caution", color: "var(--color-warn)" },
  high: { label: "High risk", color: "var(--color-down)" },
  unknown: { label: "Not enough data", color: "var(--color-muted)" },
};

const bandColor = (v: number) =>
  v >= THRESHOLDS.ratingLower ? "var(--color-up)" : v >= THRESHOLDS.ratingCaution ? "var(--color-warn)" : "var(--color-down)";

function polar(r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)] as const;
}

/** Tick-mark gauge: ticks up to the score light up in their band colour; score large in the centre. */
export function SafetyGauge({ score, rating }: { score: number | null; rating: Rating }) {
  const style = RATING_STYLE[rating];
  const marker = score !== null ? polar(84, START + (SWEEP * score) / 100) : null;
  const arcStart = polar(84, START);
  const arcEnd = polar(84, START + SWEEP);

  return (
    <svg
      viewBox="0 0 260 200"
      className="mx-auto block w-full max-w-[300px]"
      role="img"
      aria-label={score === null ? "Safety score unavailable" : `Safety score ${score} of 100: ${style.label}`}
    >
      {Array.from({ length: TICKS }, (_, i) => {
        const v = (i / (TICKS - 1)) * 100;
        const deg = START + (SWEEP * i) / (TICKS - 1);
        const long = i % 6 === 0;
        const [x1, y1] = polar(long ? 96 : 99, deg);
        const [x2, y2] = polar(114, deg);
        const active = score !== null && v <= score;
        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={active ? bandColor(v) : "#ffffff17"}
            strokeOpacity={active ? 0.45 + 0.55 * (v / Math.max(score ?? 1, 1)) : 1}
            strokeWidth={long ? 2.4 : 1.8}
            strokeLinecap="round"
          />
        );
      })}
      {/* Inner track. */}
      <path
        d={`M${arcStart[0]},${arcStart[1]} A84,84 0 1 1 ${arcEnd[0]},${arcEnd[1]}`}
        fill="none"
        stroke="#ffffff0d"
        strokeWidth="6"
        strokeLinecap="round"
      />
      {marker && (
        <>
          <circle cx={marker[0]} cy={marker[1]} r="9" fill={style.color} opacity="0.18" />
          <circle cx={marker[0]} cy={marker[1]} r="4.5" fill={style.color} stroke="#08080a" strokeWidth="2" />
        </>
      )}
      <text x={CX} y={CY + 10} textAnchor="middle" className="fill-foreground tabular-nums" fontSize="56" fontWeight="300" letterSpacing="-1.5">
        {score ?? "—"}
      </text>
      <text x={CX} y={CY + 36} textAnchor="middle" fontSize="13" fontWeight="500" fill={style.color}>
        {style.label}
      </text>
      <text x={polar(120, START)[0] + 4} y={192} textAnchor="middle" className="num fill-subtle" fontSize="10">
        0
      </text>
      <text x={polar(120, START + SWEEP)[0] - 4} y={192} textAnchor="middle" className="num fill-subtle" fontSize="10">
        100
      </text>
    </svg>
  );
}
