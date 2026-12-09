import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { createUserStore, LimitError } = await import("./store");
const { createFakeRest } = await import("./fake-rest");
const { WATCHLIST_MAX, SCREENS_MAX } = await import("./validate");

const ALICE = "did:privy:alice1";
const BOB = "did:privy:bob2";
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
/** A distinct valid address per i. */
const addr = (i: number) => `So111111111111111111111111111111111111111${B58[Math.floor(i / 58)]}${B58[i % 58]}`;
const A = "FugyvQb7hrg71eL8iWu6cpZvg9HyJBXN761dzxNFpump";
const item = (address: string) => ({ address, symbol: "T", name: "Token", imageUrl: null });

function setup() {
  const fake = createFakeRest();
  return { fake, store: createUserStore(fake.rest) };
}

describe("user store", () => {
  it("scopes every query to the user", async () => {
    const { fake, store } = setup();
    await store.addToWatchlist(ALICE, item(A));
    await store.listWatchlist(ALICE);
    await store.removeFromWatchlist(ALICE, A);
    const s = await store.createScreen(ALICE, { name: "x", kind: "ask", question: "q", filters: null });
    await store.renameScreen(ALICE, s.id, "y");
    await store.deleteScreen(ALICE, s.id);
    await store.listScreens(ALICE);
    for (const c of fake.calls) {
      if (c.method === "POST") continue; // the inserted row carries user_id in its body
      expect(c.path, `${c.method} ${c.path}`).toContain(`user_id=eq.${encodeURIComponent(ALICE)}`);
    }
    expect(fake.tables.saved_screens).toHaveLength(0);
  });

  it("keeps users apart", async () => {
    const { store } = setup();
    await store.addToWatchlist(ALICE, item(A));
    const s = await store.createScreen(ALICE, { name: "Alice's", kind: "ask", question: "q", filters: null });
    expect(await store.listWatchlist(BOB)).toEqual([]);
    expect(await store.listScreens(BOB)).toEqual([]);
    expect(await store.removeFromWatchlist(BOB, A)).toEqual({ removed: false });
    expect(await store.renameScreen(BOB, s.id, "mine now")).toBeNull();
    expect(await store.deleteScreen(BOB, s.id)).toEqual({ removed: false });
    expect((await store.listScreens(ALICE))[0].name).toBe("Alice's");
    expect(await store.watchlistAddresses(ALICE)).toEqual([A]);
  });

  it("adds a token once and enforces the caps", async () => {
    const { store } = setup();
    expect(await store.addToWatchlist(ALICE, item(A))).toEqual({ added: true });
    expect(await store.addToWatchlist(ALICE, item(A))).toEqual({ added: false });
    for (let i = 1; i < WATCHLIST_MAX; i++) await store.addToWatchlist(ALICE, item(addr(i)));
    const addresses = await store.watchlistAddresses(ALICE);
    expect(new Set(addresses).size).toBe(addresses.length);
    expect(addresses.length).toBe(WATCHLIST_MAX);
    await expect(store.addToWatchlist(ALICE, item(addr(500)))).rejects.toBeInstanceOf(LimitError);
    // Re-adding one already there is still fine when full.
    expect(await store.addToWatchlist(ALICE, item(A))).toEqual({ added: false });
    // Another user's list is unaffected by Alice's cap.
    expect(await store.addToWatchlist(BOB, item(A))).toEqual({ added: true });

    for (let i = 0; i < SCREENS_MAX; i++) await store.createScreen(ALICE, { name: `s${i}`, kind: "ask", question: "q", filters: null });
    await expect(store.createScreen(ALICE, { name: "one more", kind: "ask", question: "q", filters: null })).rejects.toBeInstanceOf(LimitError);
  });
});
