import type { ReactNode } from "react";

export function Card({
  title,
  action,
  children,
  className = "",
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-lg border border-border bg-surface ${className}`}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          {title && <h2 className="text-sm font-medium">{title}</h2>}
          {action}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function SectionError({ title, message }: { title: string; message: string }) {
  return (
    <div role="alert" className="text-sm">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-muted">{message}</p>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded bg-surface-2 ${className}`} />;
}

export function CardSkeleton({ title, lines = 4, className = "" }: { title?: string; lines?: number; className?: string }) {
  return (
    <Card title={title} className={className}>
      <div className="space-y-3" aria-busy="true" aria-label={title ? `Loading ${title}` : "Loading"}>
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton key={i} className={`h-4 ${i % 2 ? "w-2/3" : "w-full"}`} />
        ))}
      </div>
    </Card>
  );
}
