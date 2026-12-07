import type { ReactNode } from "react";
import { AlertIcon } from "@/components/icons";

export function Card({
  title,
  action,
  children,
  className = "",
  accent = false,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Accent-tinted surface (the AI card). */
  accent?: boolean;
}) {
  return (
    <section className={`${accent ? "card-accent" : "card"} p-3.75 sm:p-6 ${className}`}>
      {(title || action) && (
        <header className="mb-3 flex min-h-8 sm:mb-4 flex-wrap items-center justify-between gap-x-3 gap-y-2">
          {title && <h2 className="text-[15px] font-medium tracking-tight">{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

/** Error or empty message inside a card. */
export function SectionError({ title, message }: { title: string; message: string }) {
  return (
    <div role="alert" className="flex items-start gap-3 text-sm">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">
        <AlertIcon size={16} />
      </span>
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-0.5 text-muted">{message}</p>
      </div>
    </div>
  );
}

/** Full-width error or empty state for a page section. */
export function StateCard({ title, message, tone = "error" }: { title: string; message: string; tone?: "error" | "empty" }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className="card grid place-items-center px-6 py-14 text-center">
      <span
        className={`grid size-11 place-items-center rounded-full ${tone === "error" ? "bg-warn/10 text-warn" : "bg-surface-2 text-muted"}`}
      >
        <AlertIcon size={20} />
      </span>
      <p className="mt-4 font-medium">{title}</p>
      <p className="mt-1 max-w-md text-sm text-muted">{message}</p>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`skeleton ${className}`} />;
}

export function CardSkeleton({ title, lines = 4, className = "" }: { title?: string; lines?: number; className?: string }) {
  return (
    <Card title={title} className={className}>
      <div className="space-y-3.5" aria-busy="true" aria-label={title ? `Loading ${title}` : "Loading"}>
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton key={i} className={`h-4 ${i % 2 ? "w-2/3" : "w-full"}`} />
        ))}
      </div>
    </Card>
  );
}
