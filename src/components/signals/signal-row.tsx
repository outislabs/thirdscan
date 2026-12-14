import Link from "next/link";
import { formatAge } from "@/lib/format";
import { SEVERITY_RANK, type MetricTone, type Signal } from "@/lib/signals/types";

/** How each signal type is labelled and coloured. Shared by Pulse and /signals. */

type Tone = "accent" | "up" | "down" | "warn" | "neutral";

export function badgeFor(s: Pick<Signal, "type" | "direction">): { label: string; tone: Tone } {
  switch (s.type) {
    case "volume_spike":
      return { label: "Volume spike", tone: "accent" };
    case "pressure":
      return s.direction === "down" ? { label: "Sell pressure", tone: "down" } : { label: "Buy pressure", tone: "up" };
    case "new_pool":
      return { label: "New pool", tone: "neutral" };
    case "whale_trade":
      return s.direction === "down" ? { label: "Whale sell", tone: "down" } : { label: "Whale buy", tone: "up" };
    case "liquidity_pulled":
      return { label: "Liquidity pulled", tone: "down" };
    case "holder_surge":
      return { label: "Holder surge", tone: "up" };
    case "off_hours_move":
      return { label: "Off-hours move", tone: "warn" };
    case "sector_shift":
      return { label: "Sector shift", tone: "accent" };
    case "risk":
      return { label: "Risk", tone: "down" };
  }
}

const BADGE: Record<Tone, string> = {
  accent: "bg-accent/12 text-accent",
  up: "bg-up/12 text-up",
  down: "bg-down/12 text-down",
  warn: "bg-warn/12 text-warn",
  neutral: "bg-surface-3 text-muted",
};

const TICK: Record<Tone, string> = {
  accent: "bg-accent",
  up: "bg-up",
  down: "bg-down",
  warn: "bg-warn",
  neutral: "bg-muted",
};

const METRIC: Record<MetricTone, string> = {
  up: "text-up",
  down: "text-down",
  warn: "text-warn",
  accent: "text-accent",
  neutral: "text-foreground",
};

/** Severity as a three-step tick ruler (the safety gauge's motif). */
function SeverityTicks({ severity, tone }: { severity: Signal["severity"]; tone: Tone }) {
  const n = SEVERITY_RANK[severity];
  return (
    <span className="inline-flex items-end gap-[3px]" title={`${severity[0].toUpperCase()}${severity.slice(1)} severity`}>
      <span className="sr-only">{severity} severity</span>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          aria-hidden
          className={`w-[3px] rounded-full ${i < n ? TICK[tone] : "bg-border-strong"}`}
          style={{ height: 6 + i * 3 }}
        />
      ))}
    </span>
  );
}

export function TypeBadge({ signal }: { signal: Pick<Signal, "type" | "direction" | "severity"> }) {
  const { label, tone } = badgeFor(signal);
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={`inline-flex h-6 items-center rounded-md px-2 text-[12px] font-medium whitespace-nowrap ${BADGE[tone]}`}
      >
        {label}
      </span>
      <SeverityTicks severity={signal.severity} tone={tone} />
    </span>
  );
}

/** "76% buy": the figure in mono and coloured, a trailing word in quiet sans. */
function MetricValue({ display, className }: { display: string; className: string }) {
  const m = /^(\S+)\s+([A-Za-z][A-Za-z ]*)$/.exec(display);
  return (
    <span className="text-sm whitespace-nowrap">
      <span className={`num ${className}`}>{m ? m[1] : display}</span>
      {m && <span className="ml-1 text-[13px] text-muted">{m[2]}</span>}
    </span>
  );
}

/**
 * One signal: badge and severity, the sentence (subject in bold), a context
 * line, the key metric and how long ago. The whole row links to the token,
 * stock or sector page.
 */
export function SignalRow({
  signal: s,
  now,
  fresh = false,
  time,
}: {
  signal: Signal;
  now: number;
  fresh?: boolean;
  /** Shown instead of the age (a clock time in history), with a tooltip. */
  time?: { label: string; title: string };
}) {
  const age = formatAge(s.detectedAt, now);
  return (
    <li className={fresh ? "fade-in" : undefined}>
      <Link
        href={s.link}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-3.75 py-2.75 transition-colors sm:gap-x-4 sm:gap-y-2 sm:py-3.5 hover:bg-surface-2/60 sm:grid-cols-[150px_minmax(0,1fr)_auto_minmax(44px,auto)] sm:px-6"
      >
        <span className="col-span-2 sm:col-span-1">
          <TypeBadge signal={s} />
        </span>
        <span className="min-w-0">
          <span className="block text-[14px] leading-snug">
            <span className="font-semibold">{s.subject.label}</span> {s.text}
          </span>
          <span className="mt-0.5 block truncate text-[13px] text-muted">{s.detail}</span>
        </span>
        <span className="flex flex-col items-end gap-0.5 self-start sm:self-center">
          <MetricValue display={s.metric.display} className={METRIC[s.metric.tone]} />
          <span className="num text-[11px] whitespace-nowrap text-subtle sm:hidden">{time?.label ?? age}</span>
        </span>
        <time dateTime={s.detectedAt} title={time?.title} className="num hidden text-right text-xs whitespace-nowrap text-subtle sm:block">
          {time?.label ?? age}
        </time>
      </Link>
    </li>
  );
}
