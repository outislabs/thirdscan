import { Card } from "@/components/ui/card";

/** Placeholder until the AI summary is wired up. */
export function AiSummaryCard() {
  return (
    <Card title="AI summary" action={<span className="text-[11px] text-subtle">Coming soon</span>}>
      <p className="text-sm text-muted">A short plain-English summary of this token will appear here.</p>
    </Card>
  );
}
