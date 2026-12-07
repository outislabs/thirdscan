import { beforeEach, describe, expect, it, vi } from "vitest";

const cacheCalls: { keyParts: string[]; options: { revalidate?: number }; args: unknown[] }[] = [];
vi.mock("next/cache", () => ({
  // Pass-through: these tests cover what happens around the data cache.
  unstable_cache:
    <R>(fn: (...a: unknown[]) => Promise<R>, keyParts: string[], options: { revalidate?: number }) =>
    (...args: unknown[]) => {
      cacheCalls.push({ keyParts, options, args });
      return fn(...args);
    },
}));

vi.mock("@/lib/signals/pulse", () => ({ FEED_PAGE_SIZE: 20 }));
vi.mock("@/lib/signals/store", () => ({
  READ_TIMEOUT_MS: 4000,
  readRuns: vi.fn(async () => ({})),
  countSignalsSince: vi.fn(async () => ({ total: 1, high: 0, medium: 0, low: 1 })),
  listSignals: vi.fn(async () => []),
}));

const STATS = ["tracked_volume", "signals_24h", "avg_safety"].map((id) => ({ id, label: id, value: "1", context: "c", tone: "neutral" }));
const buildInput = vi.fn(() => ({ stats: STATS, recentSignals: [], stockMarket: "closed" }));
vi.mock("./brief-input", () => ({ buildBriefInput: () => buildInput() }));

const generate = vi.fn();
vi.mock("./market-brief", () => ({ generateMarketBrief: (...a: unknown[]) => generate(...a) }));

const OUT = { lead: "Lead.", stats: STATS.map((s) => ({ id: s.id, note: "n" })) };

// Imported once at the top (no per-test module reloads, which made these
// tests time out on a busy machine); each test gets a fresh getter instead.
const { BRIEF_TTL_SECONDS, createBriefGetter, generateBrief: generateFresh, loadCachedBrief } = await import("./cached-brief");
let getMarketBrief: ReturnType<typeof createBriefGetter>;

beforeEach(() => {
  vi.useRealTimers();
  generate.mockReset();
  buildInput.mockClear();
  // The getter around a plain generation: these tests cover fallback and pausing, not the slot cache.
  getMarketBrief = createBriefGetter(() => generateFresh());
});

describe("generateBrief", () => {
  it("retries once after a failed read, call or rejected answer", async () => {
    generate.mockRejectedValueOnce(new Error("fetch failed")).mockResolvedValue(OUT);
    const { generateBrief } = await import("./cached-brief");
    expect((await generateBrief()).lead).toBe("Lead.");
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("doesn't retry when there isn't enough data yet", async () => {
    buildInput.mockReturnValueOnce({ stats: STATS.slice(0, 2), recentSignals: [], stockMarket: "closed" });
    const { generateBrief } = await import("./cached-brief");
    await expect(generateBrief()).rejects.toThrow("Not enough market data");
    expect(generate).not.toHaveBeenCalled();
  });
});

describe("getMarketBrief", () => {
  it("caches one brief per 30-minute slot and joins stat values from the data", async () => {
    generate.mockResolvedValue(OUT);
    const { value, staleSince } = await createBriefGetter(() => loadCachedBrief())();
    expect(BRIEF_TTL_SECONDS).toBe(1800);
    // Keyed by slot, kept past the slot so an entry is never served stale (no background regeneration).
    expect(cacheCalls.at(-1)).toMatchObject({ keyParts: ["market-brief-v4"], options: { revalidate: 5400 } });
    expect(cacheCalls.at(-1)!.args).toEqual([Math.floor(Date.now() / 1_800_000)]);
    expect(staleSince).toBeNull();
    expect(value.stats[0]).toMatchObject({ id: "tracked_volume", value: "1", note: "n" });
    expect(value.model).toBe("claude-haiku-5-5");
  });

  it("shares one generation between simultaneous requests", async () => {
    let resolve!: (v: typeof OUT) => void;
    generate.mockReturnValue(new Promise((r) => (resolve = r)));
    const a = getMarketBrief();
    const b = getMarketBrief();
    resolve(OUT);
    expect((await a).value.lead).toBe("Lead.");
    expect((await b).value.lead).toBe("Lead.");
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("serves the last good brief after a failure, then pauses calls for 2 minutes", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-04T15:00:00Z") });
    generate
      .mockResolvedValueOnce(OUT)
      .mockRejectedValueOnce(new Error("529"))
      .mockRejectedValueOnce(new Error("529")) // the retry fails too
      .mockResolvedValue({ ...OUT, lead: "New." });
    await getMarketBrief();

    const failed = await getMarketBrief();
    expect(failed.value.lead).toBe("Lead.");
    expect(failed.staleSince).toBe(Date.parse("2026-12-04T15:00:00Z"));

    await getMarketBrief(); // paused: no call
    expect(generate).toHaveBeenCalledTimes(3);

    vi.advanceTimersByTime(2 * 60_000 + 1);
    expect((await getMarketBrief()).value.lead).toBe("New.");
  });

  it("throws when there's no brief to fall back on", async () => {
    generate.mockRejectedValue(new Error("429"));
    await expect(getMarketBrief()).rejects.toThrow("429");
  });

  it("doesn't call Claude with fewer than three stats", async () => {
    buildInput.mockReturnValueOnce({ stats: STATS.slice(0, 2), recentSignals: [], stockMarket: "closed" });
    await expect(getMarketBrief()).rejects.toThrow("Not enough market data");
    expect(generate).not.toHaveBeenCalled();
  });
});

describe("reportBriefAge", () => {
  it("logs STALE past an hour, at most every 10 minutes", async () => {
    const { reportBriefAge, STALE_ALERT_MS } = await import("./cached-brief");
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const now = Date.parse("2026-12-07T12:00:00Z");
    const brief = (ageMs: number) => ({ generatedAt: new Date(now - ageMs).toISOString() });

    expect(reportBriefAge(brief(STALE_ALERT_MS - 1), "test", now)).toBe(false);
    expect(err).not.toHaveBeenCalled();

    expect(reportBriefAge(brief(15 * 3_600_000), "test", now)).toBe(true);
    expect(err).toHaveBeenCalledTimes(1);
    expect(err.mock.calls[0][0]).toMatch(/^\[market-brief\] STALE: 900 min old .* seen by test$/);

    expect(reportBriefAge(brief(15 * 3_600_000), "test", now + 5 * 60_000)).toBe(true);
    expect(err).toHaveBeenCalledTimes(1);
    expect(reportBriefAge(brief(15 * 3_600_000), "test", now + 10 * 60_000)).toBe(true);
    expect(err).toHaveBeenCalledTimes(2);
    err.mockRestore();
  });
});

describe("loadCachedBrief", () => {
  it("falls back to the previous slot's brief when this slot's generation fails", async () => {
    const now = Date.parse("2026-12-07T12:31:00Z");
    generate.mockRejectedValueOnce(new Error("a")).mockRejectedValueOnce(new Error("b")).mockResolvedValue(OUT);
    const b = await loadCachedBrief(now);
    expect(b.lead).toBe("Lead.");
    expect(cacheCalls.slice(-2).map((c) => c.args[0])).toEqual([Math.floor(now / 1_800_000), Math.floor(now / 1_800_000) - 1]);
  });
});

describe("briefTimeFromHtml", () => {
  it("finds the brief card's time on a rendered page", async () => {
    const { briefTimeFromHtml } = await import("./cached-brief");
    const html = '<time dateTime="2026-01-01T00:00:00Z">x</time><span>AI market brief</span><span>Updated <time dateTime="2026-12-07T11:10:14.252Z">6m</time> ago</span>';
    expect(briefTimeFromHtml(html)).toBe("2026-12-07T11:10:14.252Z");
    expect(briefTimeFromHtml("<p>AI market brief</p><p>unavailable</p>")).toBeNull();
    expect(briefTimeFromHtml("<p>nothing</p>")).toBeNull();
  });
});
