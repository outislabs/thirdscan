"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "@/components/brand";

interface NavItem {
  label: string;
  /** null = not built yet: shown disabled with a "Soon" tag, never a dead link. */
  href: string | null;
  /** Other paths that belong to this item (token pages belong to Tokens). */
  match?: (pathname: string) => boolean;
}

const SECTIONS: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [
      { label: "Pulse", href: "/pulse" },
      { label: "Screener", href: "/screener" },
      { label: "Watchlist", href: "/watchlist" },
    ],
  },
  {
    label: "Insights",
    items: [
      { label: "Tokens", href: "/tokens", match: (p) => p === "/tokens" || p.startsWith("/token/") },
      { label: "Stocks radar", href: "/stocks" },
      { label: "Sector rotation", href: "/sectors" },
    ],
  },
  {
    label: "Tools",
    items: [
      { label: "Ask Thirdscan", href: "/ask" },
      { label: "Signals", href: "/signals" },
    ],
  },
];

function isActive(pathname: string, item: NavItem) {
  if (!item.href) return false;
  if (item.match) return item.match(pathname);
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

const itemClass = "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm";

/** Sidebar contents, shared by the fixed desktop sidebar and the mobile drawer. */
export function SidebarContent({ onNavigate, account }: { onNavigate?: () => void; account?: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="flex h-full flex-col px-4 pt-6 pb-5">
      <Link href="/pulse" onClick={onNavigate} aria-label="Thirdscan" className="flex h-8 items-center px-2">
        <Wordmark height={21} priority />
      </Link>

      <nav aria-label="Main" className="mt-9 flex-1 space-y-6 overflow-y-auto">
        {SECTIONS.map((section) => (
          <div key={section.label}>
            <p className="label-caps px-3">{section.label}</p>
            <ul className="mt-2 space-y-0.5">
              {section.items.map((item) => {
                if (!item.href) {
                  return (
                    <li key={item.label}>
                      <span aria-disabled="true" className={`${itemClass} cursor-default text-subtle`}>
                        <span aria-hidden className="size-1.5 rounded-full bg-border-strong" />
                        {item.label}
                        <span className="ml-auto rounded-md border border-border px-1.5 py-px text-[10px] tracking-wide text-subtle uppercase">
                          Soon
                        </span>
                      </span>
                    </li>
                  );
                }
                const active = isActive(pathname, item);
                return (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={`${itemClass} transition-colors ${
                        active
                          ? "bg-surface-2 text-foreground shadow-[inset_0_0_0_1px_#ffffff0f]"
                          : "text-muted hover:bg-surface-2 hover:text-foreground"
                      }`}
                    >
                      <span
                        aria-hidden
                        className={`size-1.5 rounded-full ${active ? "bg-accent shadow-[0_0_0_3px_#a97cff2e]" : "bg-subtle"}`}
                      />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {account && <div className="mt-5">{account}</div>}
      <div className={`panel ${account ? "mt-3" : "mt-5"} px-4 py-3.5 text-xs leading-relaxed text-muted`}>
        Market data by{" "}
        <a
          href="https://www.coingecko.com/en/api"
          target="_blank"
          rel="noopener noreferrer"
          className="text-foreground underline decoration-border-strong underline-offset-2 hover:decoration-accent"
        >
          CoinGecko API
        </a>
        . Stock prices by{" "}
        <a
          href="https://finnhub.io"
          target="_blank"
          rel="noopener noreferrer"
          className="text-foreground underline decoration-border-strong underline-offset-2 hover:decoration-accent"
        >
          Finnhub
        </a>
        .
      </div>
    </div>
  );
}
