"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/brand";
import { CloseIcon, MenuIcon, SearchIcon } from "@/components/icons";
import { AccountButton } from "@/components/auth/account-button";
import { TokenSearch } from "@/components/token-search";
import { pageTitle } from "./page-titles";
import { SidebarContent } from "./sidebar";

/**
 * App frame: fixed sidebar on desktop (a drawer on mobile), a sticky blurred
 * top bar (desktop: breadcrumb, global ⌘K search, network; mobile: wordmark,
 * search and menu), then the page title and the page.
 */
const iconBtn = "grid size-10 place-items-center rounded-xl text-muted transition-colors hover:bg-surface-2 hover:text-foreground";

export function AppShell({ children, trendingRefreshSeconds }: { children: React.ReactNode; trendingRefreshSeconds: number }) {
  const pathname = usePathname();
  const { title, subtitle, section, crumb, inPage } = pageTitle(pathname, trendingRefreshSeconds);
  const [drawer, setDrawer] = useState(false);
  const [mobileSearch, setMobileSearch] = useState(false);

  // Close the drawer and the mobile search on navigation.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setDrawer(false);
    setMobileSearch(false);
  }

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [drawer]);

  return (
    <div className="min-h-full">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] border-r border-border bg-sidebar lg:block">
        <SidebarContent />
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setDrawer(false)}
            className="fade-in absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <div className="drawer-in-right absolute inset-y-0 right-0 w-[280px] max-w-[85vw] border-l border-border bg-sidebar shadow-2xl shadow-black/60">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setDrawer(false)}
              className="absolute top-6 right-3 grid size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-foreground"
            >
              <CloseIcon />
            </button>
            <SidebarContent onNavigate={() => setDrawer(false)} account={<AccountButton variant="drawer" onAction={() => setDrawer(false)} />} />
          </div>
        </div>
      )}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-black/75 backdrop-blur-xl">
          {/* Mobile: wordmark left, search and menu right. */}
          <div className="flex h-14 items-center pr-2 pl-4 sm:pl-6 lg:hidden">
            <Link href="/pulse" aria-label="Thirdscan" className="flex items-center">
              <Wordmark height={19} priority />
            </Link>
            <div className="ml-auto flex items-center">
              <button
                type="button"
                aria-label="Search"
                aria-expanded={mobileSearch}
                onClick={() => setMobileSearch((v) => !v)}
                className={`${iconBtn} ${mobileSearch ? "bg-surface-2 text-foreground" : ""}`}
              >
                <SearchIcon size={19} />
              </button>
              <button type="button" aria-label="Open menu" onClick={() => setDrawer(true)} className={iconBtn}>
                <MenuIcon size={20} />
              </button>
            </div>
          </div>
          {mobileSearch && (
            <div className="border-t border-white/[0.06] px-4 py-3 lg:hidden">
              <TokenSearch autoFocus />
            </div>
          )}

          {/* Desktop: breadcrumb, a centred global search (⌘K), network. */}
          <div className="mx-auto hidden h-14 max-w-[1400px] items-center gap-6 px-8 lg:flex">
            <p className="flex w-[300px] min-w-0 shrink-0 items-center gap-1.5 text-[13px] text-subtle">
              {section && (
                <>
                  <span className="shrink-0">{section}</span>
                  <span aria-hidden className="text-white/20">/</span>
                </>
              )}
              <span className="truncate text-foreground">{crumb}</span>
            </p>
            <div className="flex flex-1 justify-center">
              <TokenSearch shortcut className="w-full max-w-[520px]" />
            </div>
            <div className="flex w-[300px] shrink-0 items-center justify-end gap-2">
              {/* Names the network the data covers; not a connection status, so no live/green signal. */}
              <span className="inline-flex h-10 items-center gap-2 rounded-xl border border-border px-3 text-sm text-muted">
                <span aria-hidden className="size-1.5 rounded-full bg-accent" />
                Solana
              </span>
              <AccountButton />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] px-3 pt-4 pb-8 sm:px-6 sm:pt-5 sm:pb-10 lg:px-8 lg:pt-7">
          {inPage && (
            <div className="mb-5 lg:mb-7">
              <h1 className="text-[22px] leading-tight font-medium tracking-tight lg:text-[26px]">{title}</h1>
              <p className="mt-1 text-[13px] text-muted lg:text-sm">{subtitle}</p>
            </div>
          )}
          {children}
          <p className="mt-12 text-center text-xs text-subtle lg:hidden">
            Market data by{" "}
            <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer" className="text-muted underline underline-offset-2">
              CoinGecko
            </a>{" "}
            · Stock prices by{" "}
            <a href="https://finnhub.io" target="_blank" rel="noopener noreferrer" className="text-muted underline underline-offset-2">
              Finnhub
            </a>
          </p>
        </main>
      </div>
    </div>
  );
}
