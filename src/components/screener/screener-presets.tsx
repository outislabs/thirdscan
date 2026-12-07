import Link from "next/link";
import { matchingPreset, SCREENER_PRESETS } from "@/lib/query/screener";
import { encodeFilters, type QueryFilters } from "@/lib/query/schema";

/** Ready-made screens; the one the current filters match is marked. Plain links, so each is a shareable URL. */
export function ScreenerPresets({ filters }: { filters: QueryFilters | null }) {
  const active = filters ? matchingPreset(filters)?.id : undefined;
  return (
    <nav aria-label="Preset screens" className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
      <ul className="flex gap-2 sm:flex-wrap">
        {SCREENER_PRESETS.map((p) => {
          const on = p.id === active;
          return (
            <li key={p.id} className="shrink-0">
              <Link
                href={`/screener?f=${encodeURIComponent(encodeFilters(p.filters))}`}
                scroll={false}
                title={p.description}
                aria-current={on ? "true" : undefined}
                className={`block rounded-lg border px-3 py-1.5 text-[13px] whitespace-nowrap transition-colors ${
                  on ? "border-white/25 bg-surface-3 text-foreground" : "border-border-strong bg-surface text-muted hover:border-white/20 hover:text-foreground"
                }`}
              >
                {p.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
