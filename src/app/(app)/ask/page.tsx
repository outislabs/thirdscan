import type { Metadata } from "next";
import { Suspense } from "react";
import { AskForm } from "@/components/ask/ask-form";
import { AskResults, AskResultsSkeleton, Examples } from "@/components/ask/ask-results";

export const metadata: Metadata = { title: "Ask Thirdscan" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Ask Thirdscan: a plain-English question becomes filters (Claude Haiku),
 * runs on live CoinGecko data through the query engine, and comes back as
 * ranked results with editable "Understood as" chips and a short AI
 * summary. `q` is the question; `f` holds edited filters (no AI parse).
 */
export default function AskPage({ searchParams }: PageProps<"/ask">) {
  return (
    <Suspense fallback={<AskShell question="" />}>
      <Ask searchParams={searchParams} />
    </Suspense>
  );
}

async function Ask({ searchParams }: Pick<PageProps<"/ask">, "searchParams">) {
  const sp = await searchParams;
  const q = (first(sp.q) ?? "").trim();
  const f = first(sp.f) || undefined;
  const asked = Boolean(q || f);
  return (
    <AskShell question={q} autoFocus={!asked}>
      {asked ? (
        <Suspense key={`${q}\n${f ?? ""}`} fallback={<AskResultsSkeleton />}>
          <AskResults q={q} f={f} />
        </Suspense>
      ) : (
        <section className="card space-y-5 p-3.75 sm:p-6">
          <div>
            <p className="text-[15px] text-foreground">Ask in plain English. Thirdscan turns the question into filters you can edit, runs them on live Solana market data and ranks what matches.</p>
            <p className="mt-1.5 text-sm text-muted">
              It can filter by sector, price change (5 minutes to 7 days), volume, liquidity, FDV, pool age, buy or sell pressure, holders, safety score and tokenized stocks vs their stock price.
            </p>
          </div>
          <Examples />
        </section>
      )}
    </AskShell>
  );
}

function AskShell({ question, autoFocus = false, children }: { question: string; autoFocus?: boolean; children?: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <AskForm key={question} question={question} autoFocus={autoFocus} />
      {children}
    </div>
  );
}
