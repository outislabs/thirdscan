import { describe, expect, it, vi } from "vitest";
import { pool } from "@/lib/signals/test-fixtures";

vi.mock("server-only", () => ({}));
const { largeTradeRows } = await import("./store");

const W = "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1";
const trade = (o: object) => ({ txHash: "5xTx", timestamp: Date.parse("2026-12-14T10:00:00Z"), kind: "buy" as const, volumeUsd: 40_000, wallet: W, isAnomalous: false, ...o });

describe("largeTradeRows", () => {
  it("keeps real large trades with the full wallet and the pool's token", () => {
    const p = pool();
    const rows = largeTradeRows(p, [trade({}), trade({ txHash: "a", isAnomalous: true }), trade({ txHash: "b", volumeUsd: 100 }), trade({ txHash: "c", wallet: "0xnot-solana" })], 25_000);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ tx_hash: "5xTx", wallet: W, pool_address: p.address, kind: "buy", volume_usd: 40_000, traded_at: "2026-12-14T10:00:00.000Z" });
    expect(rows[0].token_symbol).toBe(p.baseToken?.symbol);
  });
});
