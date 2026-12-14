import type { Metadata } from "next";
import { SavedScreens } from "@/components/watchlist/saved-screens";
import { WatchlistView } from "@/components/watchlist/watchlist-view";

export const metadata: Metadata = { title: "Watchlist" };

/**
 * The signed-in user's starred tokens and saved screens. Rendered in the browser: the data is
 * per user and fetched with the Privy access token from /api/me/watchlist.
 */
export default function WatchlistPage() {
  return (
    <div className="space-y-3 sm:space-y-4">
      <WatchlistView />
      <SavedScreens />
    </div>
  );
}
