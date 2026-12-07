import Link from "next/link";
import type { ReactNode } from "react";

/** Summary tile: a caps label, the number, and one muted line under it. Links when given an href. */
export function StatTile({ label, value, sub, href }: { label: string; value: ReactNode; sub: ReactNode; href?: string }) {
  const body = (
    <>
      <p className="label-caps truncate">{label}</p>
      <p className="num mt-2 truncate text-[22px] leading-none font-medium tracking-tight sm:text-[24px]">{value}</p>
      <p className="mt-2 truncate text-xs text-muted">{sub}</p>
    </>
  );
  return href ? (
    <Link href={href} className="card min-w-0 px-3 py-3 transition-colors hover:border-border-strong sm:px-5 sm:py-4">
      {body}
    </Link>
  ) : (
    <div className="card min-w-0 px-3 py-3 sm:px-5 sm:py-4">{body}</div>
  );
}
