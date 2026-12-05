"use client";

import { useEffect, useState } from "react";

export interface ReportSectionLink {
  id: string;
  label: string;
}

/** Sticky list of the report's sections; the one in view is highlighted. Desktop only. */
export function ReportIndex({ sections }: { sections: ReportSectionLink[] }) {
  const [active, setActive] = useState(sections[0]?.id ?? "");

  useEffect(() => {
    const els = sections.map((s) => document.getElementById(s.id)).filter((el): el is HTMLElement => el !== null);
    // A section counts as "in view" once its top passes the upper third of the screen.
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-90px 0px -60% 0px" },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [sections]);

  return (
    <nav aria-label="Report sections" className="sticky top-[100px]">
      <p className="label-caps px-3">Report</p>
      <ol className="mt-3 space-y-0.5 border-l border-border">
        {sections.map((s, i) => {
          const on = s.id === active;
          return (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                aria-current={on ? "location" : undefined}
                className={`-ml-px flex items-center gap-2.5 border-l py-1.5 pl-3 text-[13px] transition-colors ${
                  on ? "border-accent text-foreground" : "border-transparent text-muted hover:text-foreground"
                }`}
              >
                <span className={`num text-[11px] ${on ? "text-accent" : "text-subtle"}`}>{String(i + 1).padStart(2, "0")}</span>
                {s.label}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
