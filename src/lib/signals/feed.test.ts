import { describe, expect, it } from "vitest";
import { compactFeed, FEED_MAX } from "./feed";
import type { Signal } from "./types";

let n = 0;
function sig(type: Signal["type"], at: string, p: Partial<Signal> & { liq?: number; id?: string } = {}): Signal {
  n++;
  const { liq = 0, id = `S${n}`, ...rest } = p;
  return {
    key: `k${n}`,
    type,
    category: "tokens",
    severity: "low",
    direction: null,
    subject: { kind: "pool", id, label: `T${n}`, tokenAddress: `A${n}`, imageUrl: null },
    text: "text",
    detail: "",
    metric: { label: "liquidity", value: liq, display: "", tone: "neutral" },
    detectedAt: at,
    link: `/token/A${n}`,
    ...rest,
  };
}

describe("compactFeed", () => {
  it("folds small new pools into one digest per hour, keeping big ones", () => {
    const feed = compactFeed([
      sig("new_pool", "2026-12-07T10:50:00Z", { liq: 60_000 }),
      sig("new_pool", "2026-12-07T10:40:00Z", { liq: 140_000, subject: { kind: "pool", id: "P", label: "BIG", tokenAddress: "X", imageUrl: null } }),
      sig("new_pool", "2026-12-07T10:30:00Z", { liq: 400_000 }),
      sig("new_pool", "2026-12-07T10:10:00Z", { liq: 80_000 }),
      sig("new_pool", "2026-12-07T09:55:00Z", { liq: 90_000 }),
    ]);
    expect(feed).toHaveLength(3);
    const [digest, big, single] = feed;
    expect(`${digest.subject.label} ${digest.text}`).toBe("3 new pools launched this hour");
    expect(digest.detail).toBe("Biggest: BIG with $140K liquidity · each under $250K");
    expect(digest.subject.tokenAddress).toBe("X");
    expect(digest.detectedAt).toBe("2026-12-07T10:50:00Z");
    expect(big.metric.value).toBe(400_000);
    // A lone small pool in an hour stays as it is.
    expect(single.metric.value).toBe(90_000);
    expect(single.subject.label).not.toMatch(/new pools/);
  });

  it("keeps only the newest off-hours digest, not individual moves", () => {
    const feed = compactFeed([
      sig("off_hours_move", "2026-12-07T10:00:00Z", { id: "digest:1:aa" }),
      sig("off_hours_move", "2026-12-07T09:30:00Z", { id: "NVDAx" }),
      sig("off_hours_move", "2026-12-07T09:00:00Z", { id: "digest:1:bb" }),
      sig("off_hours_move", "2026-12-07T08:30:00Z", { id: "digest:1:cc" }),
    ]);
    expect(feed.map((s) => s.subject.id)).toEqual(["digest:1:aa", "NVDAx"]);
  });

  it("shows at most 8, newest first", () => {
    const many = Array.from({ length: 20 }, (_, i) => sig("volume_spike", new Date(Date.UTC(2026, 11, 7, 0, i)).toISOString()));
    const feed = compactFeed(many);
    expect(feed).toHaveLength(FEED_MAX);
    expect(feed[0].detectedAt > feed[7].detectedAt).toBe(true);
  });
});
