import { describe, expect, it } from "vitest";
import { accountLabel } from "./label";

describe("accountLabel", () => {
  it("prefers the email, then the Solana wallet", () => {
    expect(accountLabel({ id: "did:privy:1", email: { address: "a@b.co" }, linkedAccounts: [] })).toBe("a@b.co");
    expect(
      accountLabel({
        id: "did:privy:1",
        linkedAccounts: [
          { type: "wallet", chainType: "ethereum", address: "0xabc0000000000000000000000000000000000def" },
          { type: "wallet", chainType: "solana", address: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU" },
        ],
      }),
    ).toBe("7xKX…gAsU");
    expect(accountLabel({ id: "did:privy:1" })).toBe("Signed in");
    expect(accountLabel(null)).toBe("");
  });
});
