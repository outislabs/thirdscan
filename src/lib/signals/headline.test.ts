import { describe, expect, it } from "vitest";
import { signalsHeadline } from "./headline";

describe("signalsHeadline", () => {
  it("leads with the total and high priority, then the two biggest types and any risk", () => {
    expect(
      signalsHeadline({
        total: 332, high: 12, medium: 50, low: 270,
        byType: { new_pool: 158, pressure: 91, off_hours_move: 49, volume_spike: 25, liquidity_pulled: 1, risk: 1, whale_trade: 0 },
      }),
    ).toBe(
      "332 signals in the last 24 hours, 12 high priority. Most were 158 new pools and 91 buy/sell pressure signals. Risk: 1 liquidity pull and 1 failed safety check.",
    );
  });

  it("uses singulars and leaves out empty parts", () => {
    expect(signalsHeadline({ total: 1, high: 0, medium: 1, low: 0, byType: { whale_trade: 1 } })).toBe(
      "1 signal in the last 24 hours, none of them high priority. Most were 1 whale trade.",
    );
    expect(signalsHeadline({ total: 2, high: 2, medium: 0, low: 0, byType: { risk: 2 } })).toBe(
      "2 signals in the last 24 hours, all high priority. Most were 2 failed safety checks.",
    );
  });

  it("says when there's nothing", () => {
    expect(signalsHeadline({ total: 0, high: 0, medium: 0, low: 0, byType: {} })).toBe(
      "No signals in the last 24 hours. Detection runs every 10 minutes.",
    );
  });
});
