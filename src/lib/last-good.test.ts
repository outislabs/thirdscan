import { describe, expect, it } from "vitest";
import { lastGoodCache } from "./last-good";

describe("lastGoodCache", () => {
  it("returns fresh values and serves the last good one when a read fails", async () => {
    let t = 1_000;
    const read = lastGoodCache<number>();
    expect(await read("a", async () => 1, { now: () => t })).toEqual({ value: 1, staleSince: null });
    t = 2_000;
    expect(await read("a", async () => { throw new Error("timeout"); }, { now: () => t })).toEqual({ value: 1, staleSince: 1_000 });
  });

  it("rethrows with nothing cached, or when the error isn't one to hide", async () => {
    const read = lastGoodCache<number>();
    await expect(read("a", async () => { throw new Error("timeout"); })).rejects.toThrow("timeout");
    await read("b", async () => 2);
    await expect(read("b", async () => { throw new Error("missing table"); }, { canFallBack: () => false })).rejects.toThrow("missing table");
  });

  it("keys entries separately and evicts the oldest", async () => {
    const read = lastGoodCache<string>(2);
    await read("a", async () => "A");
    await read("b", async () => "B");
    await read("c", async () => "C");
    const fail = async (): Promise<string> => { throw new Error("x"); };
    await expect(read("a", fail)).rejects.toThrow("x");
    expect((await read("b", fail)).value).toBe("B");
    expect((await read("c", fail)).value).toBe("C");
  });
});
