import Link from "next/link";
import { TokenSearch } from "@/components/token-search";
import { askHref } from "@/lib/query/examples";

/**
 * Ask Thirdscan on Pulse: a question goes to /ask; a token name, symbol or
 * address still finds the token. The example chips are real questions.
 */
const PROMPTS = [
  "What's trending on Solana?",
  "Biggest 1h gainers with at least $100K liquidity",
  "AI tokens with over $1M liquidity, by volume",
  "Memecoins up today with a safety score of 70+",
];

export function AskBar() {
  return (
    <section id="ask" aria-label="Ask Thirdscan" className="card scroll-mt-24 p-3 sm:p-4">
      <TokenSearch variant="hero" placeholder="Ask Thirdscan anything about Solana tokens, or search by name or address" placeholderShort="Ask about Solana tokens…" />
      <div className="-mr-3 mt-3 flex gap-2 overflow-x-auto px-0.5 pr-8 pb-0.5 [mask-image:linear-gradient(to_right,#000_80%,transparent)] [scrollbar-width:none] sm:mr-0 sm:flex-wrap sm:overflow-visible sm:pr-0.5 sm:[mask-image:none]">
        {PROMPTS.map((q) => (
          <Link
            key={q}
            href={askHref(q)}
            className="shrink-0 rounded-full border border-border-strong bg-background/60 px-3 py-1.5 text-xs text-muted transition-colors hover:border-white/20 hover:text-foreground"
          >
            {q}
          </Link>
        ))}
      </div>
    </section>
  );
}
