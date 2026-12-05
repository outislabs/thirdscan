import { describe, expect, it } from "vitest";
import { clientIp, createRateLimiter } from "./rate-limit";

const MIN = 60_000;

describe("createRateLimiter", () => {
  it("allows up to the limit per window, then says when to retry", () => {
    const lim = createRateLimiter([{ windowMs: MIN, max: 3 }]);
    expect([0, 1, 2].map((t) => lim.consume("ip", t * 1000).ok)).toEqual([true, true, true]);
    expect(lim.consume("ip", 10_000)).toEqual({ ok: false, retryAfterSeconds: 50 });
    // The first hit leaves the window at 60s.
    expect(lim.consume("ip", 60_000).ok).toBe(true);
  });

  it("checks every window and reports the longest wait", () => {
    const lim = createRateLimiter([
      { windowMs: MIN, max: 10 },
      { windowMs: 24 * 60 * MIN, max: 12 },
    ]);
    for (let i = 0; i < 10; i++) expect(lim.consume("ip", i).ok).toBe(true);
    expect(lim.consume("ip", 1000).ok).toBe(false); // minute limit
    for (let i = 0; i < 2; i++) expect(lim.consume("ip", 2 * MIN + i).ok).toBe(true);
    const day = lim.consume("ip", 3 * MIN);
    expect(day.ok).toBe(false);
    expect(!day.ok && day.retryAfterSeconds).toBeGreaterThan(23 * 3600);
  });

  it("keeps keys separate and refused hits don't count", () => {
    const lim = createRateLimiter([{ windowMs: MIN, max: 1 }]);
    expect(lim.consume("a", 0).ok).toBe(true);
    expect(lim.consume("a", 1).ok).toBe(false);
    expect(lim.consume("a", 2).ok).toBe(false);
    expect(lim.consume("b", 3).ok).toBe(true);
    expect(lim.consume("a", MIN).ok).toBe(true);
  });

  it("evicts the least recently used key past maxKeys", () => {
    const lim = createRateLimiter([{ windowMs: MIN, max: 1 }], { maxKeys: 2 });
    lim.consume("a", 0);
    lim.consume("b", 1);
    lim.consume("c", 2); // evicts a
    expect(lim.consume("a", 3).ok).toBe(true);
    expect(lim.consume("c", 4).ok).toBe(false);
  });
});

describe("clientIp", () => {
  const h = (o: Record<string, string>) => new Headers(o);
  it("takes the first forwarded address, then x-real-ip, else unknown", () => {
    expect(clientIp(h({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIp(h({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIp(h({}))).toBe("unknown");
  });
});
