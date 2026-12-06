import { describe, expect, it } from "vitest";
import type { SectorId, SectorSummary } from "./sectors";
import { readSectors, sectorHeadline } from "./summary";

function sector(id: SectorId, name: string, volume24hUsd: number, sharePct: number, change24hPct: number | null = null): SectorSummary {
  return { id, name, color: "#fff", volume24hUsd, sharePct, change24hPct, change7dPct: null, tokenCount: 10, topTokens: [] };
}

const SECTORS = [
  sector("memes", "Memes", 300, 40, -6),
  sector("defi", "DeFi", 200, 26.7, 2),
  sector("ai", "AI", 150, 20, 1),
  sector("stocks", "Tokenized stocks", 100, 13.3, null),
];

describe("readSectors", () => {
  it("finds the leader, the biggest 7-day gainer and loser, and the biggest price move", () => {
    const deltas: Partial<Record<SectorId, number>> = { memes: -0.2, defi: 3.1, ai: -2.4, stocks: 0.1 };
    const r = readSectors(SECTORS, (id, days) => (days === 7 ? (deltas[id] ?? null) : null));
    expect(r.leader?.id).toBe("memes");
    expect(r.window).toBe(7);
    expect(r.gainer).toMatchObject({ sector: { id: "defi" }, pts: 3.1 });
    expect(r.loser).toMatchObject({ sector: { id: "ai" }, pts: -2.4 });
    expect(r.mover?.id).toBe("memes");
    expect(sectorHeadline(r)).toBe(
      "Memes lead with 40.0% of tracked volume. DeFi gained the most share over 7 days (+3.1 pts); AI lost the most (−2.4 pts).",
    );
  });

  it("falls back to yesterday when no week-old day can be compared", () => {
    const r = readSectors(SECTORS, (id, days) => (days === 1 && id === "ai" ? 1.2 : null));
    expect(r.window).toBe(1);
    expect(sectorHeadline(r)).toBe("Memes lead with 40.0% of tracked volume. AI gained the most share since yesterday (+1.2 pts).");
  });

  it("doesn't call tiny moves gains or losses", () => {
    const r = readSectors(SECTORS, () => 0.3);
    expect(r.gainer).toBeNull();
    expect(r.loser).toBeNull();
    expect(sectorHeadline(r)).toBe("Memes lead with 40.0% of tracked volume. No sector's share moved 0.5 pts or more over 7 days.");
  });

  it("names the leader once when it also gained the most", () => {
    const deltas: Partial<Record<SectorId, number>> = { memes: 2, defi: -1.5 };
    expect(sectorHeadline(readSectors(SECTORS, (id) => deltas[id] ?? 0))).toBe(
      "Memes lead with 40.0% of tracked volume and gained the most share over 7 days (+2.0 pts); DeFi lost the most (−1.5 pts).",
    );
  });

  it("handles a loser alone, no history and no data", () => {
    expect(sectorHeadline(readSectors(SECTORS, (id) => (id === "defi" ? -1 : 0)))).toBe(
      "Memes lead with 40.0% of tracked volume. DeFi lost the most share over 7 days (−1.0 pts).",
    );
    expect(sectorHeadline(readSectors([sector("defi", "DeFi", 5, 100)], () => null))).toBe(
      "DeFi leads with 100.0% of tracked volume. Share changes appear once there's a day to compare with.",
    );
    expect(sectorHeadline(readSectors([], () => null))).toBe("No sector volume to compare yet.");
  });
});
