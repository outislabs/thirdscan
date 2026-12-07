import { describe, expect, it, vi } from "vitest";
import { validateFilters } from "@/lib/query/schema";
import type { QueryResult, ResultRow } from "@/lib/query/types";
import { AskSummaryRejectedError, buildAskSummaryInput, checkAskSummary, generateAskSummary } from "./ask-summary";
import type { MessagesClient } from "./token-summary";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/query/execute", () => ({ runQuery: vi.fn() }));

function row(p: Partial<ResultRow>): ResultRow {
  return {
    address: "A", symbol: "AAA", name: "Alpha", imageUrl: null, sector: null, priceUsd: null, change: null,
    liquidityUsd: null, volume24hUsd: null, fdvUsd: null, marketCapUsd: null, ageHours: null, buyerSharePct: null,
    strongPressure: null, vsClosePct: null, ticker: null, safety: null, ...p,
  };
}

const result: QueryResult = {
  filters: validateFilters({ sectors: ["ai"], liquidityUsd: { min: 1e6 } }).filters,
  route: "sector",
  rows: [
    row({ name: "Virtual", symbol: "VIRTUAL", sector: "ai", priceUsd: 1.234, change: { window: "24h", pct: 12.5 }, volume24hUsd: 4_500_000, liquidityUsd: 2_100_000, safety: { score: 82, rating: "lower" } }),
    row({ address: "B", name: "Beta", symbol: "BETA", sector: "ai", change: { window: "24h", pct: -3.25 }, volume24hUsd: 900_000 }),
  ],
  matched: 7,
  notes: [],
  generatedAt: 0,
};

describe("buildAskSummaryInput", () => {
  it("formats results the way the table shows them and leaves out missing values", () => {
    const input = buildAskSummaryInput(result);
    expect(input.filters).toEqual(["sector = AI", "liquidity > $1M"]);
    expect(input).toMatchObject({ matched: 7, shown: 2 });
    expect(input.results[0]).toEqual({
      rank: 1, name: "Virtual", symbol: "VIRTUAL", sector: "AI", price: "$1.234", change24h: "+12.50%",
      volume24h: "$4.5M", liquidity: "$2.1M", safetyScore: "82/100",
    });
    expect(input.results[1]).toEqual({ rank: 2, name: "Beta", symbol: "BETA", sector: "AI", change24h: "-3.25%", volume24h: "$900K" });
  });
});

describe("checkAskSummary", () => {
  const data = JSON.stringify(buildAskSummaryInput(result));

  it("accepts numbers taken from the results", () => {
    expect(checkAskSummary("Virtual leads with $4.5M in 24h volume, up 12.50%,\n and scores 82.", data)).toBe(
      "Virtual leads with $4.5M in 24h volume, up 12.50%, and scores 82.",
    );
  });

  it("rejects invented or recomputed numbers, markdown and empty text", () => {
    expect(() => checkAskSummary("Virtual has 37 times Beta's volume.", data)).toThrow(AskSummaryRejectedError);
    expect(() => checkAskSummary("**Virtual** leads.", data)).toThrow(/format/);
    expect(() => checkAskSummary("- Virtual leads", data)).toThrow(/format/);
    expect(() => checkAskSummary("  ", data)).toThrow(/empty/);
  });
});

describe("generateAskSummary", () => {
  const client = (text: string, stop_reason = "end_turn") =>
    ({ messages: { create: vi.fn().mockResolvedValue({ stop_reason, content: [{ type: "text", text }] }) } }) as unknown as MessagesClient;

  it("sends the results as tagged data and returns checked text", async () => {
    const c = client("Virtual leads the 7 AI matches with $4.5M in volume.");
    expect(await generateAskSummary(buildAskSummaryInput(result), c)).toBe("Virtual leads the 7 AI matches with $4.5M in volume.");
    const req = vi.mocked(c.messages.create).mock.calls[0][0];
    expect(req.messages[0].content).toMatch(/^<results>\n[\s\S]*\n<\/results>/);
  });

  it("treats refusals and truncation as unavailable", async () => {
    await expect(generateAskSummary(buildAskSummaryInput(result), client("", "refusal"))).rejects.toThrow(/refusal/);
    await expect(generateAskSummary(buildAskSummaryInput(result), client("Virtual", "max_tokens"))).rejects.toThrow(/truncated/);
  });
});
