"use client";

import Link from "next/link";
import { AlertIcon } from "@/components/icons";

export default function TokenError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section role="alert" className="card grid place-items-center px-6 py-20 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-warn/10 text-warn">
        <AlertIcon size={22} />
      </span>
      <h2 className="mt-5 text-xl font-medium tracking-tight">Couldn&apos;t load this token</h2>
      <p className="mt-2 max-w-md text-sm text-muted">
        The data provider is busy or didn&apos;t respond. Try again in a few seconds.
      </p>
      <div className="mt-7 flex justify-center gap-2">
        <button
          onClick={reset}
          className="rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-background transition-colors hover:bg-[#b994ff]"
        >
          Try again
        </button>
        <Link href="/tokens" className="rounded-xl border border-border bg-surface-2 px-4 py-2.5 text-sm hover:border-border-strong">
          Back to trending
        </Link>
      </div>
    </section>
  );
}
