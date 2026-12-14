import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detectVolumeSpikes } from "./detectors/pools";
import {
  claimRun,
  countSignalsSince,
  cursorFor,
  finishRun,
  fromRow,
  insertSignals,
  listSignals,
  parseCursor,
  readReadings,
  readRuns,
  toRow,
} from "./store";
import { NOW, pool } from "./test-fixtures";

/** Checks the PostgREST requests the store builds, with fetch mocked. */

type Call = { url: string; init: RequestInit };
let calls: Call[];
let reply: unknown;

beforeEach(() => {
  process.env.SUPABASE_URL = "https://example.supabase.co/";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
  calls = [];
  reply = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(reply === null ? "" : JSON.stringify(reply), { status: 200 });
  });
});
afterEach(() => vi.unstubAllGlobals());

const query = (c: Call) => decodeURIComponent(c.url.replace("https://example.supabase.co/rest/v1/", ""));
const signal = () => detectVolumeSpikes([pool({ volume1hUsd: 70_000 })], NOW)[0];

describe("signal rows", () => {
  it("round-trips a signal", () => {
    const s = signal();
    expect(fromRow(toRow(s))).toEqual(s);
  });
});

describe("store requests", () => {
  it("inserts with duplicate keys ignored", async () => {
    reply = null;
    await insertSignals([signal()]);
    const [c] = calls;
    expect(query(c)).toBe("signals?on_conflict=key");
    expect(c.init.method).toBe("POST");
    expect((c.init.headers as Record<string, string>).Prefer).toBe("resolution=ignore-duplicates,return=minimal");
    expect(JSON.parse(c.init.body as string)[0]).toMatchObject({ type: "volume_spike", subject_id: "POOL1" });
    await insertSignals([]);
    expect(calls).toHaveLength(1);
  });

  it("lists newest first with category and cursor filters", async () => {
    await listSignals({ category: "risk", before: "2026-12-04T10:00:00.000Z", limit: 20 });
    expect(query(calls[0])).toMatch(
      /^signals\?select=key,.*,detected_at&category=eq\.risk&detected_at=lt\.2026-12-04T10:00:00\.000Z&order=detected_at\.desc,key\.asc&limit=20$/,
    );
  });

  it("filters by type and minimum severity", async () => {
    await listSignals({ type: "whale_trade", minSeverity: "medium" });
    expect(query(calls[0])).toContain("&type=eq.whale_trade&severity=in.(medium,high)&order=");
    await listSignals({ minSeverity: "high" });
    expect(query(calls[1])).toContain("&severity=in.(high)&order=");
  });

  it("filters by token addresses, and an empty list asks for nothing", async () => {
    await listSignals({ tokens: ["So11111111111111111111111111111111111111112", "FugyvQb7hrg71eL8iWu6cpZvg9HyJBXN761dzxNFpump"] });
    expect(query(calls[0])).toContain("&token_address=in.(So11111111111111111111111111111111111111112,FugyvQb7hrg71eL8iWu6cpZvg9HyJBXN761dzxNFpump)&");
    expect(await listSignals({ tokens: [] })).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it("pages with a time-and-key cursor so a run's same-time signals aren't skipped", async () => {
    const cursor = cursorFor({ detectedAt: "2026-12-04T14:10:00+00:00", key: 'off_hours_move:digest:1:"x":once:low' });
    expect(parseCursor(cursor)).toEqual({ at: "2026-12-04T14:10:00.000Z", key: 'off_hours_move:digest:1:"x":once:low' });
    expect(parseCursor("nope")).toBeNull();
    await listSignals({ cursor, before: "2026-01-01T00:00:00Z" });
    expect(decodeURIComponent(query(calls[0]))).toContain(
      '&or=(detected_at.lt."2026-12-04T14:10:00.000Z",and(detected_at.eq."2026-12-04T14:10:00.000Z",key.gt."off_hours_move:digest:1:\\"x\\":once:low"))&order=',
    );
    expect(query(calls[0])).not.toContain("detected_at=lt.");
    await expect(listSignals({ cursor: "bad" })).rejects.toThrow("Invalid cursor");
  });

  it("counts by severity and type", async () => {
    reply = [{ type: "risk", severity: "high" }, { type: "new_pool", severity: "low" }, { type: "new_pool", severity: "low" }];
    expect(await countSignalsSince(NOW)).toEqual({ total: 3, high: 1, medium: 0, low: 2, byType: { risk: 1, new_pool: 2 } });
    expect(query(calls[0])).toBe(`signals?select=type,severity&detected_at=gte.${new Date(NOW).toISOString()}&limit=20000`);
  });

  it("reads readings for a list of subjects in a time window", async () => {
    reply = [{ subject: "P1", read_at: "2026-12-04T14:00:00+00:00", value: "1000.5", data: { basePriceUsd: 1 } }];
    const rows = await readReadings("pool", ["P1", "P2"], NOW - 3_600_000, NOW);
    expect(query(calls[0])).toBe(
      `signal_readings?select=subject,read_at,value,data&kind=eq.pool&subject=in.("P1","P2")` +
        `&read_at=gte.${new Date(NOW - 3_600_000).toISOString()}&read_at=lte.${new Date(NOW).toISOString()}&limit=20000`,
    );
    expect(rows[0]).toEqual({ subject: "P1", readAt: Date.parse("2026-12-04T14:00:00Z"), value: 1000.5, data: { basePriceUsd: 1 } });
  });

  it("claims a run lock only when free and due", async () => {
    reply = [{ group_name: "fast" }];
    expect(await claimRun("fast", NOW, NOW - 540_000, 300_000)).toBe(true);
    const c = calls[0];
    expect(c.init.method).toBe("PATCH");
    expect(query(c)).toBe(
      "signal_runs?group_name=eq.fast&and=(or(started_at.is.null,started_at.lt." +
        new Date(NOW - 300_000).toISOString() +
        "),or(finished_at.is.null,finished_at.lt." +
        new Date(NOW - 540_000).toISOString() +
        "))",
    );
    expect((c.init.headers as Record<string, string>).Prefer).toBe("return=representation");
    reply = [];
    expect(await claimRun("fast", NOW, NOW, 300_000)).toBe(false);
  });

  it("keeps the last good stats when a run fails", async () => {
    reply = null;
    await finishRun("slow", { ok: false, error: "boom" });
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ started_at: null, status: "error", error: "boom" });
  });

  it("reads runs, treating empty stats as none", async () => {
    reply = [
      { group_name: "fast", started_at: null, finished_at: "2026-12-04T14:50:00+00:00", status: "ok", stats: { inserted: 2 } },
      { group_name: "slow", started_at: null, finished_at: null, status: null, stats: {} },
    ];
    const runs = await readRuns();
    expect(runs.fast.stats).toEqual({ inserted: 2 });
    expect(runs.slow).toEqual({ finishedAt: null, status: null, stats: null });
    expect(runs.sectors.stats).toBeNull();
  });
});
