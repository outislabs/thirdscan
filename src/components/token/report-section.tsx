import type { ReactNode } from "react";

/** One numbered section of the token report: a heading line, a short "why it matters", then its card(s). */
export function ReportSection({ id, n, title, why, children }: { id: string; n: number; title: string; why: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="min-w-0 scroll-mt-24">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 px-1">
        <span className="num text-xs text-accent">{String(n).padStart(2, "0")}</span>
        <h2 id={`${id}-title`} className="text-[17px] font-medium tracking-tight">
          {title}
        </h2>
        <p className="text-[13px] text-muted">{why}</p>
      </div>
      {children}
    </section>
  );
}
