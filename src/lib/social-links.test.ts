import { describe, expect, it } from "vitest";
import { buildSocialLinks } from "./social-links";

describe("buildSocialLinks", () => {
  it("cleans handles and rejects unsafe URLs", () => {
    const links = buildSocialLinks({
      websites: ["https://www.jup.ag/", "javascript:alert(1)"],
      twitter_handle: "Kenzkxz/status/2128022571425701994",
      telegram_handle: "@jup_marketing",
      discord_url: "https://evil.example.com/discord.gg",
    });
    expect(links).toEqual([
      { kind: "website", label: "jup.ag", href: "https://www.jup.ag/" },
      { kind: "x", label: "@Kenzkxz", href: "https://x.com/Kenzkxz" },
      { kind: "telegram", label: "Telegram", href: "https://t.me/jup_marketing" },
    ]);
  });

  it("accepts discord.gg and handles missing fields", () => {
    expect(buildSocialLinks({ discord_url: "https://discord.gg/jup" })).toEqual([
      { kind: "discord", label: "Discord", href: "https://discord.gg/jup" },
    ]);
    expect(buildSocialLinks({})).toEqual([]);
  });
});
