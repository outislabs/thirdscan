import { Suspense } from "react";
import { unstable_rethrow } from "next/navigation";
import { CopyButton } from "@/components/ui/copy-button";
import { TokenAvatar } from "@/components/ui/token-avatar";
import { shortAddress } from "@/lib/format";
import { NETWORKS, type NetworkId } from "@/lib/networks";
import { buildSocialLinks } from "@/lib/social-links";
import { loadTokenInfo, type TokenCore } from "@/lib/token-data";

const linkClass =
  "inline-flex items-center rounded-md border border-border px-2.5 py-1 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-foreground";

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" className={linkClass}>
      {children}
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
        <span className="rounded-full border border-up/40 px-2.5 py-1 text-xs text-up">GT Verified</span>
      )}
      {links.map((l) => (
        <ExternalLink key={l.href} href={l.href}>
          {l.label}
        </ExternalLink>
      ))}
    </>
  );
}

export function TokenHeader({ network, token }: { network: NetworkId; token: TokenCore }) {
  const net = NETWORKS[network];
  return (
    <header className="space-y-3">
      <div className="flex items-center gap-3">
        <TokenAvatar src={token.imageUrl} symbol={token.symbol} size={44} />
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-baseline gap-x-2 text-xl font-semibold tracking-tight">
            <span className="truncate">{token.name}</span>
            <span className="text-base font-normal text-muted">{token.symbol}</span>
          </h1>
          <div className="mt-1 flex items-center gap-2 text-xs text-muted">
            <span className="rounded bg-surface-2 px-1.5 py-0.5">{net.label}</span>
            <code className="font-mono" title={token.address}>
              {shortAddress(token.address)}
            </code>
            <CopyButton value={token.address} label="Copy contract address" />
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {token.launchpad && !token.launchpad.completed && (
          <span className="rounded-full border border-accent/50 px-2.5 py-1 text-xs text-accent">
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
