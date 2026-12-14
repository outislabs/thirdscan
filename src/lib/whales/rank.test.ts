import { describe, expect, it } from "vitest";
import { buySharePct, topWallets } from "./rank";
import type { LargeTrade } from "./types";

const W1 = "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1";
const W2 = "AVzP2GeRmqGphJsMxWoqjpUifPpCret7LqWhD8NWQK49";
const T1 = "FugyvQb7hrg71eL8iWu6cpZvg9HyJBXN761dzxNFpump";
const T2 = "So11111111111111111111111111111111111111112";

let n = 0;
const trade = (o: Partial<LargeTrade>): LargeTrade => ({
  txHash: `tx${n++}`,
  wallet: W1,
  poolAddress: "pool1",
  tokenAddress: T1,
  tokenSymbol: "ONE",
  tokenImage: null,
  dex: "Raydium",
  kind: "buy",
  volumeUsd: 30_000,
  tradedAt: "2026-12-14T10:00:00.000Z",
  ...o,
});

describe("topWallets", () => {
  it("sums each wallet's large trades and ranks by volume", () => {
    const rows = topWallets([
      trade({ volumeUsd: 40_000 }),
      trade({ kind: "sell", volumeUsd: 60_000, tokenAddress: T2, tokenSymbol: "SOL", tradedAt: "2026-12-14T11:00:00.000Z" }),
      trade({ wallet: W2, volumeUsd: 90_000 }),
    ]);
    expect(rows.map((r) => r.wallet)).toEqual([W1, W2]);
    expect(rows[0]).toMatchObject({ trades: 2, volumeUsd: 100_000, buyUsd: 40_000, sellUsd: 60_000, lastAt: "2026-12-14T11:00:00.000Z" });
    // Tokens by the volume traded in each.
    expect(rows[0].tokens.map((t) => t.symbol)).toEqual(["SOL", "ONE"]);
    expect(buySharePct(rows[0])).toBe(40);
  });

  it("counts a token once per wallet and honours the limit", () => {
    const rows = topWallets([trade({}), trade({}), trade({ wallet: W2, volumeUsd: 1 })], 1);
    expect(rows).toHaveLength(1);
    expect(rows[0].tokens).toHaveLength(1);
    expect(buySharePct({ buyUsd: 0, volumeUsd: 0 })).toBeNull();
  });
});
