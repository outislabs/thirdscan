/** Display formatters. Pure functions, safe on server and client. */

const compactUsd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 2,
});

export function formatUsdCompact(n: number | null): string {
  return n === null ? "—" : compactUsd.format(n);
}

/** Price with sensible precision; tiny prices get subscript zeros ($0.0₃4967). Used for every price on the site. */
export function formatPrice(n: number | null): string {
  if (n === null) return "—";
  if (n === 0) return "$0";
  const abs = Math.abs(n);
  if (abs >= 1) {
    return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: abs >= 1000 ? 2 : 4 })}`;
  }
  if (abs >= 0.001) {
    return `$${n.toLocaleString("en-US", { maximumSignificantDigits: 4 })}`;
  }
  // Three or more leading zeros: 0.0004967 -> $0.0₃4967 (subscript = count of zeros after "0.")
  const exp = Math.floor(Math.log10(abs));
  const zeros = -exp - 1;
  const digits = Math.round(abs * 10 ** (-exp + 3)).toString().slice(0, 4);
  const sub = String(zeros).replace(/\d/g, (d) => "₀₁₂₃₄₅₆₇₈₉"[Number(d)]);
  return `${n < 0 ? "-" : ""}$0.0${sub}${digits}`;
}

export function formatPercent(n: number | null): string {
  if (n === null) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(Math.abs(n) >= 100 ? 0 : 2)}%`;
}

/** "3m", "5h", "12d" since an ISO timestamp. */
export function formatAge(iso: string | null, now = Date.now()): string {
  if (!iso) return "—";
  const ms = now - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${Math.max(min, 1)}m`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 365) return `${d}d`;
  return `${(d / 365).toFixed(1)}y`;
}

/** "JUPyiw…NsDvCN" */
export function shortAddress(address: string, chars = 6): string {
  return address.length <= chars * 2 + 1 ? address : `${address.slice(0, chars)}…${address.slice(-chars)}`;
}

/** Whether a name and symbol say the same thing ("BONK" and "Bonk", "$WIF" and "wif"), so the symbol needn't be shown again. */
export function sameLabel(name: string, symbol: string): boolean {
  const norm = (v: string) => v.toLowerCase().replace(/^\$/, "").replace(/[\s._-]+/g, "");
  return norm(name) === norm(symbol);
}

/**
 * "Updated just now" / "Updated 5m ago". A timestamp a little after `now`
 * (made during this request, after its clock was read) counts as just now
 * instead of showing "—".
 */
export function updatedLabel(iso: string | null, now = Date.now()): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return "Updated recently";
  const ms = now - Date.parse(iso);
  if (ms < 60_000) return "Updated just now";
  return `Updated ${formatAge(iso, now)} ago`;
}

/**
 * "Memes -4.3 pts" -> { subject: "Memes", figure: "-4.3 pts" }: the words
 * before the first number, so a label can be sans and the figure mono.
 */
export function splitFigure(value: string): { subject: string; figure: string } {
  const m = /^(.*?)\s*([+\-\u2212$]?\d[\s\S]*)$/.exec(value.trim());
  if (!m || !m[1]) return { subject: "", figure: value.trim() };
  return { subject: m[1], figure: m[2] };
}
