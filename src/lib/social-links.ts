/**
 * Build safe outbound links from token metadata. Token creators write these
 * fields, so they're validated rather than trusted (e.g. a twitter_handle of
 * "user/status/123" becomes "user").
 */

export interface SocialLink {
  kind: "website" | "x" | "telegram" | "discord";
  label: string;
  href: string;
}

function httpUrl(value: string | null | undefined): URL | null {
  if (!value) return null;
  try {
    const u = new URL(value.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}

function handle(value: string | null | undefined, pattern: RegExp): string | null {
  if (!value) return null;
  const h = value.trim().replace(/^@/, "").split(/[/?#\s]/)[0];
  return pattern.test(h) ? h : null;
}

export function buildSocialLinks(info: {
  websites?: string[] | null;
  twitter_handle?: string | null;
  telegram_handle?: string | null;
  discord_url?: string | null;
}): SocialLink[] {
  const links: SocialLink[] = [];
  for (const w of (info.websites ?? []).slice(0, 2)) {
    const u = httpUrl(w);
    if (u) links.push({ kind: "website", label: u.hostname.replace(/^www\./, ""), href: u.toString() });
  }
  const x = handle(info.twitter_handle, /^[A-Za-z0-9_]{1,15}$/);
  if (x) links.push({ kind: "x", label: `@${x}`, href: `https://x.com/${x}` });
  const tg = handle(info.telegram_handle, /^[A-Za-z0-9_]{4,32}$/);
  if (tg) links.push({ kind: "telegram", label: "Telegram", href: `https://t.me/${tg}` });
  const d = httpUrl(info.discord_url);
  if (d && /(^|\.)discord\.(gg|com)$/.test(d.hostname)) links.push({ kind: "discord", label: "Discord", href: d.toString() });
  return links;
}
