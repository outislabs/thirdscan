import { describe, expect, it } from "vitest";
import type { JsonApiList, TokenResource } from "@/lib/coingecko/types";
import { watchlistRows } from "./rows";

const A = "FugyvQb7hrg71eL8iWu6cpZvg9HyJBXN761dzxNFpump";
const B = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const item = (address: string, symbol: string) => ({ address, symbol, name: symbol, imageUrl: null, addedAt: "2026-12-09T00:00:00Z" });

const response = {
  data: [
    {
      id: `solana_${A}`,
      type: "token",
      attributes: { address: A, name: "Forever Laura", symbol: "LAURA", image_url: "https://img/laura.png", price_usd: "0.0047", total_reserve_in_usd: "15450.27", volume_usd: { h24: "2520000" } },
      relationships: { top_pools: { data: [{ id: "solana_POOL1", type: "pool" }] } },
    },
  ],
  included: [{ id: "solana_POOL1", type: "pool", attributes: { price_change_percentage: { h24: "-47.643" } } }],
} as unknown as JsonApiList<TokenResource>;

describe("watchlistRows", () => {
  it("merges live data in the saved order, with nulls where nothing came back", () => {
    const rows = watchlistRows([item(B, "JUP"), item(A, "laura")], [response], new Map([[A, { score: 73, rating: "caution" }]]));
    expect(rows.map((r) => r.address)).toEqual([B, A]);
    expect(rows[1]).toMatchObject({ symbol: "LAURA", name: "Forever Laura", imageUrl: "https://img/laura.png", priceUsd: 0.0047, change24hPct: -47.643, liquidityUsd: 15450.27, volume24hUsd: 2520000, safety: { score: 73 } });
    expect(rows[0]).toMatchObject({ symbol: "JUP", priceUsd: null, change24hPct: null, liquidityUsd: null, safety: null });
  });
});
