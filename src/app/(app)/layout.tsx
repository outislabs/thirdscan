import { AuthProvider } from "@/components/auth/auth-context";
import { AppShell } from "@/components/shell/app-shell";
import { WatchlistProvider } from "@/components/watchlist/watchlist-context";
import { TTL } from "@/lib/coingecko";

/**
 * Every app page shares the sidebar and top bar; the landing page at / doesn't.
 * Sign-in is optional: AuthProvider loads Privy beside the page, never in front of it.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <WatchlistProvider>
        <AppShell trendingRefreshSeconds={TTL.onchain}>{children}</AppShell>
      </WatchlistProvider>
    </AuthProvider>
  );
}
