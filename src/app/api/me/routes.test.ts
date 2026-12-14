import { exportSPKI, generateKeyPair, SignJWT } from "jose";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// The real store over an in-memory PostgREST stand-in, reset per test.
const { createFakeRest } = await import("@/lib/user-data/fake-rest");
let fake = createFakeRest();
vi.mock("@/lib/user-data/store", async (orig) => {
  const mod = await orig<typeof import("@/lib/user-data/store")>();
  const proxy = new Proxy({} as ReturnType<typeof mod.createUserStore>, {
    get: (_t, k: string) => (mod.createUserStore((p, o) => fake.rest(p, o)) as Record<string, unknown>)[k],
  });
  return { ...mod, userStore: proxy };
});

vi.mock("@/lib/watchlist/market", () => ({
  loadWatchlistRows: async (items: { address: string }[]) => items.map((i) => ({ ...i, priceUsd: 1, change24hPct: 2, liquidityUsd: 3, volume24hUsd: 4, safety: null })),
}));

// Signals storage: record what /api/me/signals asks for.
const listSignals = vi.fn(async (o: { tokens?: string[]; type?: string; limit?: number }) => (o ? [] : []) as unknown[]);
vi.mock("@/lib/signals/store", async (orig) => ({
  ...(await orig<typeof import("@/lib/signals/store")>()),
  listSignals: (o: { tokens?: string[] }) => listSignals(o),
}));

const APP_ID = "test-app-id";
const ALICE = "did:privy:alice1";
const BOB = "did:privy:bob2";
const A = "FugyvQb7hrg71eL8iWu6cpZvg9HyJBXN761dzxNFpump";
let tokens: Record<string, string> = {};

beforeAll(async () => {
  const pair = await generateKeyPair("ES256");
  vi.stubEnv("NEXT_PUBLIC_PRIVY_APP_ID", APP_ID);
  vi.stubEnv("PRIVY_VERIFICATION_KEY", await exportSPKI(pair.publicKey));
  const sign = (sub: string) =>
    new SignJWT({}).setProtectedHeader({ alg: "ES256" }).setIssuer("privy.io").setAudience(APP_ID).setSubject(sub).setExpirationTime("1h").sign(pair.privateKey);
  tokens = { alice: await sign(ALICE), bob: await sign(BOB) };
});
beforeEach(() => {
  fake = createFakeRest();
});

const watchlist = await import("./watchlist/route");
const screens = await import("./screens/route");
const screen = await import("./screens/[id]/route");
const mySignals = await import("./signals/route");

function req(method: string, path: string, who?: "alice" | "bob", body?: unknown) {
  return new Request(`http://localhost${path}`, {
    method,
    headers: { ...(who ? { authorization: `Bearer ${tokens[who]}` } : {}), "content-type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

describe("/api/me/watchlist", () => {
  it("is 401 without a token, for every method", async () => {
    expect((await watchlist.GET(req("GET", "/api/me/watchlist"), undefined)).status).toBe(401);
    expect((await watchlist.POST(req("POST", "/api/me/watchlist", undefined, { address: A }), undefined)).status).toBe(401);
    expect((await watchlist.DELETE(req("DELETE", `/api/me/watchlist?address=${A}`), undefined)).status).toBe(401);
    expect((await screens.GET(req("GET", "/api/me/screens"), undefined)).status).toBe(401);
    expect((await screen.DELETE(req("DELETE", "/api/me/screens/x"), ctx("x"))).status).toBe(401);
    expect(fake.calls).toHaveLength(0);
  });

  it("adds, lists and removes the caller's tokens only", async () => {
    const add = await watchlist.POST(req("POST", "/api/me/watchlist", "alice", { address: A, symbol: "LAURA", user_id: BOB }), undefined);
    expect(add.status).toBe(201);
    expect((await watchlist.POST(req("POST", "/api/me/watchlist", "alice", { address: A }), undefined)).status).toBe(200);
    // The user comes from the token, never the body.
    expect(fake.tables.watchlist).toEqual([expect.objectContaining({ user_id: ALICE, token_address: A, symbol: "LAURA" })]);

    const aliceList = await (await watchlist.GET(req("GET", "/api/me/watchlist", "alice"), undefined)).json();
    expect(aliceList.items.map((i: { address: string }) => i.address)).toEqual([A]);
    const withMarket = await (await watchlist.GET(req("GET", "/api/me/watchlist?with=market", "alice"), undefined)).json();
    expect(withMarket.items[0]).toMatchObject({ address: A, priceUsd: 1, change24hPct: 2 });
    const bobList = await (await watchlist.GET(req("GET", "/api/me/watchlist", "bob"), undefined)).json();
    expect(bobList.items).toEqual([]);

    expect(await (await watchlist.DELETE(req("DELETE", `/api/me/watchlist?address=${A}`, "bob"), undefined)).json()).toMatchObject({ removed: false });
    expect(fake.tables.watchlist).toHaveLength(1);
    expect(await (await watchlist.DELETE(req("DELETE", `/api/me/watchlist?address=${A}`, "alice"), undefined)).json()).toMatchObject({ removed: true });
    expect(fake.tables.watchlist).toHaveLength(0);
  });

  it("rejects bad input with 400", async () => {
    expect((await watchlist.POST(req("POST", "/api/me/watchlist", "alice", { address: "0xdead" }), undefined)).status).toBe(400);
    expect((await watchlist.POST(req("POST", "/api/me/watchlist", "alice", "{not json"), undefined)).status).toBe(400);
    expect((await watchlist.POST(req("POST", "/api/me/watchlist", "alice", { address: A, name: "x".repeat(9000) }), undefined)).status).toBe(400);
    expect((await watchlist.DELETE(req("DELETE", "/api/me/watchlist?address=';drop", "alice"), undefined)).status).toBe(400);
  });

  it("is 409 when the watchlist is full", async () => {
    for (let i = 0; i < 100; i++) fake.tables.watchlist.push({ user_id: ALICE, token_address: `x${i}`, added_at: "2026-12-01T00:00:00Z" });
    const res = await watchlist.POST(req("POST", "/api/me/watchlist", "alice", { address: A }), undefined);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/full/);
  });
});

describe("/api/me/screens", () => {
  it("saves, lists, renames and deletes the caller's screens only", async () => {
    const created = await screens.POST(
      req("POST", "/api/me/screens", "alice", { name: "Fresh pools", kind: "screener", filters: { ageHours: { max: 24 }, pressure: { side: "buy" } } }),
      undefined,
    );
    expect(created.status).toBe(201);
    const { screen: s } = await created.json();
    expect(s).toMatchObject({ name: "Fresh pools", kind: "screener", filters: { ageHours: { max: 24 }, pressure: { side: "buy", window: "1h" } } });

    expect((await (await screens.GET(req("GET", "/api/me/screens", "bob"), undefined)).json()).screens).toEqual([]);
    expect((await screen.PATCH(req("PATCH", `/api/me/screens/${s.id}`, "bob", { name: "stolen" }), ctx(s.id))).status).toBe(404);
    expect((await screen.DELETE(req("DELETE", `/api/me/screens/${s.id}`, "bob"), ctx(s.id))).status).toBe(404);

    const renamed = await screen.PATCH(req("PATCH", `/api/me/screens/${s.id}`, "alice", { name: "  New pools  " }), ctx(s.id));
    expect((await renamed.json()).screen.name).toBe("New pools");
    expect((await screen.DELETE(req("DELETE", `/api/me/screens/${s.id}`, "alice"), ctx(s.id))).status).toBe(200);
    expect((await (await screens.GET(req("GET", "/api/me/screens", "alice"), undefined)).json()).screens).toEqual([]);
  });

  it("rejects bad screens and ids with 400", async () => {
    expect((await screens.POST(req("POST", "/api/me/screens", "alice", { name: "x", kind: "screener" }), undefined)).status).toBe(400);
    expect((await screens.POST(req("POST", "/api/me/screens", "alice", { name: "", kind: "ask", question: "q" }), undefined)).status).toBe(400);
    expect((await screen.PATCH(req("PATCH", "/api/me/screens/not-a-uuid", "alice", { name: "x" }), ctx("not-a-uuid"))).status).toBe(400);
    expect((await screen.PATCH(req("PATCH", "/api/me/screens/00000000-0000-4000-8000-000000000001", "alice", { name: "" }), ctx("00000000-0000-4000-8000-000000000001"))).status).toBe(400);
  });

  it("says saving is unavailable (503) before the migration is applied", async () => {
    const { SupabaseError } = await import("@/lib/supabase/server");
    fake.rest = (() => Promise.reject(new SupabaseError("relation does not exist", 404, "PGRST205"))) as typeof fake.rest;
    expect((await screens.GET(req("GET", "/api/me/screens", "alice"), undefined)).status).toBe(503);
  });
});

describe("/api/me/signals", () => {
  it("lists signals for the caller's own watchlist only, with the shared query", async () => {
    await watchlist.POST(req("POST", "/api/me/watchlist", "alice", { address: A }), undefined);
    listSignals.mockClear();

    const res = await mySignals.GET(req("GET", "/api/me/signals?type=whale_trade&limit=20", "alice"), undefined);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ signals: [], nextCursor: null, watching: 1 });
    expect(listSignals.mock.calls[0][0]).toMatchObject({ tokens: [A], type: "whale_trade", limit: 20 });

    await mySignals.GET(req("GET", "/api/me/signals", "bob"), undefined);
    expect(listSignals.mock.calls[1][0]).toMatchObject({ tokens: [] });
  });

  it("needs a token and rejects a bad query", async () => {
    expect((await mySignals.GET(req("GET", "/api/me/signals"), undefined)).status).toBe(401);
    expect((await mySignals.GET(req("GET", "/api/me/signals?type=nope", "alice"), undefined)).status).toBe(400);
  });
});
