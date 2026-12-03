import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cgFetch } from "./client";
import { CoinGeckoError, NotFoundError, PlanRestrictedError, RateLimitError } from "./errors";

type Call = { url: string; init: RequestInit & { next?: { revalidate?: number; tags?: string[] } } };
let calls: Call[] = [];

function stub(seq: (() => Response)[]) {
  calls = [];
  let i = 0;
  vi.stubGlobal("fetch", async (url: string, init: Call["init"]) => {
    calls.push({ url, init });
    return seq[Math.min(i++, seq.length - 1)]();
  });
}
const ok = () => Response.json({ ok: true });
const r429 = (retryAfter?: string) => () =>
  new Response("{}", { status: 429, headers: retryAfter ? { "retry-after": retryAfter } : {} });

beforeEach(() => vi.stubEnv("COINGECKO_API_KEY", "test-key"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("cgFetch", () => {
  it("sends the pro key header, sorted params and Next cache options", async () => {
    stub([ok]);
    await cgFetch("/x", { params: { b: 2, a: 1, z: undefined }, tags: ["t"] });
    expect(calls[0].url).toBe("https://pro-api.coingecko.com/api/v3/x?a=1&b=2");
    expect((calls[0].init.headers as Record<string, string>)["x-cg-pro-api-key"]).toBe("test-key");
    expect(calls[0].init.next).toEqual({ revalidate: 60, tags: ["coingecko", "t"] });
  });

  it("uses no-store when revalidate is 0", async () => {
    stub([ok]);
    await cgFetch("/x", { revalidate: 0 });
    expect(calls[0].init.cache).toBe("no-store");
    expect(calls[0].init.next).toBeUndefined();
  });

  it("retries 429 twice then succeeds", async () => {
    stub([r429("0"), r429("0"), ok]);
    await expect(cgFetch("/x")).resolves.toEqual({ ok: true });
    expect(calls).toHaveLength(3);
  });

  it("throws RateLimitError when 429 persists", async () => {
    stub([r429("0")]);
    await expect(cgFetch("/x")).rejects.toBeInstanceOf(RateLimitError);
    expect(calls).toHaveLength(3);
  });

  it("fails fast on a long Retry-After", async () => {
    stub([r429("120")]);
    const err = await cgFetch<never>("/x").catch((e: RateLimitError) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect(err.retryAfter).toBe(120);
    expect(calls).toHaveLength(1);
  });

  it("retries a 5xx once", async () => {
    stub([() => new Response("bad", { status: 502 }), ok]);
    await expect(cgFetch("/x")).resolves.toEqual({ ok: true });
    expect(calls).toHaveLength(2);
  });

  it("maps 10005 to PlanRestrictedError without retrying", async () => {
    stub([() => Response.json({ status: { error_code: 10005, error_message: "plan" } }, { status: 403 })]);
    await expect(cgFetch("/x")).rejects.toBeInstanceOf(PlanRestrictedError);
    expect(calls).toHaveLength(1);
  });

  it("maps 404 to NotFoundError with the API message", async () => {
    stub([() => Response.json({ error: "coin not found" }, { status: 404 })]);
    await expect(cgFetch("/x")).rejects.toThrow(NotFoundError);
    await expect(cgFetch("/x")).rejects.toThrow("coin not found");
  });

  it("retries a network error once then throws 503", async () => {
    stub([() => { throw new TypeError("fetch failed"); }]);
    const err = await cgFetch<never>("/x").catch((e: RateLimitError) => e);
    expect(err).toBeInstanceOf(CoinGeckoError);
    expect(err.status).toBe(503);
    expect(calls).toHaveLength(2);
  });

  it("errors clearly when the key is missing", async () => {
    vi.stubEnv("COINGECKO_API_KEY", "");
    await expect(cgFetch("/x")).rejects.toThrow(/COINGECKO_API_KEY is not set/);
  });
});
