import { AppShell } from "@/components/shell/app-shell";
import { TTL } from "@/lib/coingecko";

/** Every app page shares the sidebar and top bar; the landing page at / doesn't. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell trendingRefreshSeconds={TTL.onchain}>{children}</AppShell>;
}
