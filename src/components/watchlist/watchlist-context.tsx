"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-context";

/**
 * The signed-in user's watchlist addresses, loaded once per session and kept
 * in sync by the stars (optimistic: a star flips at once and flips back if
 * the server says no).
 */

export interface StarToken {
  address: string;
  symbol?: string | null;
  name?: string | null;
  imageUrl?: string | null;
}

interface WatchlistValue {
  /** "idle" when signed out. */
  status: "idle" | "loading" | "ready" | "error";
  has: (address: string) => boolean;
  /** Resolves to an error message, or null on success. */
  toggle: (token: StarToken) => Promise<string | null>;
  /** Bumps whenever the list changes, so pages showing it can refetch. */
  version: number;
}

const WatchlistContext = createContext<WatchlistValue | null>(null);

async function message(res: Response): Promise<string> {
  try {
    return ((await res.json()) as { error?: string }).error ?? "Couldn't update your watchlist.";
  } catch {
    return "Couldn't update your watchlist.";
  }
}

export function WatchlistProvider({ children }: { children: ReactNode }) {
  const { status: auth, userId, authFetch } = useAuth();
  const owner = auth === "signed-in" ? userId : null;
  // What was loaded, and for whom: another user's (or no one's) list never shows.
  const [loaded, setLoaded] = useState<{ user: string | null; addresses: Set<string>; status: "ready" | "error" }>({
    user: null,
    addresses: new Set(),
    status: "ready",
  });
  const mine = owner !== null && loaded.user === owner;
  const addresses = useMemo(() => (mine ? loaded.addresses : new Set<string>()), [mine, loaded.addresses]);
  const status: WatchlistValue["status"] = owner === null ? "idle" : mine ? loaded.status : "loading";
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (owner === null) return;
    let live = true;
    authFetch("/api/me/watchlist")
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const { items } = (await res.json()) as { items: { address: string }[] };
        if (live) setLoaded({ user: owner, addresses: new Set(items.map((i) => i.address)), status: "ready" });
      })
      .catch(() => live && setLoaded({ user: owner, addresses: new Set(), status: "error" }));
    return () => {
      live = false;
    };
    // authFetch changes with the session state; the user ID is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner]);

  const toggle = useCallback(
    async (token: StarToken): Promise<string | null> => {
      if (status !== "ready") return status === "error" ? "Couldn't load your watchlist. Refresh the page." : "Your watchlist is still loading.";
      const on = addresses.has(token.address);
      const flip = (add: boolean) =>
        setLoaded((prev) => {
          if (prev.user !== owner) return prev;
          const next = new Set(prev.addresses);
          if (add) next.add(token.address);
          else next.delete(token.address);
          return { ...prev, addresses: next };
        });
      flip(!on);
      try {
        const res = on
          ? await authFetch(`/api/me/watchlist?address=${encodeURIComponent(token.address)}`, { method: "DELETE" })
          : await authFetch("/api/me/watchlist", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ address: token.address, symbol: token.symbol, name: token.name, imageUrl: token.imageUrl }),
            });
        if (!res.ok) {
          flip(on);
          return await message(res);
        }
        setVersion((v) => v + 1);
        return null;
      } catch {
        flip(on);
        return "Couldn't reach Thirdscan. Try again.";
      }
    },
    [addresses, authFetch, owner, status],
  );

  const value = useMemo<WatchlistValue>(() => ({ status, has: (a) => addresses.has(a), toggle, version }), [status, addresses, toggle, version]);
  return <WatchlistContext.Provider value={value}>{children}</WatchlistContext.Provider>;
}

const NONE: WatchlistValue = { status: "idle", has: () => false, toggle: async () => "Sign in to save tokens.", version: 0 };

export function useWatchlist(): WatchlistValue {
  return useContext(WatchlistContext) ?? NONE;
}
