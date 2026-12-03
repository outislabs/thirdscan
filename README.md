# Thirdscan

Data and intelligence platform for Solana tokens, powered by the [CoinGecko API](https://docs.coingecko.com).

Built with Next.js (App Router), TypeScript and Tailwind CSS. Deployed on Vercel.

## Getting started

Requires Node.js 20.9+ and a CoinGecko **Pro** API key (Analyst plan). An Anthropic API key is optional; it powers the AI summary on token pages.

```bash
npm install
cp .env.example .env.local   # then set COINGECKO_API_KEY (and ANTHROPIC_API_KEY)
npm run dev                  # http://localhost:3000
```

| Script          | What it does                 |
| --------------- | ---------------------------- |
| `npm run dev`   | Dev server                   |
| `npm run build` | Production build             |
| `npm start`     | Serve the production build   |
| `npm run lint`  | ESLint                       |
| `npm test`      | Unit tests (Vitest)          |

### Deploying to Vercel

Import the repo in Vercel and add `COINGECKO_API_KEY` and `ANTHROPIC_API_KEY` under **Settings → Environment Variables** (Production and Preview). No other config is needed.

## How it's organised

```
src/
  app/
    page.tsx                  Tokens: live "Trending on Solana" table
    token/[address]/          Token intelligence page (+ not-found, error)
    stocks/, sectors/         Placeholder pages
    api/                      Route handlers (JSON, server-side only)
      networks/[network]/pools/trending
      networks/[network]/pools/new
      networks/[network]/pools/[pool]/ohlcv
      networks/[network]/tokens/[address]
      search
      categories
  components/                 UI (nav, search, tables, token page cards)
  lib/
    networks.ts               Chain registry (only Solana enabled)
    token-data.ts             Per-request loaders shared by the token page
    safety.ts                 Rule-based safety score (pure, tested)
    chart-ranges.ts, ohlcv.ts Chart ranges -> OHLCV candles
    ai/                       Server-only Claude client + AI summary
    coingecko/                Server-only CoinGecko Pro client
      client.ts               cgFetch: auth, caching, retries
      onchain.ts              Pools, token data/info, holders, OHLCV, search
      coins.ts                Coin by ID / by contract address
      categories.ts           Categories (list + market data)
      normalize.ts            JSON:API pools -> flat PoolRow
      types.ts, errors.ts
    format.ts                 Number/price/age formatting
```

### The CoinGecko client

- **The key stays on the server.** `lib/coingecko` imports `server-only`, so the build fails if it ends up in a client bundle. The key is sent as the `x-cg-pro-api-key` header to `https://pro-api.coingecko.com/api/v3`. The browser only ever calls our own pages and `/api` routes.
- **Caching.** Requests go through the Next.js data cache (`fetch` with `next.revalidate`), with TTLs that match CoinGecko's upstream cache: 30s for onchain, 60s for coins, 5 min for categories and 1h for the category list. Only 200 responses are cached. If a background refresh fails, the last good data keeps being served. `/api` responses also send `s-maxage` + `stale-while-revalidate` so Vercel's CDN can absorb traffic.
- **Rate limits.** A `429` is retried up to twice, honoring `Retry-After` or exponential backoff with jitter. After that the client throws `RateLimitError`, `/api` routes return `429` with `Retry-After`, and the UI shows a "rate limited" state while it keeps auto-refreshing. `5xx` and network errors get one retry. Plan-restricted endpoints throw `PlanRestrictedError`.
- **Chain-aware.** Every onchain/contract helper takes a `NetworkId` (`getTrendingPools("solana")`). `lib/networks.ts` maps it to the GeckoTerminal network ID and the CoinGecko asset platform ID. Disabled networks are rejected. To add a chain, enable it there.

### API routes

| Route | Notes |
| --- | --- |
| `GET /api/networks/solana/pools/trending?duration=24h&page=1` | `duration`: `5m`, `1h`, `6h`, `24h` |
| `GET /api/networks/solana/pools/new?page=1` | Pools created in the last 48h |
| `GET /api/networks/solana/tokens/{address}?include=top_pools` | Onchain token data |
| `GET /api/networks/solana/pools/{pool}/ohlcv?range=1d&token={address}` | Chart candles; `range`: `1h`, `4h`, `1d`, `1w` |
| `GET /api/search?q=bonk` | Up to 8 tokens by name, symbol or address (2-64 chars) |
| `GET /api/categories?order=market_cap_desc` | Categories with market data (`?list=1` for IDs only) |

Unknown or disabled networks return `404`, invalid params return `400`, and upstream rate limits return `429`.

## Token page

`/token/{address}` shows one Solana token: header with links, market stats, top pools, a candlestick chart of the main pool (1H/4H/1D/1W), holders, a safety score and an AI summary. Each card loads on its own, so a slow or failing section shows its own error and the rest of the page still renders. Unknown or invalid addresses return a real `404`.

The search box in the nav takes a token name, symbol or contract address. A pasted address goes straight to the token page.

### Safety score

A transparent, rule-based score from 0 to 100 (`lib/safety.ts`). Each check is pass (full points), warn (half) or fail (none), and shows a one-line reason:

| Check | Weight | Pass | Warn |
| --- | --- | --- | --- |
| Mint authority | 20 | Revoked | — |
| Freeze authority | 15 | Revoked | — |
| Top 10 holders (excluding LP wallets) | 20 | ≤ 25% | ≤ 50% |
| Main pool liquidity | 20 | ≥ $250K | ≥ $50K |
| Oldest pool age | 10 | ≥ 30 days | ≥ 3 days |
| GeckoTerminal score | 15 | ≥ 70 | ≥ 40 |

Checks without data are left out and the score is rescaled over the rest. 75+ is "lower risk", 50-74 "caution", below 50 "high risk". If CoinGecko flags the token as a honeypot, the rating is forced to "high risk" whatever the score.

### AI summary

The summary card uses **Claude Haiku 5.5** (`claude-haiku-5-5`) through the Anthropic API (`lib/ai`).

- **Input.** The data the page already loaded: name, description, market stats, the three largest pools, holder figures and every safety check. It makes no extra CoinGecko calls. Token text such as the description comes from the token's creator, so it's passed as data inside `<token_data>` tags, and the prompt tells Claude never to follow instructions found there.
- **Output.** 3-5 plain sentences: what the token is, how it's trading, and the main risks from the safety checks. No price predictions or buy/sell advice. Replies that are refused, cut off, too long or formatted as markdown are rejected rather than shown.
- **Caching.** Summaries are generated only when a token page is opened, then cached per token for 20 minutes (`unstable_cache`). Simultaneous requests for the same token share one Claude call. Failures aren't cached, so the next visit tries again.
- **Failures.** If the key is missing, Claude is rate-limited or the call fails, the card shows "Summary unavailable right now". The rest of the page is unaffected.
- **The key stays on the server.** `lib/ai` imports `server-only` and reads `ANTHROPIC_API_KEY` from the environment. The browser never talks to Anthropic.

---

Data provided by [CoinGecko](https://www.coingecko.com/en/api).
