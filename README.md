# Thirdscan

Data and intelligence platform for Solana tokens, powered by the [CoinGecko API](https://docs.coingecko.com).

Built with Next.js (App Router), TypeScript and Tailwind CSS. Deployed on Vercel.

## Getting started

Requires Node.js 20.9+ and a CoinGecko **Pro** API key (Analyst plan).

```bash
npm install
cp .env.example .env.local   # then set COINGECKO_API_KEY
npm run dev                  # http://localhost:3000
```

| Script          | What it does                 |
| --------------- | ---------------------------- |
| `npm run dev`   | Dev server                   |
| `npm run build` | Production build             |
| `npm start`     | Serve the production build   |
| `npm run lint`  | ESLint                       |

### Deploying to Vercel

Import the repo in Vercel and add `COINGECKO_API_KEY` under **Settings → Environment Variables** (Production and Preview). No other config is needed.

## How it's organised

```
src/
  app/
    page.tsx                  Tokens: live "Trending on Solana" table
    stocks/, sectors/         Placeholder pages
    api/                      Route handlers (JSON, server-side only)
      networks/[network]/pools/trending
      networks/[network]/pools/new
      networks/[network]/tokens/[address]
      categories
  components/                 UI (nav, tables, auto-refresh)
  lib/
    networks.ts               Chain registry (only Solana enabled)
    coingecko/                Server-only CoinGecko Pro client
      client.ts               cgFetch: auth, caching, retries
      onchain.ts              Trending/new pools, token data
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
| `GET /api/categories?order=market_cap_desc` | Categories with market data (`?list=1` for IDs only) |

Unknown or disabled networks return `404`, invalid params return `400`, and upstream rate limits return `429`.

---

Data provided by [CoinGecko](https://www.coingecko.com/en/api).
