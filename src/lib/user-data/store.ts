import "server-only";
import type { QueryFilters } from "@/lib/query/schema";
import { supabaseRest, type RestOptions } from "@/lib/supabase/server";
import { SCREENS_MAX, WATCHLIST_MAX, type SavedScreen, type ScreenInput, type WatchlistItem } from "./validate";

/**
 * Watchlists and saved screens in Supabase (`watchlist`, `saved_screens`).
 * Every query is scoped by `user_id` from a verified Privy token; callers
 * never pass a user ID that came from the request body or URL. The REST
 * function is injectable for tests.
 */

export type Rest = <T>(path: string, opts?: RestOptions) => Promise<T>;

export class LimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LimitError";
  }
}

interface WatchlistRow {
  token_address: string;
  symbol: string | null;
  name: string | null;
  image_url: string | null;
  added_at: string;
}

interface ScreenRow {
  id: string;
  name: string;
  kind: "ask" | "screener";
  question: string | null;
  filters: QueryFilters | null;
  created_at: string;
  updated_at: string;
}

const eq = (v: string) => `eq.${encodeURIComponent(v)}`;
const WATCH_COLS = "token_address,symbol,name,image_url,added_at";
const SCREEN_COLS = "id,name,kind,question,filters,created_at,updated_at";

const toItem = (r: WatchlistRow): WatchlistItem => ({ address: r.token_address, symbol: r.symbol, name: r.name, imageUrl: r.image_url, addedAt: r.added_at });
const toScreen = (r: ScreenRow): SavedScreen => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  question: r.question,
  filters: r.filters,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function createUserStore(rest: Rest = supabaseRest) {
  return {
    async listWatchlist(userId: string): Promise<WatchlistItem[]> {
      const rows = await rest<WatchlistRow[]>(`watchlist?select=${WATCH_COLS}&user_id=${eq(userId)}&order=added_at.desc&limit=${WATCHLIST_MAX}`);
      return rows.map(toItem);
    },

    /** Adds a token (a token already there is left as it is). Throws LimitError past WATCHLIST_MAX. */
    async addToWatchlist(userId: string, item: Omit<WatchlistItem, "addedAt">): Promise<{ added: boolean }> {
      const have = await rest<{ token_address: string }[]>(`watchlist?select=token_address&user_id=${eq(userId)}&limit=${WATCHLIST_MAX + 1}`);
      if (have.some((r) => r.token_address === item.address)) return { added: false };
      if (have.length >= WATCHLIST_MAX) throw new LimitError(`Your watchlist is full (${WATCHLIST_MAX} tokens). Remove one to add another.`);
      await rest(`watchlist?on_conflict=user_id,token_address`, {
        method: "POST",
        prefer: "resolution=ignore-duplicates,return=minimal",
        body: { user_id: userId, token_address: item.address, symbol: item.symbol, name: item.name, image_url: item.imageUrl },
      });
      return { added: true };
    },

    async removeFromWatchlist(userId: string, address: string): Promise<{ removed: boolean }> {
      const rows = await rest<unknown[]>(`watchlist?user_id=${eq(userId)}&token_address=${eq(address)}`, {
        method: "DELETE",
        prefer: "return=representation",
      });
      return { removed: (rows?.length ?? 0) > 0 };
    },

    /** Token addresses only, for filtering signals. */
    async watchlistAddresses(userId: string): Promise<string[]> {
      const rows = await rest<{ token_address: string }[]>(`watchlist?select=token_address&user_id=${eq(userId)}&limit=${WATCHLIST_MAX}`);
      return rows.map((r) => r.token_address);
    },

    async listScreens(userId: string): Promise<SavedScreen[]> {
      const rows = await rest<ScreenRow[]>(`saved_screens?select=${SCREEN_COLS}&user_id=${eq(userId)}&order=created_at.desc&limit=${SCREENS_MAX}`);
      return rows.map(toScreen);
    },

    /** Throws LimitError past SCREENS_MAX. */
    async createScreen(userId: string, input: ScreenInput): Promise<SavedScreen> {
      const have = await rest<{ id: string }[]>(`saved_screens?select=id&user_id=${eq(userId)}&limit=${SCREENS_MAX + 1}`);
      if (have.length >= SCREENS_MAX) throw new LimitError(`You have ${SCREENS_MAX} saved screens. Delete one to save another.`);
      const rows = await rest<ScreenRow[]>(`saved_screens?select=${SCREEN_COLS}`, {
        method: "POST",
        prefer: "return=representation",
        body: { user_id: userId, name: input.name, kind: input.kind, question: input.question, filters: input.filters },
      });
      return toScreen(rows[0]);
    },

    /** Null when the user has no screen with that ID (someone else's counts as none). */
    async renameScreen(userId: string, id: string, name: string): Promise<SavedScreen | null> {
      const rows = await rest<ScreenRow[]>(`saved_screens?select=${SCREEN_COLS}&id=${eq(id)}&user_id=${eq(userId)}`, {
        method: "PATCH",
        prefer: "return=representation",
        body: { name, updated_at: new Date().toISOString() },
      });
      return rows?.[0] ? toScreen(rows[0]) : null;
    },

    async deleteScreen(userId: string, id: string): Promise<{ removed: boolean }> {
      const rows = await rest<unknown[]>(`saved_screens?id=${eq(id)}&user_id=${eq(userId)}`, { method: "DELETE", prefer: "return=representation" });
      return { removed: (rows?.length ?? 0) > 0 };
    },
  };
}

export type UserStore = ReturnType<typeof createUserStore>;

export const userStore = createUserStore();
