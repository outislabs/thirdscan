import { unstable_rethrow } from "next/navigation";
import { Card, SectionError } from "@/components/ui/card";
import { num, type TokenInfoAttributes, type TopHolder } from "@/lib/coingecko";
import { describeError } from "@/lib/describe-error";
import { shortAddress } from "@/lib/format";
import { NETWORKS, type NetworkId } from "@/lib/networks";
import { loadTokenInfo, loadTopHolders } from "@/lib/token-data";

const SEGMENTS = [
  { key: "top_10", label: "Top 10", className: "bg-accent" },
  { key: "11_20", label: "11–20", className: "bg-accent/60" },
  { key: "21_40", label: "21–40", className: "bg-accent/30" },
  { key: "rest", label: "Rest", className: "bg-surface-3" },
] as const;

const LP = /\bLP\b/i;

export async function TokenHolders({ network, address }: { network: NetworkId; address: string }) {
  const [infoRes, holdersRes] = await Promise.allSettled([
    loadTokenInfo(network, address),
    loadTopHolders(network, address),
  ]);
  for (const r of [infoRes, holdersRes]) if (r.status === "rejected") unstable_rethrow(r.reason);

  const info: TokenInfoAttributes | null = infoRes.status === "fulfilled" ? infoRes.value : null;
  const holders: TopHolder[] | null = holdersRes.status === "fulfilled" ? holdersRes.value : null;

  if (!info && !holders) {
    const err = infoRes.status === "rejected" ? infoRes.reason : (holdersRes as PromiseRejectedResult).reason;
    return (
      <Card title="Holders">
        <SectionError {...describeError(err, "Holder data")} />
      </Card>
    );
  }

  const count = info?.holders?.count ?? null;
  const dist = info?.holders?.distribution_percentage;
  const segments = SEGMENTS.map((s) => ({ ...s, pct: num(dist?.[s.key]) })).filter((s) => s.pct !== null);
  const net = NETWORKS[network];

  return (
    <Card
      title="Holders"
      action={
        count !== null && (
          <span className="text-xs text-muted">
            <span className="num text-sm text-foreground">{count.toLocaleString("en-US")}</span> holders
          </span>
        )
      }
    >
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] md:items-start lg:gap-10">
      {segments.length > 0 && (
        <div>
          <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label="Supply distribution">
            {segments.map((s) => (
              <div key={s.key} className={s.className} style={{ width: `${s.pct}%` }} />
            ))}
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-x-5 gap-y-1.5 text-xs text-muted">
            {segments.map((s) => (
              <li key={s.key} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <span aria-hidden className={`size-2 rounded-full ${s.className}`} />
                  {s.label}
                </span>
                <span className="num text-foreground">{s.pct!.toFixed(1)}%</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-subtle">Share of supply by holder rank, including LP wallets.</p>
        </div>
      )}

      {holders && holders.length > 0 ? (
        <ol className="divide-y divide-border border-t border-border text-sm md:border-t-0">
          {holders.slice(0, 10).map((h) => (
            <li key={h.address} className="flex items-center gap-2.5 py-2.5">
              <span className="num w-5 shrink-0 text-right text-xs text-subtle">{h.rank}</span>
              <a
                href={net.explorerAccountUrl(h.address)}
                target="_blank"
                rel="noopener noreferrer"
                className="num min-w-0 truncate text-xs text-muted hover:text-foreground"
                title={h.address}
              >
                {shortAddress(h.address, 4)}
              </a>
              {h.label && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] ${LP.test(h.label) ? "bg-accent/15 text-accent" : "bg-surface-3 text-muted"}`}
                >
                  {h.label}
                </span>
              )}
              <span className="num ml-auto">{num(h.percentage)?.toFixed(2) ?? "—"}%</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">Top holder list unavailable.</p>
      )}
      </div>
    </Card>
  );
}
