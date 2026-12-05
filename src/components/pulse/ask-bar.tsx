import Link from "next/link";
import { TokenSearch } from "@/components/token-search";

/**
 * Ask Thirdscan. For now it's token search (name, symbol or address); the
 * example prompts open the page that answers each one today. Plain-English
 * questions come with the AI step.
 */
const PROMPTS = [
  { label: "What's trending on Solana?", href: "/tokens" },
  { label: "Biggest off-hours stock moves", href: "/stocks" },
  { label: "Where is AI volume going?", href: "/sectors" },
  { label: "Trending tokens flagged as risky", href: "/pulse?feed=risk#signals" },
];

export function AskBar() {
  return (
    <section aria-label="Ask Thirdscan" className="card-accent p-3 sm:p-4">
      <TokenSearch variant="hero" shortcut placeholder="Ask Thirdscan · search any Solana token by name, symbol or address" />
      <div className="mt-3 flex gap-2 overflow-x-auto px-0.5 pb-0.5 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible">
        {PROMPTS.map((p) => (
          <Link
            key={p.label}
            href={p.href}
            className="shrink-0 rounded-full border border-border-strong bg-background/60 px-3 py-1.5 text-xs text-muted transition-colors hover:border-accent/40 hover:text-foreground"
          >
            {p.label}
          </Link>
        ))}
      </div>
    </section>
  );
}
