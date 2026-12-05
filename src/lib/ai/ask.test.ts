import { beforeEach, describe, expect, it, vi } from "vitest";

const cacheCalls: { keyParts: string[]; options: { revalidate?: number } }[] = [];
vi.mock("next/cache", () => ({
  unstable_cache: <A extends unknown[], R>(fn: (...a: A) => Promise<R>, keyParts: string[], options: { revalidate?: number }) => {
    cacheCalls.push({ keyParts, options });
    return fn;
  },
}));

const parse = vi.fn(async (q: string) => ({ question: q, filters: {}, issues: [], unsupported: [], relevant: true }));
vi.mock("./ask-parse", async (orig) => ({ ...(await orig<typeof import("./ask-parse")>()), parseQuestion: (q: string) => parse(q) }));

const { askParse, AskRateLimitedError, createAiBudget, ASK_TTL_SECONDS } = await import("./ask");

beforeEach(() => parse.mockClear());

describe("askParse", () => {
  it("caches parses for 10 minutes per normalized question", async () => {
    const p = await askParse("  AI tokens up today? ", "1.1.1.1");
    expect(ASK_TTL_SECONDS).toBe(600);
    expect(cacheCalls).toContainEqual({ keyParts: ["ask-parse-v1"], options: { revalidate: 600 } });
    expect(parse).toHaveBeenCalledWith("ai tokens up today");
    expect(p.question).toBe("AI tokens up today?");
  });

  it("doesn't charge or call Claude for an empty question", async () => {
    await expect(askParse(" ", "1.1.1.1")).rejects.toMatchObject({ reason: "empty" });
    expect(parse).not.toHaveBeenCalled();
  });
});

describe("createAiBudget", () => {
  it("allows 10 uncached calls a minute per IP, then refuses with a retry time", async () => {
    let t = 0;
    const budget = createAiBudget({ now: () => t });
    for (let i = 0; i < 10; i++) await budget("ip", `k${i}`, async () => i);
    const err = await budget("ip", "k10", async () => 10).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AskRateLimitedError);
    expect((err as InstanceType<typeof AskRateLimitedError>).retryAfterSeconds).toBe(60);
    await expect(budget("other-ip", "k10", async () => 10)).resolves.toBe(10);
    t = 60_000;
    await expect(budget("ip", "k10", async () => 10)).resolves.toBe(10);
  });

  it("doesn't charge for an input this server cached in the last 10 minutes", async () => {
    let t = 0;
    const budget = createAiBudget({ now: () => t });
    for (let i = 0; i < 10; i++) await budget("ip", "same", async () => i);
    await expect(budget("ip", "new", async () => "ok")).resolves.toBe("ok"); // only 2 charged so far
    t = 10 * 60_000 + 1; // expired: charged again
    for (let i = 0; i < 9; i++) await budget("ip", "same", async () => i);
  });

  it("caps calls per IP per day at 100", async () => {
    let t = 0;
    const budget = createAiBudget({ now: () => t });
    for (let i = 0; i < 100; i++) {
      t = i * 7_000; // ~8 a minute
      await budget("ip", `k${i}`, async () => i);
    }
    t += 7_000;
    const err = await budget("ip", "k100", async () => 0).catch((e: unknown) => e);
    expect((err as InstanceType<typeof AskRateLimitedError>).retryAfterSeconds).toBeGreaterThan(23 * 3600);
  });

  it("doesn't remember failed loads as cached", async () => {
    const budget = createAiBudget();
    await expect(budget("ip", "k", async () => Promise.reject(new Error("529")))).rejects.toThrow("529");
    const load = vi.fn(async () => "ok");
    await budget("ip", "k", load);
    expect(load).toHaveBeenCalled();
  });
});
