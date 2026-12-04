/**
 * Response types for the CoinGecko endpoints we use. Only the fields we read
 * are typed; the API returns more. Onchain endpoints use JSON:API and send
 * numbers as strings.
 */

// ---------- JSON:API envelope (onchain / GeckoTerminal) ----------

export interface JsonApiRef<TType extends string = string> {
  id: string;
  type: TType;
}

export interface JsonApiResource<TType extends string, TAttrs, TRels = unknown> {
  id: string;
  type: TType;
  attributes: TAttrs;
  relationships?: TRels;
}

export interface JsonApiList<T, TIncluded = IncludedResource> {
  data: T[];
  included?: TIncluded[];
}

export interface JsonApiOne<T, TIncluded = IncludedResource> {
  data: T;
  included?: TIncluded[];
}

type Rel<TType extends string> = { data: JsonApiRef<TType> | null };

/** Numeric value sent as a string, or null when unavailable. */
export type NumStr = string | null;

export interface TimeframeNums {
  m5?: NumStr;
  m15?: NumStr;
  m30?: NumStr;
  h1?: NumStr;
  h6?: NumStr;
  h24?: NumStr;
}

export interface TxCounts {
  buys: number;
  sells: number;
  buyers: number;
  sellers: number;
}

// ---------- Pools ----------

export interface PoolAttributes {
  name: string;
  address: string;
  pool_created_at: string | null;
  base_token_price_usd: NumStr;
  quote_token_price_usd: NumStr;
  base_token_price_native_currency: NumStr;
  fdv_usd: NumStr;
  market_cap_usd: NumStr;
  reserve_in_usd: NumStr;
  price_change_percentage: TimeframeNums;
  volume_usd: TimeframeNums;
  transactions: Partial<Record<keyof TimeframeNums, TxCounts>>;
}

export interface PoolRelationships {
  base_token?: Rel<"token">;
  quote_token?: Rel<"token">;
  dex?: Rel<"dex">;
}

export type PoolResource = JsonApiResource<"pool", PoolAttributes, PoolRelationships>;

export type PoolInclude = "base_token" | "quote_token" | "dex";

export type TrendingDuration = "5m" | "1h" | "6h" | "24h";

// ---------- Tokens ----------

export interface TokenAttributes {
  address: string;
  name: string;
  symbol: string;
  decimals: number | null;
  image_url: string | null;
  coingecko_coin_id: string | null;
  total_supply: NumStr;
  normalized_total_supply?: NumStr;
  price_usd: NumStr;
  fdv_usd: NumStr;
  total_reserve_in_usd: NumStr;
  volume_usd: TimeframeNums;
  market_cap_usd: NumStr;
}

export interface TokenRelationships {
  top_pools?: { data: JsonApiRef<"pool">[] };
}

export type TokenResource = JsonApiResource<"token", TokenAttributes, TokenRelationships>;

export interface DexAttributes {
  name: string;
}

export type DexResource = JsonApiResource<"dex", DexAttributes>;

export type IncludedResource = TokenResource | DexResource | PoolResource;

// ---------- Pool trades ----------

export interface TradeAttributes {
  block_timestamp: string;
  tx_hash: string;
  tx_from_address: string;
  kind: "buy" | "sell";
  volume_in_usd: NumStr;
  is_anomalous?: boolean;
}

export type TradeResource = JsonApiResource<"trade", TradeAttributes>;

// ---------- Coins (aggregated CoinGecko data) ----------

export type CurrencyMap = Record<string, number | null>;

export interface CoinMarketData {
  current_price: CurrencyMap;
  market_cap: CurrencyMap;
  fully_diluted_valuation: CurrencyMap;
  total_volume: CurrencyMap;
  market_cap_rank: number | null;
  price_change_percentage_24h: number | null;
  price_change_percentage_7d: number | null;
  price_change_percentage_30d: number | null;
  circulating_supply: number | null;
  total_supply: number | null;
  max_supply: number | null;
  ath: CurrencyMap;
  atl: CurrencyMap;
  last_updated: string | null;
}

export interface Coin {
  id: string;
  symbol: string;
  name: string;
  web_slug?: string;
  asset_platform_id: string | null;
  platforms: Record<string, string>;
  categories: string[];
  description: Record<string, string>;
  links: Record<string, unknown>;
  image: { thumb: string; small: string; large: string };
  market_cap_rank: number | null;
  market_data?: CoinMarketData;
  last_updated: string | null;
}

// ---------- Categories ----------

export interface CategoryListItem {
  category_id: string;
  name: string;
}

export interface CategoryWithMarketData {
  id: string;
  name: string;
  market_cap: number | null;
  market_cap_change_24h: number | null;
  content: string | null;
  top_3_coins_id: string[];
  top_3_coins: string[];
  volume_24h: number | null;
  updated_at: string | null;
}

export type CategoryOrder =
  | "market_cap_desc"
  | "market_cap_asc"
  | "name_desc"
  | "name_asc"
  | "market_cap_change_24h_desc"
  | "market_cap_change_24h_asc";

// ---------- Token info (metadata, GT score, holders, authorities) ----------

/** "yes" / "no" as sent by the API; anything else is treated as unknown. */
export type YesNo = "yes" | "no" | "unknown" | null;

export interface TokenInfoAttributes {
  address: string;
  name: string;
  symbol: string;
  decimals: number | null;
  image_url: string | null;
  image?: { thumb: string | null; small: string | null; large: string | null };
  coingecko_coin_id: string | null;
  websites: string[];
  description: string | null;
  discord_url: string | null;
  telegram_handle: string | null;
  twitter_handle: string | null;
  gt_score: number | null;
  gt_score_details?: Partial<Record<"pool" | "transaction" | "creation" | "info" | "holders", number>>;
  gt_verified?: boolean;
  categories: string[];
  holders?: {
    count: number | null;
    distribution_percentage?: {
      top_10?: NumStr;
      "11_20"?: NumStr;
      "21_40"?: NumStr;
      rest?: NumStr;
    };
    last_updated?: string | null;
  } | null;
  mint_authority: YesNo;
  freeze_authority: YesNo;
  is_honeypot: YesNo;
  developer_holding_percentage?: NumStr;
  launchpad_details?: {
    graduation_percentage: number | null;
    completed: boolean;
    completed_at: string | null;
  } | null;
}

export type TokenInfoResource = JsonApiResource<"token", TokenInfoAttributes>;

// ---------- Top holders ----------

export interface TopHolder {
  rank: number;
  address: string;
  label: string | null;
  amount: NumStr;
  percentage: NumStr;
  value: NumStr;
}

export type TopHoldersResource = JsonApiResource<
  "top_holder",
  { last_updated_at: string | null; holders: TopHolder[] }
>;

// ---------- OHLCV ----------

/** [unix seconds, open, high, low, close, volume] */
export type OhlcvTuple = [number, number, number, number, number, number];

export type OhlcvTimeframe = "day" | "hour" | "minute" | "second";

export interface OhlcvResponse {
  data: { id: string; type: string; attributes: { ohlcv_list: OhlcvTuple[] } };
  meta?: {
    base?: { name: string; symbol: string; address: string };
    quote?: { name: string; symbol: string; address: string };
  };
}

// ---------- Real world assets (RWA) ----------

export type RwaAssetType = "stock" | "etf" | "commodity";

/** `/rwas/list` item: an underlying asset such as Apple (symbol = ticker). */
export interface RwaListItem {
  id: string;
  symbol: string;
  name: string;
  asset_type: RwaAssetType;
}

/** A token issued against an RWA. `id` is also a coin ID. */
export interface RwaToken {
  id: string;
  symbol: string;
  name: string;
  /** Asset platform ID -> contract address. */
  platforms: Record<string, string>;
}

/** `/rwas/issuers/{id}` */
export interface RwaIssuer {
  id: string;
  name: string;
  market_cap: number | null;
  volume_24h: number | null;
  tokens: RwaToken[];
  updated_at: string | null;
}

// ---------- Coins with market data (`/coins/markets`) ----------

export interface CoinMarketRow {
  id: string;
  symbol: string;
  name: string;
  image: string | null;
  current_price: number | null;
  market_cap: number | null;
  total_volume: number | null;
  price_change_percentage_24h_in_currency?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
}

/** `/coins/list?include_platform=true` item. */
export interface CoinListItem {
  id: string;
  symbol: string;
  name: string;
  platforms?: Record<string, string | null>;
}
