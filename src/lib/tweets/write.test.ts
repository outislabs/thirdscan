import { describe, expect, it, vi } from "vitest";
import type { MessagesClient } from "@/lib/ai/token-summary";
import type { TweetStory } from "./types";
import { acceptBodies, TWEET_SYSTEM_PROMPT, writeBodies } from "./write";

vi.mock("server-only", () => ({}));

const story = (over: Partial<TweetStory> = {}): TweetStory => ({
  kind: "sector_rotation",
  subjectKey: "sector:memes",
  priority: 3,
  facts: ["Sector: Memes", "Share of tracked Solana DEX volume: 31.2% a day earlier, 35.4% now", "Change: up 4.2 percentage points in about a day"],
  path: "/sectors",
  template: "Rotation on Solana: Memes went from 31.2% to 35.4% of tracked DEX volume in a day (up 4.2 pts).",
  ...over,
});

const reply = (tweets: { id: string; body: string }[], stop_reason = "end_turn") =>
  ({ stop_reason, content: [{ type: "text", text: JSON.stringify({ tweets }) }] }) as never;

const client = (create: ReturnType<typeof vi.fn>): MessagesClient => ({ messages: { create } }) as unknown as MessagesClient;

describe("acceptBodies", () => {
  const stories = [story(), story({ kind: "market_pulse", subjectKey: "market" })];

  it("keeps valid bodies by story index", () => {
    const out = acceptBodies(JSON.stringify({ tweets: [{ id: "s1", body: "Memes now 35.4% of Solana DEX volume, up from 31.2%." }] }), stories);
    expect([...out.keys()]).toEqual([1]);
  });

  it("drops made-up numbers, unknown ids, duplicates and bad JSON", () => {
    const raw = JSON.stringify({
      tweets: [
        { id: "s0", body: "Memes up 9% today" },
        { id: "s7", body: "Memes 35.4%" },
        { id: "x", body: "Memes 35.4%" },
      ],
    });
    expect(acceptBodies(raw, stories).size).toBe(0);
    expect(acceptBodies("not json", stories).size).toBe(0);
  });
});

describe("writeBodies", () => {
  it("uses Claude's body when it passes and the template when it doesn't", async () => {
    const create = vi.fn().mockResolvedValue(
      reply([
        { id: "s0", body: "Memes took 35.4% of Solana DEX volume, up from 31.2% a day ago." },
        { id: "s1", body: "Memes will pump to 50%" },
      ]),
    );
    const out = await writeBodies([story(), story({ subjectKey: "sector:ai" })], { client: client(create) });
    expect(out[0]).toEqual({ body: "Memes took 35.4% of Solana DEX volume, up from 31.2% a day ago.", model: "claude-haiku-5-5" });
    expect(out[1]).toEqual({ body: story().template, model: null });
    const call = create.mock.calls[0][0];
    expect(call.system).toBe(TWEET_SYSTEM_PROMPT);
    expect(call.messages[0].content).toContain("<stories>");
  });

  it("falls back to templates when Claude fails, refuses or is skipped", async () => {
    const failing = vi.fn().mockRejectedValue(new Error("down"));
    expect(await writeBodies([story()], { client: client(failing) })).toEqual([{ body: story().template, model: null }]);
    const refusing = vi.fn().mockResolvedValue(reply([], "refusal"));
    expect(await writeBodies([story()], { client: client(refusing) })).toEqual([{ body: story().template, model: null }]);
    const unused = vi.fn();
    expect(await writeBodies([story()], { client: client(unused), useAi: false })).toEqual([{ body: story().template, model: null }]);
    expect(unused).not.toHaveBeenCalled();
  });
});
