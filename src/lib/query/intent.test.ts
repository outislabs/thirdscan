import { describe, expect, it } from "vitest";
import { looksLikeQuestion } from "./intent";

describe("looksLikeQuestion", () => {
  it("sends questions to Ask", () => {
    for (const q of [
      "What's trending on Solana?",
      "AI tokens up today",
      "biggest gainers",
      "memecoins over $1M liquidity",
      "tokens with buy pressure",
      "new pools",
      "show me defi",
      "safe tokens with high volume",
    ]) {
      expect(looksLikeQuestion(q), q).toBe(true);
    }
  });

  it("keeps names and symbols on token search", () => {
    for (const q of ["bonk", "JUP", "dogwifhat", "jupiter perps", "pudgy penguins", "Render Token", "  ", ""]) {
      expect(looksLikeQuestion(q), q).toBe(false);
    }
  });
});
