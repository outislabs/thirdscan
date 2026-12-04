import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isMissingTable, SupabaseNotConfiguredError } from "@/lib/supabase/server";
import { readSnapshots, writeSnapshots } from "./snapshot-store";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co/");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const snap = {
  day: "2026-12-03",
  takenAt: "2026-12-03T00:05:00.000Z",
  estimated: false,
  totalVolumeUsd: 100,
  sectors: { memes: { volumeUsd: 100, sharePct: 100 } },
};

describe("snapshot store", () => {
  it("reads rows oldest first and maps numeric strings", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify([{ day: "2026-12-03", taken_at: snap.takenAt, estimated: true, total_volume_usd: "100.5", sectors: snap.sectors }]),
      ),
    );
    const rows = await readSnapshots("2026-11-04");
    expect(rows).toEqual([{ ...snap, estimated: true, totalVolumeUsd: 100.5 }]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://example.supabase.co/rest/v1/sector_snapshots?select=day,taken_at,estimated,total_volume_usd,sectors&day=gte.2026-11-04&order=day.asc",
    );
    expect(init.headers).toMatchObject({ apikey: "test-key", Authorization: "Bearer test-key" });
    expect(init.next).toMatchObject({ tags: ["sector-snapshots"] });
  });

  it("upserts with the right conflict resolution", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 201 }));
    await writeSnapshots([snap], { overwrite: true });
    await writeSnapshots([snap], { overwrite: false });
    const [[url, a], [, b]] = fetchMock.mock.calls;
    expect(url).toBe("https://example.supabase.co/rest/v1/sector_snapshots?on_conflict=day");
    expect(a.method).toBe("POST");
    expect(a.cache).toBe("no-store");
    expect(a.headers.Prefer).toBe("resolution=merge-duplicates,return=minimal");
    expect(b.headers.Prefer).toBe("resolution=ignore-duplicates,return=minimal");
    expect(JSON.parse(a.body)).toEqual([
      { day: snap.day, taken_at: snap.takenAt, estimated: false, total_volume_usd: 100, sectors: snap.sectors },
    ]);
  });

  it("skips empty writes", async () => {
    await writeSnapshots([], { overwrite: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("recognises a missing table", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ code: "PGRST205", message: "Could not find the table" }), { status: 404 }),
    );
    const err = await readSnapshots("2026-11-04").catch((e) => e);
    expect(isMissingTable(err)).toBe(true);
  });

  it("throws a config error without env vars", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    await expect(readSnapshots("2026-11-04")).rejects.toBeInstanceOf(SupabaseNotConfiguredError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
