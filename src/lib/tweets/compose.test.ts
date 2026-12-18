import { describe, expect, it } from "vitest";
import { BODY_BUDGET, bodyProblems, cashtag, composerUrl, siteLink, tweetLength, unsupportedNumbers, withLink } from "./compose";

describe("tweetLength", () => {
  it("counts a link as 23, Latin text as 1 and emoji as 2", () => {
    expect(tweetLength("hello")).toBe(5);
    expect(tweetLength("https://thirdscan.com/token/abcdefghijklmnopqrstuvwxyz")).toBe(23);
    expect(tweetLength("a 🚀")).toBe(4);
    expect(tweetLength(withLink("hi", "https://thirdscan.com/pulse"))).toBe(2 + 2 + 23);
  });
});

describe("cashtag", () => {
  it("prefixes plain symbols and leaves others alone", () => {
    expect(cashtag("POPCAT")).toBe("$POPCAT");
    expect(cashtag("NVDAx")).toBe("$NVDAx");
    expect(cashtag("dog wif hat")).toBe("dog wif hat");
    expect(cashtag("1INCH")).toBe("1INCH");
  });
});

describe("siteLink", () => {
  it("joins the site and the path", () => {
    expect(siteLink("/sectors")).toBe("https://thirdscan.com/sectors");
    expect(siteLink("pulse", "https://thirdscan.vercel.app/")).toBe("https://thirdscan.vercel.app/pulse");
  });
});

describe("bodyProblems", () => {
  const facts = "Tracked volume: $296M\nChange: −7.5%";
  it("accepts a plain body built from the facts", () => {
    expect(bodyProblems("Tracked Solana DEX volume is $296M, down 7.5% on the day. #Solana", facts)).toEqual([]);
  });
  it.each([
    ["empty", "   "],
    ["too_long", "x".repeat(BODY_BUDGET + 1)],
    ["link", "Volume $296M, see thirdscan.com"],
    ["mention", "Volume $296M cc @someone"],
    ["hashtags", "$296M #Solana #crypto #memes"],
    ["advice", "Volume $296M. Buy now"],
    ["advice", "$296M and this will pump"],
    ["format", "**$296M** volume"],
    ["number", "Volume $296M, up 12% on the week"],
  ])("flags %s", (problem, body) => {
    expect(bodyProblems(body, facts)).toContain(problem);
  });
});

describe("unsupportedNumbers", () => {
  it("finds numbers that aren't in the data", () => {
    expect(unsupportedNumbers("1,204 signals and 37 high", "1204 signals, 37 high")).toEqual([]);
    expect(unsupportedNumbers("40 signals", "1204 signals")).toEqual(["40"]);
  });
});

describe("composerUrl", () => {
  it("opens X's composer with the text filled in", () => {
    expect(composerUrl("a b\n$X")).toBe("https://x.com/intent/post?text=a%20b%0A%24X");
  });
});
