"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CloseIcon, LogoMark, MenuIcon, SearchIcon } from "@/components/icons";
import { TokenSearch } from "@/components/token-search";
import { pageTitle } from "./page-titles";
import { SidebarContent } from "./sidebar";

/**
 * App frame: fixed sidebar on desktop (a drawer on mobile), sticky top bar
 * with the page title, search and network pill, then the page.
 */
export function AppShell({ children, trendingRefreshSeconds }: { children: React.ReactNode; trendingRefreshSeconds: number }) {
  const pathname = usePathname();
  const { title, subtitle } = pageTitle(pathname, trendingRefreshSeconds);
  // Pulse has its own search (the Ask Thirdscan bar), which takes the shortcut.
  const pageHasSearch = pathname === "/pulse";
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
          <div className="drawer-in absolute inset-y-0 left-0 w-[280px] max-w-[85vw] border-r border-border bg-sidebar shadow-2xl shadow-black/60">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setDrawer(false)}
              className="absolute top-6 right-3 grid size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-foreground"
            >
              <CloseIcon />
            </button>
            <SidebarContent onNavigate={() => setDrawer(false)} />
          </div>
        </div>
      )}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-3 px-4 sm:px-6 lg:h-[76px] lg:px-8">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setDrawer(true)}
              className="-ml-1 grid size-10 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-foreground lg:hidden"
            >
              <MenuIcon size={20} />
            </button>
            <Link href="/pulse" className="flex items-center gap-2 lg:hidden">
              <LogoMark size={26} />
              <span className="font-semibold tracking-tight">Thirdscan</span>
            </Link>

            <div className="hidden min-w-0 lg:block">
              <h1 className="truncate text-[22px] font-medium tracking-tight">{title}</h1>
              <p className="truncate text-[13px] text-muted">{subtitle}</p>
            </div>

            <div className="ml-auto flex items-center gap-2">
              {!pageHasSearch && <TokenSearch shortcut className="hidden w-[340px] md:block xl:w-[380px]" />}
              {!pageHasSearch && (
                <button
                  type="button"
                  aria-label="Search"
                  aria-expanded={mobileSearch}
                  onClick={() => setMobileSearch((v) => !v)}
                  className="grid size-10 place-items-center rounded-xl border border-border text-muted hover:text-foreground md:hidden"
                >
                  <SearchIcon />
                </button>
              )}
              {/* Names the network the data covers; not a connection status, so no live/green signal. */}
              <span className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm">
                <span aria-hidden className="size-2 rounded-full bg-accent shadow-[0_0_0_3px_#a97cff2e]" />
                Solana
              </span>
            </div>
          </div>
          {mobileSearch && !pageHasSearch && (
            <div className="border-t border-border px-4 py-3 md:hidden">
              <TokenSearch autoFocus />
            </div>
          )}
        </header>

        <main className="mx-auto w-full max-w-[1400px] px-4 pt-5 pb-10 sm:px-6 lg:px-8 lg:pt-8">
          <div className="mb-5 lg:hidden">
            <h1 className="text-xl font-medium tracking-tight">{title}</h1>
            <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>
          </div>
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
