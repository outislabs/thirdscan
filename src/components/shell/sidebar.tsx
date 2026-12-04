"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoMark, SectorsIcon, StocksIcon, TokensIcon } from "@/components/icons";

const SECTIONS = [
  { label: "Overview", links: [{ href: "/", label: "Tokens", Icon: TokensIcon }] },
  {
    label: "Insights",
    links: [
      { href: "/stocks", label: "Stocks", Icon: StocksIcon },
      { href: "/sectors", label: "Sectors", Icon: SectorsIcon },
    ],
  },
] as const;

function isActive(pathname: string, href: string) {
  // Token pages belong to "Tokens".
  if (href === "/") return pathname === "/" || pathname.startsWith("/token/");
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Sidebar contents, shared by the fixed desktop sidebar and the mobile drawer. */
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <div className="flex h-full flex-col px-4 pt-6 pb-5">
      <Link href="/" onClick={onNavigate} className="flex items-center gap-2.5 px-2">
        <LogoMark />
        <span className="text-[19px] font-semibold tracking-tight">Thirdscan</span>
      </Link>
      <div className="mx-2 mt-6 border-t border-border" />

      <nav aria-label="Main" className="mt-5 flex-1 space-y-6">
        {SECTIONS.map((section) => (
          <div key={section.label}>
            <p className="label-caps px-3">{section.label}</p>
            <ul className="mt-2 space-y-1">
              {section.links.map(({ href, label, Icon }) => {
                const active = isActive(pathname, href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${
                        active
                          ? "bg-accent-soft text-foreground shadow-[inset_0_0_0_1px_#8fa2ff2e]"
                          : "text-muted hover:bg-surface-2 hover:text-foreground"
                      }`}
                    >
                      <Icon className={active ? "text-accent" : ""} />
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="panel px-4 py-3.5 text-xs leading-relaxed text-muted">
        Market data by{" "}
        <a
          href="https://www.coingecko.com/en/api"
          target="_blank"
          rel="noopener noreferrer"
          className="text-foreground underline decoration-border-strong underline-offset-2 hover:decoration-accent"
        >
          CoinGecko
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
