import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { buildSummaryInput, cleanText, type SummaryInput } from "./summary-input";
import { generateTokenSummary, type MessagesClient, SummaryRejectedError, SYSTEM_PROMPT } from "./token-summary";
import { computeSafety } from "@/lib/safety";

const NOW = Date.parse("2026-12-03T00:00:00Z");

function input(): SummaryInput {
  return buildSummaryInput({
    token: { name: "Jupiter", symbol: "JUP", priceUsd: 0.2317, volume24hUsd: 3.3e6, fdvUsd: 1.59e9, marketCapUsd: 7.7e8, launchpad: null },
    info: null,
    pools: [],
    mainPool: null,
    oldestPoolCreatedAt: "2024-01-31T00:00:00Z",
    safety: computeSafety({
      mintAuthority: "no", freezeAuthority: "no", isHoneypot: "unknown", topHolders: null,
      mainPoolLiquidityUsd: 1.6e6, oldestPoolCreatedAt: "2024-01-31T00:00:00Z", gtScore: 90, now: NOW,
    }),
    now: NOW,
  });
}

const GOOD =
  "Jupiter (JUP) is a Solana token. It trades at $0.2317 with $3.3M in 24h volume and $1.6M of liquidity in its main pool. Its mint and freeze authorities are revoked, and the automated checks found no major issues, though that is not a guarantee.";

function fakeClient(response: Partial<Anthropic.Message>): MessagesClient & { create: ReturnType<typeof vi.fn> } {
  const create = vi.fn().mockResolvedValue({
    stop_reason: "end_turn",
    content: [{ type: "text", text: GOOD }],
    ...response,
  });
  return { messages: { create } as unknown as MessagesClient["messages"], create };
}

describe("generateTokenSummary", () => {
  it("returns the text and sends Haiku 5.5 with low effort and the frozen system prompt", async () => {
    const client = fakeClient({});
    await expect(generateTokenSummary(input(), client)).resolves.toBe(GOOD);
    const req = client.create.mock.calls[0][0];
    expect(req.model).toBe("claude-haiku-5-5");
    expect(req.output_config).toEqual({ effort: "low" });
    expect(req.system).toBe(SYSTEM_PROMPT);
    expect(req.messages[0].content).toContain("<token_data>");
    expect(req).not.toHaveProperty("temperature");
  });

  it("accepts sentences that end in a number", async () => {
    const text = "Volume reached 300. Liquidity is thin. The pool is new.";
    await expect(generateTokenSummary(input(), fakeClient({ content: [{ type: "text", text }] as never }))).resolves.toBe(text);
  });

  it("ignores thinking blocks and joins text", async () => {
    const client = fakeClient({ content: [{ type: "thinking", thinking: "", signature: "x" } as never, { type: "text", text: GOOD } as never] });
    await expect(generateTokenSummary(input(), client)).resolves.toBe(GOOD);
  });

  it.each([
    ["refusal", { stop_reason: "refusal" as const }],
    ["truncated", { stop_reason: "max_tokens" as const }],
    ["empty", { content: [] }],
    ["too_long", { content: [{ type: "text", text: "word ".repeat(400) }] as never }],
    ["format", { content: [{ type: "text", text: "**Jupiter** is\n- a token" }] as never }],
  ])("rejects %s", async (reason, response) => {
    const err = await generateTokenSummary(input(), fakeClient(response)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SummaryRejectedError);
    expect((err as SummaryRejectedError).reason).toBe(reason);
  });

  it("propagates SDK errors such as rate limits", async () => {
    const create = vi.fn().mockRejectedValue(new Anthropic.RateLimitError(429, undefined, "rate limited", new Headers()));
    const client = { messages: { create } as unknown as MessagesClient["messages"] };
    await expect(generateTokenSummary(input(), client)).rejects.toBeInstanceOf(Anthropic.RateLimitError);
  });
});

describe("summary input", () => {
  it("cleans creator-written text", () => {
    expect(cleanText("  hi\u0000<script>x</script>\n there ", 100)).toBe("hi x there");
    expect(cleanText("null", 100)).toBeNull();
    expect(cleanText("a".repeat(10), 5)).toBe("aaaa…");
  });

  it("formats numbers and includes every safety check", () => {
    const i = input();
    expect(i.market.price).toBe("$0.2317");
    expect(i.market.oldestPoolAge).toBe("2.8y");
    expect(i.safety.checks.map((c) => c.check)).toContain("Honeypot");
    expect(i.safety.score).toMatch(/\/100$/);
  });
});

describe("capSentences", () => {
  it("keeps at most four sentences, without splitting decimals or prices", async () => {
    const { capSentences } = await import("./token-summary");
    const five = "It trades at $0.2317. Volume is $3.3M. Liquidity is 1.6M. The checks pass. That is no guarantee.";
    expect(capSentences(five, 4)).toBe("It trades at $0.2317. Volume is $3.3M. Liquidity is 1.6M. The checks pass.");
    expect(capSentences(GOOD, 4)).toBe(GOOD);
  });

  it("is applied to Claude's answer", async () => {
    const long = `${GOOD} It is also traded on Raydium. Little else is known.`;
    const out = await generateTokenSummary(input(), fakeClient({ content: [{ type: "text", text: long } as Anthropic.TextBlock] }));
    expect(out.split(/(?<=\.)\s+(?=[A-Z])/)).toHaveLength(4);
    expect(SYSTEM_PROMPT).toContain("3 or 4 plain-English sentences");
  });
});
