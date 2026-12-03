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
  /** Validates a token / pool address on this chain. */
  addressPattern: RegExp;
  /** Block explorer token page, e.g. Solscan. */
  explorerTokenUrl: (address: string) => string;
  /** Block explorer wallet/account page. */
  explorerAccountUrl: (address: string) => string;
  enabled: boolean;
}

const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export const NETWORKS = {
  solana: {
    id: "solana",
    label: "Solana",
    onchainId: "solana",
    assetPlatformId: "solana",
    addressPattern: BASE58_ADDRESS,
    explorerTokenUrl: (a: string) => `https://solscan.io/token/${a}`,
    explorerAccountUrl: (a: string) => `https://solscan.io/account/${a}`,
    enabled: true,
  },
  // Listed so the shape is exercised; not enabled yet.
  ethereum: {
    id: "ethereum",
    label: "Ethereum",
    onchainId: "eth",
    assetPlatformId: "ethereum",
    addressPattern: EVM_ADDRESS,
    explorerTokenUrl: (a: string) => `https://etherscan.io/token/${a}`,
    explorerAccountUrl: (a: string) => `https://etherscan.io/address/${a}`,
    enabled: false,
  },
  base: {
    id: "base",
    label: "Base",
    onchainId: "base",
    assetPlatformId: "base",
    addressPattern: EVM_ADDRESS,
    explorerTokenUrl: (a: string) => `https://basescan.org/token/${a}`,
    explorerAccountUrl: (a: string) => `https://basescan.org/address/${a}`,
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

/** True if `address` is well-formed for an enabled network. */
export function isValidAddress(network: string, address: string): boolean {
  return isEnabledNetwork(network) && NETWORKS[network].addressPattern.test(address);
}
