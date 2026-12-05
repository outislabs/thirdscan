import { describe, expect, it, vi } from "vitest";

const cached: { keyParts: string[]; options: { revalidate?: number; tags?: string[] } }[] = [];
vi.mock("next/cache", () => ({
  unstable_cache: <T>(fn: T, keyParts: string[], options: { revalidate?: number; tags?: string[] }) => {
    cached.push({ keyParts, options });
    return fn;
  },
}));

const { RADAR_SNAPSHOT_SECONDS } = await import("./load-radar");

describe("radar snapshot", () => {
  it("is one cache entry, fresh for 2 minutes then served while it refreshes", () => {
    expect(RADAR_SNAPSHOT_SECONDS).toBe(120);
    expect(cached).toContainEqual({ keyParts: ["stock-radar-snapshot-v1"], options: { revalidate: 120, tags: ["stock-radar"] } });
  });
});
