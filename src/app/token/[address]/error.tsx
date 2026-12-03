"use client";

import Link from "next/link";

export default function TokenError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section role="alert" className="grid place-items-center py-24 text-center">
      <div className="max-w-md">
        <h1 className="text-2xl font-semibold tracking-tight">Couldn&apos;t load this token</h1>
        <p className="mt-2 text-sm text-muted">
          The data provider is busy or didn&apos;t respond. Try again in a few seconds.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <button onClick={reset} className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-background">
            Try again
          </button>
          <Link href="/" className="rounded-md bg-surface-2 px-4 py-2 text-sm hover:bg-border">
            Back to trending
          </Link>
        </div>
      </div>
    </section>
  );
}
