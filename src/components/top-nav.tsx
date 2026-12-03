"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { TokenSearch } from "@/components/token-search";

const LINKS = [
  { href: "/", label: "Tokens" },
  { href: "/stocks", label: "Stocks" },
  { href: "/sectors", label: "Sectors" },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function TopNav() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background/85 backdrop-blur">
      <nav className="mx-auto flex h-14 w-full max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span
            aria-hidden
            className="grid size-6 place-items-center rounded-md bg-accent text-xs font-bold text-background"
          >
            3
          </span>
          Thirdscan
        </Link>
        <ul className="flex items-center gap-1 text-sm">
          {LINKS.map(({ href, label }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-md px-3 py-1.5 transition-colors ${
                    active
                      ? "bg-surface-2 text-foreground"
                      : "text-muted hover:bg-surface hover:text-foreground"
                  }`}
                >
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
        <TokenSearch className="ml-auto hidden w-80 md:block" />
      </nav>
      <div className="border-t border-border px-4 py-2 md:hidden">
        <TokenSearch />
      </div>
    </header>
  );
}
