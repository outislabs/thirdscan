import { formatPercent } from "@/lib/format";

export function Change({ value, className = "" }: { value: number | null; className?: string }) {
  const color = value === null || value === 0 ? "text-muted" : value > 0 ? "text-up" : "text-down";
  return <span className={`num ${color} ${className}`}>{formatPercent(value)}</span>;
}
