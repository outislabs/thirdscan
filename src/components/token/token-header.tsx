import { Suspense } from "react";
import { unstable_rethrow } from "next/navigation";
import { ArrowUpRightIcon } from "@/components/icons";
import { CopyButton } from "@/components/ui/copy-button";
import { TokenAvatar } from "@/components/ui/token-avatar";
import { StarButton } from "@/components/watchlist/star-button";
import { formatPercent, formatPrice, shortAddress, sameLabel } from "@/lib/format";
import { NETWORKS, type NetworkId } from "@/lib/networks";
import { buildSocialLinks } from "@/lib/social-links";
import { loadTokenInfo, loadTokenPools, pickMainPool, type TokenCore } from "@/lib/token-data";

const linkClass =
  "inline-flex items-center gap-1 rounded-lg border border-border bg-surface-2/50 px-2.5 py-1.5 text-xs text-muted transition-colors hover:border-border-strong hover:text-foreground";

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" className={linkClass}>
      {children}
      <ArrowUpRightIcon size={12} className="text-subtle" />
    </a>
  );
}

/** Socials + badges from token info; streams in after the header. */
async function TokenMeta({ network, token }: { network: NetworkId; token: TokenCore }) {
  let info;
  try {
    info = await loadTokenInfo(network, token.address);
  } catch (err) {
    unstable_rethrow(err);
    return null; // Header still works without socials.
  }
  const links = buildSocialLinks(info);
  return (
    <>
      {info.gt_verified && (
        <span className="rounded-lg border border-up/30 bg-up/10 px-2.5 py-1.5 text-xs text-up">GT Verified</span>
      )}
      {links.map((l) => (
        <ExternalLink key={l.href} href={l.href}>
          {l.label}
        </ExternalLink>
      ))}
    </>
  );
}

/** 24h change chip next to the price, from the main pool (same cached pool data as the stats). */
async function PriceChange({ network, address }: { network: NetworkId; address: string }) {
  let change: number | null = null;
  try {
    change = pickMainPool(await loadTokenPools(network, address), address)?.priceChange.h24 ?? null;
  } catch (err) {
    unstable_rethrow(err);
  }
  if (change === null) return null;
  const up = change >= 0;
  return (
    <span
      className={`num inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm ${up ? "bg-up/12 text-up" : "bg-down/12 text-down"}`}
    >
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className={up ? "" : "rotate-180"}>
        <path d="M5 1.5 9 8H1z" fill="currentColor" />
      </svg>
      {formatPercent(change).replace(/^[+-]/, "")}
      <span className="sr-only">{up ? "up" : "down"}</span>
      <span className="text-xs opacity-70">24h</span>
    </span>
  );
}

export function TokenHeader({ network, token }: { network: NetworkId; token: TokenCore }) {
  const net = NETWORKS[network];
  return (
    <header>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-5">
        <div className="flex min-w-0 items-center gap-4">
          <span className="rounded-full ring-1 ring-border-strong ring-offset-4 ring-offset-card-top">
            <TokenAvatar src={token.imageUrl} symbol={token.symbol} size={52} />
          </span>
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[22px] font-medium tracking-tight">
              <span className="truncate">{token.name}</span>
              {!sameLabel(token.name, token.symbol) && (
                <span className="rounded-md bg-surface-3 px-2 py-0.5 text-xs font-medium text-muted">{token.symbol}</span>
              )}
              <StarButton token={{ address: token.address, symbol: token.symbol, name: token.name, imageUrl: token.imageUrl }} size={19} className="-ml-1" />
            </h1>
            <div className="mt-1.5 flex items-center gap-2 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden className="size-1.5 rounded-full bg-accent" />
                {net.label}
              </span>
              <span className="text-subtle">·</span>
              <code className="num" title={token.address}>
                {shortAddress(token.address)}
              </code>
              <CopyButton value={token.address} label="Copy contract address" />
            </div>
          </div>
        </div>
        <div className="sm:text-right">
          <p className="label-caps">Price</p>
          <div className="mt-1 flex flex-wrap items-center gap-3 sm:justify-end">
            <span className="num text-[34px] leading-none font-light tracking-tight sm:text-[40px]">
              {formatPrice(token.priceUsd)}
            </span>
            <Suspense fallback={null}>
              <PriceChange network={network} address={token.address} />
            </Suspense>
          </div>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {token.launchpad && !token.launchpad.completed && (
          <span className="rounded-lg border border-accent/30 bg-accent-soft px-2.5 py-1.5 text-xs text-accent">
            Bonding curve {token.launchpad.graduationPercentage ?? 0}%
          </span>
        )}
        <Suspense fallback={null}>
          <TokenMeta network={network} token={token} />
        </Suspense>
        <ExternalLink href={net.explorerTokenUrl(token.address)}>Explorer</ExternalLink>
        <ExternalLink href={`https://www.geckoterminal.com/${net.onchainId}/tokens/${token.address}`}>GeckoTerminal</ExternalLink>
        {token.coingeckoId && (
          <ExternalLink href={`https://www.coingecko.com/en/coins/${encodeURIComponent(token.coingeckoId)}`}>CoinGecko</ExternalLink>
        )}
      </div>
    </header>
  );
}
