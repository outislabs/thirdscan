import { describe, expect, it } from "vitest";
import { cleanText, isScreenId, isSolanaAddress, parseScreenInput, parseWatchlistAdd, screenHref } from "./validate";

const ADDR = "FugyvQb7hrg71eL8iWu6cpZvg9HyJBXN761dzxNFpump";

describe("watchlist input", () => {
  it("accepts a Solana address and cleans the display fields", () => {
    const r = parseWatchlistAdd({ address: ADDR, symbol: " LAURA ", name: "Forever <b>Laura</b>\n", imageUrl: "javascript:alert(1)", user_id: "did:privy:someone-else" });
    expect(r).toEqual({ ok: true, value: { address: ADDR, symbol: "LAURA", name: "Forever b Laura /b", imageUrl: null } });
  });

  it("rejects anything that isn't a Solana address", () => {
    expect(parseWatchlistAdd({ address: "0xabc" }).ok).toBe(false);
    expect(parseWatchlistAdd({ address: `${ADDR}0` }).ok).toBe(false); // 0 isn't base58
    expect(parseWatchlistAdd("nope").ok).toBe(false);
    expect(isSolanaAddress("So11111111111111111111111111111111111111112")).toBe(true);
  });
});

describe("screen input", () => {
  it("validates and normalises Screener filters", () => {
    const r = parseScreenInput({ name: "  Fresh   pools ", kind: "screener", filters: { ageHours: { max: 24 }, bogus: 1 }, question: "ignored" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.name).toBe("Fresh pools");
    expect(r.value.question).toBeNull();
    expect(r.value.filters).toMatchObject({ ageHours: { max: 24 }, universe: "all", sort: { key: "newest" } });
    expect(r.value.filters).not.toHaveProperty("bogus");
  });

  it("needs a name, a known kind, and what the kind needs", () => {
    expect(parseScreenInput({ name: " ", kind: "ask", question: "x" }).ok).toBe(false);
    expect(parseScreenInput({ name: "x", kind: "nope", question: "x" }).ok).toBe(false);
    expect(parseScreenInput({ name: "x", kind: "screener" }).ok).toBe(false);
    expect(parseScreenInput({ name: "x", kind: "ask" }).ok).toBe(false);
    expect(parseScreenInput({ name: "x", kind: "ask", filters: "nope" }).ok).toBe(false);
    expect(parseScreenInput({ name: "x", kind: "ask", question: "AI tokens up today" }).ok).toBe(true);
    expect(parseScreenInput({ name: "a".repeat(200), kind: "ask", question: "q" })).toMatchObject({ ok: true, value: { name: "a".repeat(60) } });
  });

  it("builds the link a saved screen opens", () => {
    expect(screenHref({ kind: "ask", question: "AI tokens up today", filters: null })).toBe("/ask?q=AI+tokens+up+today");
    expect(screenHref({ kind: "screener", question: null, filters: { universe: "stocks", sectors: [], sort: { key: "volume", dir: "desc" }, limit: 10 } })).toMatch(/^\/screener\?f=%7B/);
  });

  it("checks ids and cleans text", () => {
    expect(isScreenId("00000000-0000-4000-8000-000000000001")).toBe(true);
    expect(isScreenId("1 or 1=1")).toBe(false);
    expect(cleanText("a\u0000b", 10)).toBe("a b");
    expect(cleanText(42, 10)).toBeNull();
  });
});
