/**
 * Chain registry. Every data-layer helper takes a `NetworkId`, so adding a
 * chain later means flipping `enabled` (and checking its IDs), not rewriting
 * callers. Only Solana is enabled for now.
 *
 * This module has no secrets and is safe to import from client components.
 */

export interface NetworkConfig {
  /** Our internal ID, used in URLs and function arguments. */
  id: string;
  label: string;
  /** GeckoTerminal network ID for `/onchain/networks/{network}/...`. */
  onchainId: string;
  /** CoinGecko asset platform ID for `/coins/{platform}/contract/{address}`. */
  assetPlatformId: string;
  enabled: boolean;
}

export const NETWORKS = {
  solana: {
    id: "solana",
    label: "Solana",
    onchainId: "solana",
    assetPlatformId: "solana",
    enabled: true,
  },
  // Listed so the shape is exercised; not enabled yet.
  ethereum: {
    id: "ethereum",
    label: "Ethereum",
    onchainId: "eth",
    assetPlatformId: "ethereum",
    enabled: false,
  },
  base: {
    id: "base",
    label: "Base",
    onchainId: "base",
    assetPlatformId: "base",
    enabled: false,
  },
} as const satisfies Record<string, NetworkConfig>;

export type NetworkId = keyof typeof NETWORKS;

export const DEFAULT_NETWORK: NetworkId = "solana";

export function isNetworkId(value: string): value is NetworkId {
  return Object.prototype.hasOwnProperty.call(NETWORKS, value);
}

export function isEnabledNetwork(value: string): value is NetworkId {
  return isNetworkId(value) && NETWORKS[value].enabled;
}

export function enabledNetworks(): NetworkConfig[] {
  return Object.values(NETWORKS).filter((n) => n.enabled);
}

export class UnsupportedNetworkError extends Error {
  constructor(public readonly network: string) {
    super(`Unsupported or disabled network: ${network}`);
    this.name = "UnsupportedNetworkError";
  }
}

/** Resolve a network ID to its config, throwing if unknown or disabled. */
export function getNetwork(value: string): NetworkConfig {
  if (!isEnabledNetwork(value)) throw new UnsupportedNetworkError(value);
  return NETWORKS[value];
}
