import { describe, expect, it } from "vitest";
import type { RwaIssuer, RwaListItem, RwaToken } from "@/lib/coingecko/types";
import { buildStockUniverse, namesAgree, STOCK_ISSUERS, tickerCandidate } from "./universe";

const [XSTOCKS, ONDO, BACKPACK] = STOCK_ISSUERS;

const rwas: RwaListItem[] = [
  { id: "apple", symbol: "aapl", name: "Apple", asset_type: "stock" },
  { id: "advanced-micro-devices", symbol: "amd", name: "Advanced Micro Devices", asset_type: "stock" },
  { id: "berkshire-hathaway", symbol: "brk.b", name: "Berkshire Hathaway", asset_type: "stock" },
  { id: "spdr-s-p-500-etf", symbol: "spy", name: "SPDR S&P 500 ETF", asset_type: "etf" },
  { id: "gold", symbol: "xau", name: "Gold", asset_type: "commodity" },
  { id: "spacex", symbol: "spcx", name: "SpaceX", asset_type: "stock" },
  { id: "spacex-pre-ipo", symbol: "spacex", name: "SpaceX (Pre-IPO)", asset_type: "stock" },
  { id: "meta", symbol: "meta", name: "Meta Platforms", asset_type: "stock" },
  { id: "kanzhun", symbol: "bz", name: "Kanzhun - ADR", asset_type: "stock" },
  { id: "bz-other", symbol: "bz", name: "Other BZ Corp", asset_type: "stock" },
];

const issuer = (id: string, tokens: RwaIssuer["tokens"]): RwaIssuer => ({
  id, name: id, market_cap: null, volume_24h: null, updated_at: null, tokens,
});
const tok = (id: string, symbol: string, name: string, sol?: string): RwaToken => ({
  id, symbol, name, platforms: sol ? { solana: sol, ethereum: "0xabc" } : { ethereum: "0xabc" },
});

describe("tickerCandidate", () => {
  it("strips the issuer suffix", () => {
    expect(tickerCandidate("AAPLx", "x")).toBe("aapl");
    expect(tickerCandidate("aaplon", "on")).toBe("aapl");
    expect(tickerCandidate("BRK.Bx", "x")).toBe("brk.b");
    expect(tickerCandidate("NVDA", "")).toBe("nvda");
  });
  it("rejects symbols that don't fit the pattern", () => {
    expect(tickerCandidate("aapl", "x")).toBeNull();
    expect(tickerCandidate("x", "x")).toBeNull();
  });
});

describe("namesAgree", () => {
  it("matches on the company name or the ticker as a word", () => {
    expect(namesAgree("Apple xStock", { name: "Apple", symbol: "aapl" })).toBe(true);
    expect(namesAgree("AMD xStock", { name: "Advanced Micro Devices", symbol: "amd" })).toBe(true);
    expect(namesAgree("Apple (Ondo Tokenized Stock)", { name: "Apple", symbol: "aapl" })).toBe(true);
  });
  it("rejects unrelated names", () => {
    expect(namesAgree("Meta xStock", { name: "Apple", symbol: "aapl" })).toBe(false);
    expect(namesAgree("Diamond xStock", { name: "Advanced Micro Devices", symbol: "amd" })).toBe(false);
  });
});

describe("buildStockUniverse", () => {
  const universe = buildStockUniverse(
    [
      {
        config: XSTOCKS,
        data: issuer(XSTOCKS.id, [
          tok("apple-xstock", "AAPLx", "Apple xStock", "SolAapl1"),
          tok("amd-xstock", "AMDx", "AMD xStock", "SolAmd1"),
          tok("brk-xstock", "BRK.Bx", "Berkshire Hathaway xStock", "SolBrk1"),
          tok("spy-xstock", "SPYx", "SP500 xStock", undefined), // no Solana contract
          tok("gold-xstock", "XAUx", "Gold xStock", "SolGold1"), // commodity
          tok("spy-xstock-sol", "SPYx", "SP500 xStock", "SolSpy1"), // loose name, trusted symbol
          tok("bz-xstock", "BZx", "Kanzhun xStock", "SolBz1"), // shared ticker: name decides
          tok("nobody", "ZZZZx", "Unknown xStock", "SolZzz1"), // no such RWA
          tok("plain", "AAPL", "Apple without suffix", "SolNoSuffix1"), // xStocks symbol without "x"
        ]),
      },
      {
        config: ONDO,
        data: issuer(ONDO.id, [
          tok("apple-ondo", "aaplon", "Apple (Ondo Tokenized Stock)", "SolAapl2"),
          tok("spy-ondo", "spyon", "SPDR S&P 500 ETF (Ondo Tokenized ETF)", "SolSpy2"),
        ]),
      },
      {
        config: BACKPACK,
        data: issuer(BACKPACK.id, [
          tok("spacex-bp", "spcx", "SpaceX (Backpack Securities)", "SolSpcx3"),
          tok("dup", "aapl", "Apple (Backpack Securities)", "SolAapl1"), // same address as xStock
        ]),
      },
    ],
    rwas,
    "solana",
  );
  const by = Object.fromEntries(universe.map((t) => [t.address, t]));

  it("maps tokens to tickers, issuers and asset types", () => {
    expect(by.SolAapl1).toMatchObject({ ticker: "AAPL", assetName: "Apple", issuer: { name: "xStocks" }, assetType: "stock" });
    expect(by.SolAapl2).toMatchObject({ ticker: "AAPL", issuer: { name: "Ondo" } });
    expect(by.SolAmd1.ticker).toBe("AMD");
    expect(by.SolBrk1.ticker).toBe("BRK.B");
    expect(by.SolSpy2).toMatchObject({ ticker: "SPY", assetType: "etf" });
    expect(by.SolSpcx3).toMatchObject({ ticker: "SPCX", issuer: { name: "Backpack" } });
    expect(by.SolSpy1).toMatchObject({ ticker: "SPY", assetName: "SPDR S&P 500 ETF" });
    expect(by.SolBz1.assetName).toBe("Kanzhun - ADR");
  });

  it("skips tokens off-chain, commodities, unknown tickers and symbols without the suffix", () => {
    expect(universe.map((t) => t.address).sort()).toEqual(
      ["SolAapl1", "SolAapl2", "SolAmd1", "SolBrk1", "SolBz1", "SolSpcx3", "SolSpy1", "SolSpy2"].sort(),
    );
  });

  it("keeps the first issuer's entry when an address repeats", () => {
    expect(by.SolAapl1.coinId).toBe("apple-xstock");
  });
});
