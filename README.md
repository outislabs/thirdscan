# Thirdscan

**Live: [https://thirdscan.com](https://thirdscan.com)**

Thirdscan is the intelligence layer for Solana: it turns raw onchain and market data into signals you can act on. **Pulse** shows what's moving right now (an AI market brief, live signals, sector share and tokenized stocks against their real share prices). Every token gets a **report**: price and pools, a transparent safety score (mint and freeze authority, holder concentration, liquidity, pool age, trust score), trading pressure, holders and a plain-English AI summary. **Ask Thirdscan** answers questions like "AI tokens with over $1M liquidity, by volume" by turning them into filters and running them against live data; the **Screener** does the same with filters you set. There is also a **Tokens** table, the **Tokenized Stocks Radar**, **Sector Rotation**, a **signal history** and a **whale tracker**. Everything is public. Signing in (email or a Solana wallet, via Privy) adds a watchlist, watchlist signals and saved screens.

Built with Next.js (App Router), TypeScript and Tailwind CSS, on Vercel, with Supabase for stored data and Claude Haiku for the AI text. Market and onchain data: [CoinGecko API](https://www.coingecko.com/en/api/?utm_source=thirdscan&utm_medium=referral).

| Landing | Pulse |
| --- | --- |
| ![Landing page](docs/screenshots/landing.png) | ![Pulse](docs/screenshots/pulse.png) |
| **Token report** | **Ask Thirdscan** |
| ![Token report for Bonk](docs/screenshots/token-report.png) | ![Ask Thirdscan results](docs/screenshots/ask.png) |

## Setup

Requires Node.js 20.9+ and a CoinGecko **Pro** API key (Analyst plan). Everything else is optional; each missing key switches off only its feature.

| Variable | Needed for | Without it |
| --- | --- | --- |
| `COINGECKO_API_KEY` | All market and onchain data | Required |
| `ANTHROPIC_API_KEY` | AI token summary, market brief, Ask parsing and summary | AI text shows "unavailable" and Ask can't read questions; the Screener and everything else work |
| `FINNHUB_API_KEY` | Real US stock prices on the Stocks Radar | Radar lists tokens without stock prices or gaps |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Signals, sector history, whale tracker, watchlists | Those pages show "not set up" |
| `CRON_SECRET` | Protects `/api/cron/*` | Cron routes refuse every call |
| `NEXT_PUBLIC_PRIVY_APP_ID`, `PRIVY_APP_SECRET`, `PRIVY_VERIFICATION_KEY` | Optional sign-in | Sign in, stars and Save are hidden |

All keys except the Privy app ID are server-only: no `NEXT_PUBLIC_` prefix, and every third-party call runs on the server.

1. **Clone and install**

   ```bash
   git clone https://github.com/outislabs/thirdscan.git
   cd thirdscan
   npm install
   ```

2. **Environment.** `cp .env.example .env.local` and fill in the keys above. `.env.example` contains only empty values and comments; `.env*` files other than it are git-ignored.

3. **Supabase migrations.** Create a free Supabase project, then run each file in `supabase/migrations/` in the **SQL Editor**, in order:

   | File | Creates |
   | --- | --- |
   | `20261204000000_sector_snapshots.sql` | Daily sector snapshots (Sector Rotation history) |
   | `20261204120000_signals.sql` | Signals and the run locks of the signal runner |
   | `20261209000000_user_data.sql` | Watchlists and saved screens (sign-in) |
   | `20261214000000_large_trades.sql` | Large trades for the whale tracker |

   Every table has row level security on and no policies: only the server, with the service role key, can read or write.

4. **pg_cron (signal detection every 10 minutes).** Vercel Hobby crons run once a day, so Supabase calls the app instead. After deploying, open [`supabase/cron/signals-schedule.sql`](supabase/cron/signals-schedule.sql), replace the app URL and `CRON_SECRET` placeholders (they are stored in Supabase Vault), and run it in the SQL Editor. It enables `pg_cron` and `pg_net` and schedules `GET /api/cron/signals` every 10 minutes. The daily sector snapshot cron is registered by `vercel.json`.

5. **Run locally**

   ```bash
   npm run dev     # http://localhost:3000
   npm test        # unit tests (Vitest)
   ```

   `npm run dev` never writes signals to the shared database; detection runs only in production builds or through the cron route (`curl -H "Authorization: Bearer $CRON_SECRET" "http://localhost:3000/api/cron/signals?wait=1"`).

| Script          | What it does                 |
| --------------- | ---------------------------- |
| `npm run dev`   | Dev server                   |
| `npm run build` | Production build             |
| `npm start`     | Serve the production build   |
| `npm run lint`  | ESLint                       |
| `npm test`      | Unit tests (Vitest)          |

**Deploying to Vercel.** Import the repo and add the variables above under **Settings → Environment Variables** (Production and Preview).

## How the CoinGecko API is used

Every call goes from the server to `https://pro-api.coingecko.com/api/v3` with the `x-cg-pro-api-key` header, through a cached client in `src/lib/coingecko` (TTLs matched to CoinGecko's own cache, 429 retries, a monthly budget guard). The browser never sees the key.

**Onchain (GeckoTerminal) endpoints, network `solana`**

| Endpoint | Powers |
| --- | --- |
| `/onchain/networks/solana/trending_pools` | Tokens table, Pulse, the landing demo, trending signals, the whale-pool list, safety and holder checks on trending tokens |
| `/onchain/networks/solana/new_pools` | New-pool signals, the "New pools · 1h" tile |
| `/onchain/pools/megafilter` | The query engine behind Ask Thirdscan, the Screener and the landing demo (filters on liquidity, volume, FDV, age, price change, buy/sell pressure, holders) |
| `/onchain/search/pools` | Global token search (top bar and ⌘K) |
| `/onchain/networks/solana/tokens/{address}` | Token report header and stats |
| `/onchain/networks/solana/tokens/multi/{addresses}` | Batch prices for the watchlist, Stocks Radar and sector members |
| `/onchain/networks/solana/tokens/{address}/info` | Safety score inputs: mint and freeze authority, holder count and distribution, GeckoTerminal trust score; links and description on the token report |
| `/onchain/networks/solana/tokens/{address}/pools` | Token report "Top pools", liquidity and pool age |
| `/onchain/networks/solana/tokens/{address}/top_holders` | Holders section and the top-10 concentration in the safety score |
| `/onchain/networks/solana/tokens/{address}/ohlcv/{timeframe}` | 24h sparklines when a token has no main pool |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | Token report price chart and 24h sparklines |
| `/onchain/networks/solana/pools/{pool}/trades` | Whale signals, buy/sell pressure on the token report, and the whale tracker (`/whales`, `/wallet/[address]`) |
| `/onchain/categories/pump-fun/pools` | Memecoin members of the Memes sector |

**Coin, category and RWA endpoints**

| Endpoint | Powers |
| --- | --- |
| `/coins/categories`, `/coins/categories/list` | Sector Rotation and sector tags in Ask results |
| `/coins/markets?category=…` | Sector members (AI, DeFi, DePIN, RWA, memes) |
| `/coins/list?include_platform=true` | Keeping sector members that have a Solana contract |
| `/rwas/list`, `/rwas/issuers/{id}` | Tokenized Stocks Radar: which Solana tokens are stocks, and their tickers |
| `/key` | Monthly usage check that slows the signal runner near the plan limit |

Attribution: a "Powered by CoinGecko API" line sits under the data on every page, per CoinGecko's attribution guide; [/docs](https://thirdscan.com/docs) describes every data source.

## How Solana is used

Thirdscan is Solana-only.

- **Onchain data.** Every token, pool, trade and holder comes from Solana via the endpoints above: trending and new pools across Solana DEXes (Raydium, Orca, Meteora, pump.fun and others), each pool's large swaps with the signer wallet, a token's top holders, and its SPL mint metadata.
- **Token safety.** The safety score reads Solana-specific risk: whether the **mint authority** (more tokens can be minted) or **freeze authority** (balances can be frozen) is still active, holder concentration excluding liquidity pools, liquidity depth and pool age.
- **Tokenized stocks on Solana.** The Stocks Radar lists tokenized equities issued on Solana (xStocks, Ondo, Backpack Securities, Securitize) and compares each token's onchain price with the real share price from Finnhub, flagging premiums, discounts and gaps.
- **Whales.** Large swaps in the busiest Solana pools are kept with the trader's wallet address. `/whales` ranks wallets and `/wallet/[address]` lists a wallet's large trades, with links to Solscan.
- **Solana wallet sign-in.** Privy is set to Solana-only wallets: sign in with an external Solana wallet (for example Phantom or Solflare) or by email; no embedded wallets are created. Access tokens are verified on the server with Privy's verification key, and the watchlist and saved screens are stored against your Privy user ID.

## Brand

Dark only, on pure black. Tokens live in `src/app/globals.css` (`@theme`):

- **Surfaces:** background `#000000`, sidebar `#050506`, cards `#0D0D10` to `#08080A` (top to bottom), inner panels `#121216`, hairlines white at 6% and 8%.
- **Accent:** light Solana purple `#A97CFF` for links, active states and AI labels.
- **Buttons:** primary is plain white with black text (`.btn-primary`), secondary is outlined (`.btn-secondary`).
- **Solana colours stay subtle.** The gradient (`#9945FF` to `#14F195`, `.text-sol`) is only on "Solana." in the landing headline, plus a very faint hero glow. The Ask bar and demo question use `.ask-field`: a white 10% hairline with a faint purple glow only on focus. The AI brief card (`.card-accent`) has a very faint purple tint.
- **Headers.** The landing header is sticky, clear at the top and blurred with a hairline once you scroll, with a white "Open app". In the app, desktop has a slim 56 px bar: a breadcrumb (sidebar section / page), a centred global search that ⌘K or / focuses on every page, and the network; the page title and subtitle sit at the top of the page. Mobile has a compact sticky blurred bar: wordmark left, search and menu (the drawer opens from the right) on the right.
- **Mobile density.** Below 640 px, cards, section headers, signal rows and stat tiles use about 25% less padding (15 px instead of 20 px), and the gaps between cards drop from 16 px to 12 px (12 px to 9 px where they were already tighter); page padding is 12 px. The market brief's three stats are a compact list there (label and value on one line, the note under) instead of three tall panels. From 640 px up nothing changes.
- **Data colours, for data only:** up `#5EE26B` (a yellower green, so it never reads as the Solana green), down `#FF5D6C`, warn `#F5B84A`.
- **Logo:** the lowercase "thirdscan" wordmark with its mark (`public/thirdscan-wordmark.png`, `Wordmark` in `components/brand.tsx`) in the sidebar, mobile header and landing page. The mark alone is `public/thirdscan-mark.svg` (and `LogoMark` in `components/icons.tsx`) and is the favicon, since a wordmark can't be read at 16 px; favicons are `src/app/icon.svg`, `favicon.ico` and `apple-icon.png`.

## How it's organised

```
src/
  app/
    page.tsx                  Landing page (/), no app shell
    (app)/                    App pages, sharing the sidebar and top bar (layout.tsx)
      pulse/                  Pulse
      tokens/                 Tokens: live "Trending on Solana" table
      token/[address]/        Token intelligence page (+ not-found, error)
      stocks/                 Tokenized Stocks Radar
      sectors/                Sector Rotation
      signals/                Signal history (filters in the URL, day groups, paging)
      watchlist/              Starred tokens and saved screens (signed in)
      whales/, wallet/[address]/  Whale tracker: top wallets by large-trade volume (24h) and one wallet's large trades
      docs/                   Data sources, how signals and the safety score work, AI disclaimer (numbers read from the live config)
    api/                      Route handlers (JSON, server-side only)
      networks/[network]/pools/trending
      networks/[network]/pools/new
      networks/[network]/pools/[pool]/ohlcv
      networks/[network]/tokens/[address]
      search
      stocks
      sectors
      cron/sector-snapshot      Daily Vercel Cron (CRON_SECRET)
      cron/sector-backfill      One-off estimated 30-day history (CRON_SECRET)
      cron/signals              Signal detection, every 10 min via Supabase pg_cron (CRON_SECRET)
      signals                   Signal feed (newest first, filter + cursor)
      me                        Signed-in user's ID (Privy bearer token on every /api/me route)
      me/watchlist              Watchlist (GET with ?with=market, POST, DELETE)
      me/signals                Signals for the user's watchlist tokens
      me/screens, me/screens/[id]  Saved screens (list, create, rename, delete)
      categories
  components/                 UI (shell, landing, search, tables, token page cards)
  lib/
    networks.ts               Chain registry (only Solana enabled)
    token-data.ts             Per-request loaders shared by the token page
    safety.ts                 Rule-based safety score (pure, tested)
    chart-ranges.ts, ohlcv.ts Chart ranges -> OHLCV candles
    ai/                       Server-only Claude client, AI summaries, Ask parsing + AI rate limit
    query/                    Query engine (schema, routes, ranking, filter chips) for Ask Thirdscan and the Screener
    landing.ts                Landing page data: live demo query and real stats
    stocks/                   Stock token list, radar rows, loaders
    stock-quotes/             Server-only Finnhub quote client
    market-hours.ts           US market calendar (holidays, early closes)
    sectors/                  Sector membership, overview, snapshots, history
    signals/                  Signals engine: config, pure detectors, dedupe, schedule, store, runner
    supabase/                 Server-only Supabase REST client
    auth/                     Privy access-token verification (jose), account label
    user-data/                Per-user store (watchlist, saved screens), validation, route wrapper
    watchlist/                Watchlist rows with live market data and safety
    token-markets.ts          Solana DEX price/volume/liquidity for many tokens
    cron-auth.ts              CRON_SECRET check for cron routes
    rate-limit.ts             In-memory sliding-window rate limiter
    coingecko/                Server-only CoinGecko Pro client
      client.ts               cgFetch: auth, caching, retries
      onchain.ts              Pools, token data/info, holders, OHLCV, search
      rwas.ts                 Real world assets: issuers and their tokens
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
| `GET /api/stocks` | Tokenized Stocks Radar rows, market status and quote notices |
| `GET /api/sectors` | Sector volumes, shares, market-cap-weighted changes and top 5 tokens |
| `GET /api/categories?order=market_cap_desc` | Categories with market data (`?list=1` for IDs only) |
| `GET /api/signals?category=risk&type=risk&severity=high&cursor={nextCursor}&limit=50` | Detected signals, newest first. `category`: `all`, `tokens`, `stocks`, `risk`, `market`; `type`: one signal type; `severity`: minimum, `medium` or `high`. Page back by passing the response's `nextCursor` as `cursor` (time and key, so signals written in the same run aren't skipped); `before={ISO}` starts from a time instead. The first page carries `stale` (ISO) when it's the last good copy |

Unknown or disabled networks return `404`, invalid params return `400`, and upstream rate limits return `429`.

## Token page

`/token/{address}` is an intelligence report on one Solana token. Unknown or invalid addresses return a real `404`. Each section loads on its own, so a slow or failing one shows its own error and the rest of the page still renders.

- **Overview:** header with links, a **verdict** line and market stats. The verdict is rule-based (`lib/token-report.ts`, no AI): the safety rating and score, the 24h move and volume, failed safety checks, the top 10 non-LP wallets' share, and one-sided trading when 70% or more of the day's wallets were on one side.
- **Prices** everywhere on the site (tables, token page, chart axis and crosshair, Ask, signals) go through `formatPrice`: from three zeros after the point they use subscript zeros, so $0.0004967 shows as $0.0₃4967.
- **Header:** the symbol chip beside the name is hidden when it says the same thing (case, a leading $ and spacing ignored, e.g. "Pippin" and "pippin").
- **Market stats** (volume, liquidity, 1h change, market cap, FDV, pool age) leave out any tile with no data instead of showing "—", e.g. market cap for tokens CoinGecko has no circulating supply for.
- **01 Summary:** the AI summary.
- **02 Risk:** the safety score, gauge beside its checks.
- **03 Price:** chart of the main pool (1H/4H/1D/1W). Time-axis labels are explicit and in UTC like the crosshair ("15:00", "7 Dec" for a new day, "Dec", "2026"), and marks are evenly spaced, so a new day no longer shows as a bare "7" crowding the times (`chartTickLabel`).
- **04 Trading:** buy and sell pressure (share of unique wallets, last hour and 24h, summed across the pools where the token is the base token) and the biggest trades in the main pool today. "Large" is 1% of the main pool's liquidity, between $1K and $25K; one extra CoinGecko call, cached 30 s like the other pool data.
- **05 Holders** and **06 Liquidity** (top pools).

On wide screens a sticky index beside the report shows where you are. On phones the section subtitles ("why it matters") are hidden, sections sit 20 px apart instead of 32 px, and the stat tiles are denser.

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

CoinGecko leaves mint and freeze authority empty for some pump.fun tokens (3 of the top 35 trending pump.fun tokens on 7 Dec 2026; every pump.fun token that did report showed both revoked). Pump.fun revokes both at launch, so when the token is a confirmed pump.fun launch, empty authorities pass as "Revoked by Pump.fun (set at launch)". Confirmed means CoinGecko's launchpad flag plus either a PumpSwap / pump.fun pool or a mint address ending in "pump" (`isPumpFunLaunch`); the flag alone isn't enough, since other launchpads set it too. A reported value always wins, and other tokens with empty data stay "n/a".

Checks without data are left out and the score is rescaled over the rest. 75+ is "lower risk", 50-74 "caution", below 50 "high risk". If CoinGecko flags the token as a honeypot, the rating is forced to "high risk" whatever the score.

### AI summary

The summary card uses **Claude Haiku 5.5** (`claude-haiku-5-5`) through the Anthropic API (`lib/ai`).

- **Input.** The data the page already loaded: name, description, market stats, the three largest pools, holder figures and every safety check. It makes no extra CoinGecko calls. Token text such as the description comes from the token's creator, so it's passed as data inside `<token_data>` tags, and the prompt tells Claude never to follow instructions found there.
- **Output.** 3 or 4 plain sentences (asked for in the prompt, under 90 words; anything past the fourth sentence is cut, without splitting decimals like $0.2317): what the token is, how it's trading, and the main risks from the safety checks. No price predictions or buy/sell advice. Replies that are refused, cut off, too long or formatted as markdown are rejected rather than shown.
- **Caching.** Summaries are generated only when a token page is opened, then cached per token for 20 minutes (`unstable_cache`). Simultaneous requests for the same token share one Claude call. Failures aren't cached, so the next visit tries again.
- **Timestamp.** "Updated just now" under a minute, else "Updated 5m ago" (`updatedLabel`). A summary generated during the request is newer than the request's clock, which used to print "Updated — ago"; the Pulse brief uses the same label.
- **Failures.** If the key is missing, Claude is rate-limited or the call fails, the card shows "Summary unavailable right now". The rest of the page is unaffected.
- **The key stays on the server.** `lib/ai` imports `server-only` and reads `ANTHROPIC_API_KEY` from the environment. The browser never talks to Anthropic.

## Landing page

`/` is the landing page for everyone (there's no sign-in yet; when there is, signed-in visitors can be redirected to `/pulse`). Pulse lives at `/pulse`.

- **Live Ask Thirdscan demo.** A fixed question with its filters written out (no AI call) runs through the query engine and shows its "Understood as" chips and top 4 results with 24h volume, liquidity and safety score (volume rather than price change, so the hero never leads with red numbers). "Try Ask Thirdscan" opens `/ask`. Candidates are tried in order and the first with at least 3 results is shown, so the question always matches its results, e.g. "AI tokens up today with over $1M liquidity and a safety score of 70+", then a looser AI question, then memecoins. Cached 30 minutes; if a better question failed with an error, the fallback is shown but not cached.
- **Stats strip.** Real counts only: tokens across the sector lists, tokenized stocks on the radar, sectors, and the market data refresh interval. A count that doesn't load within 4 s is left out, never guessed.
- **Feature cards, How it works, call to action, footer** with "Market data by CoinGecko API".

## Pulse

The home page (`/`) is a summary of what's happening on Solana now. Everything on it comes from the latest signal runs, so opening it costs no CoinGecko calls.

- **Ask Thirdscan.** The same box as the top-bar search, in hero size: a question opens `/ask`, a token name or address still finds the token. The example chips are real questions that open `/ask`.
- **KPI tiles.** Tracked DEX volume (sector overview), signals in the last 24 h (how many are high priority), real new pools in the last hour (the new-pool filter above), and the average safety score of the top 15 trending tokens.
- **Market brief.** Claude Haiku 5.5 (the same server-only client and rules as the token page's AI summary) reads the latest run stats and the newest notable signals and writes a one- or two-sentence lead. It also picks the three stats that back it up and adds a short note to each. The model only picks stats by id from a list built in `lib/ai/brief-input.ts`, so the values on screen always come from the data. A lead with a number that isn't in the input is rejected. Output uses a JSON schema (`output_config.format`) at low effort. One brief is shared by everyone and cached for 30 minutes (`unstable_cache`). Its data reads get 12 s and one retry. There is one brief per 30-minute slot: the slot is part of the cache key, so the first read in a new slot generates the brief in the foreground (the card streams in its own Suspense boundary). Entries live 90 minutes, so they are never served stale. If a slot's generation fails, the previous slot's brief is shown.
  - **Why it was "Updated 15h ago" in production.** It had one key with a 30-minute `revalidate`. Past that, Next serves the old value and regenerates in the background, but only keeps the function alive for background work queued before a page starts streaming. The brief is read later, in a streamed Suspense boundary, so the regeneration was dropped and the old brief stayed until a deploy changed the key. The earlier fix (the cron reading the cache) couldn't help: `unstable_cache` keys include the compiled callback, which differs between the page bundle and route bundles. Checked on production at 11:44 UTC on 7 Dec, the cron route's entry was from 11:23 while Pulse showed its own from 11:10.
  - **Monitoring.** Every 10 minutes the signals cron loads `/pulse` like a visitor. That warms each new slot, so visitors don't wait for generation, and it checks the brief time on the page. A brief over an hour old logs `[market-brief] STALE: N min old` as an error, at most every 10 minutes per instance, from both Pulse and the cron; set a Vercel log alert on that text. `GET /api/cron/brief` (with `CRON_SECRET`) reports the brief Pulse shows and its age, and `?generate=1` times an uncached generation. If a call fails, the last good brief is shown and Claude isn't called again from that instance for 2 minutes; with no brief to fall back on, the card says it's unavailable and the rest of the page is unaffected. Cost: at most ~1.5K Haiku calls a month.
- **Live signals.** At most 8 rows, with All / Tokens / Stocks / Risk filters (kept in the URL as `?feed=risk`) plus Watchlist for signed-in users (see [Sign-in](#sign-in-optional)) and a link to all signals. The feed reads the newest 60 and compacts them (`lib/signals/feed.ts`): new pools under $250K liquidity fold into one row per hour (the count and the biggest by liquidity, linking to new-pool signals), pools at $250K or more stay individual, and only the newest off-hours stock digest is shown. `/signals` still lists every signal. Polls `/api/signals` every 30 s while the tab is visible; new rows fade in.
- **Right column.** Sector heatmap (tiles sized by share of volume, tinted by change vs the day-old snapshot), the biggest off-hours stock moves, and the three trending tokens with the lowest safety score.
- **States.** Each section has its own loading skeleton. Page and feed reads give up after 4 s; the server then serves the last good copy it read (in memory, per server instance) and the feed header says "Delayed" with its age. Only with nothing cached, or if Supabase isn't set up, do the sections show an error, and the page keeps retrying (it refreshes every 60 s).

## Query engine

`lib/query/` answers structured questions about Solana tokens. Ask Thirdscan and the Screener both use it.

- **Schema** (`schema.ts`, client-safe). Universe (all, crypto, tokenized stocks), sectors, price change over 5m/1h/6h/24h/7d, 24h volume, liquidity, FDV, market cap, pool age, buy/sell pressure (ranked by one side's share of unique wallets; 70% or more, the pressure signal's bar, is badged "strong"), holder count, top-10 holder share, minimum safety score, stocks' move vs last close, sort and limit (1–25). `validateFilters` takes untrusted input (Claude's JSON, a URL, a chip edit), keeps what's valid and returns a plain sentence for everything it drops or can't run, e.g. "7-day change only works with a sector".
- **Three routes** (`execute.ts`):
  - **Pools:** CoinGecko's pool megafilter (`/onchain/pools/megafilter`, 20 pools a page), 1–3 calls. Pressure questions scan the busiest 120 pools (6 calls) and rank them by buy or sell share, so there's always an answer. Most filters run inside CoinGecko; market cap and crypto-only are applied after.
  - **Sector:** sector membership (the lists behind `/sectors`, cached 6 h), then `/tokens/multi` for the top 150 members by market cap (5 calls, 30 per call). The only route with 7-day change.
  - **Stocks:** a snapshot of the whole stocks radar, one cache entry (`loadStockRadarSnapshot`). After 2 minutes it's still served while a fresh one is built in the background, so a question never waits for a radar build. The signals job reads it after every slow run (every 30 min), so it exists and its inputs are warm even when nobody has asked about stocks.
- **Noise guards.** Pools need $10K liquidity (unless the question sets liquidity), at least 10 sells in 24 h, 24 h volume of at least 1% of liquidity, and liquidity under 90% of FDV (pools holding nearly the whole FDV are lookalikes with made-up reserves). When price change matters, pools younger than the window are left out because their change is since launch. Copycats (several tokens with one symbol) collapse to the first. Stablecoins, liquid staking tokens and majors aren't results.
- **Safety** is computed only for the top 10 results (3 calls per token, each score cached 1 h). With a safety minimum or sort, the first 15 matches are scored. If the month's CoinGecko pace is above 80% of the budget, that drops to 5 (+5).
- **Caching.** Identical filter sets are cached for 10 minutes (`runQuery`).
- **Top-up.** The busiest pools are mostly SOL, stablecoin and LST pairs, which aren't results, so one page of 20 can leave 3 tokens. While a pool query has fewer rows than its limit and the last page was full, it fetches two more pages, up to 6 (`needsMorePages`).
- **Highest liquidity or FDV** is ranked from the busiest pools rather than the megafilter's own order: its deepest pools by raw numbers are lookalike tokens with fake liquidity (none of the top 200 passed the noise guards when checked in Dec 2026). Lowest first still uses the API's order.
- **Cost.** 1–6 CoinGecko calls per query with safety cached (6 for pressure), up to ~36 with nothing cached.

## Ask Thirdscan

Plain-English questions about Solana tokens, turned into query engine filters.

- **Parsing** (`lib/ai/ask-parse.ts`). Claude Haiku 5.5 reads the question and fills a JSON schema (`output_config.format`, low effort): universe, sectors, a list of conditions (field, min or max, value), change window, pressure side, sort, limit, the parts it can't answer, and whether the question is about tokens at all. The schema is flat, with no unions (structured outputs allow at most 16). Its answer is mapped to filters and checked by `validateFilters`, so nothing outside the schema gets through and every dropped part gets a plain sentence.
- **Untrusted input.** The question is cleaned (control characters and angle brackets removed, 280 characters max), wrapped in `<question>` tags, and the system prompt says to treat it as data only. Off-topic questions and injection attempts come back marked not relevant.
- **What it can't answer** is said plainly, by reason: no data ("I can't filter by doxxed teams yet."), time ranges past 7 days, predictions, buy/sell advice, other chains, wallets, and questions that aren't about tokens. Ranking words like "best" or "hottest" set the sort instead.
- **Caching.** Parses are cached for 10 minutes per normalized question (case, spacing and trailing punctuation ignored).
- **Rate limit** (`lib/rate-limit.ts`, `lib/ai/ask.ts`). Calls to Claude are limited per IP to 10 a minute and 100 a day. A question this server answered in the last 10 minutes isn't counted. Query runs (CoinGecko, no AI) have their own limit of 30 a minute and 300 a day, so chip edits and hand-made `f=` links can't drain the data budget. Limits are in memory, per server instance.
- **Where questions come from.** The top-bar search (⌘K or /), the Pulse Ask bar and the sidebar's Ask Thirdscan link. In the search box, an address goes to its token page; a question (`lib/query/intent.ts`: ends in "?", four or more words, or two or three with a number, `$`, `%` or a word like "top", "new", "AI", "volume" or "with") goes straight to `/ask` without a token search call; anything else (a name or symbol) shows token suggestions with "Ask Thirdscan: …" as the last option, and Enter with no suggestion asks.
- **The page** (`/ask?q=…`, `components/ask/`). The question box at the top is a plain GET form. Under it:
  - **Understood as** chips. Click one to edit its value (min/max with `250K` or `1.5M`, windows, sectors, sort), or × to remove it. Edits are validated in the browser first, so a bad value is explained in place, then the page reloads with the filters in `f=` and runs them with no parse call. Removing a filter also drops the sort it implied. "Reset to the question" goes back to the parsed filters.
  - **Notes** for the parts it couldn't answer and anything the validator dropped.
  - **AI summary** (`lib/ai/ask-summary.ts`): one or two sentences from Claude Haiku about the top 10 results, sent as the formatted strings the table shows. Every number in the answer must appear in that data (the market brief's check), and markdown or overlong answers are rejected. One summary per filter set, cached 10 minutes, so an edited chip set gets its own; it counts toward the AI limit. It streams in after the table.
  - **Results**: rank, token, sector, price, change over the query's window, liquidity, 24h volume and safety score, plus one column for what the question was about when the standard ones don't show it (buyer or seller share, move vs the stock, pool age, FDV or market cap). A list on phones. Each row opens the token page. Below the table, how the query ran (liquidity floors, what was scanned, safety coverage).
  - **States**: example questions before asking, a skeleton while it loads, an empty state with suggestions, and plain messages when the AI or CoinGecko is unavailable or a limit is hit, with a Try again button where it helps.

## Screener

The query engine driven by a filter form instead of a question (`/screener`, `components/screener/`, `lib/query/screener.ts`). No AI calls.

- **Filters.** Universe (all, crypto, stocks), sectors, price change with its window, 24h volume, liquidity, FDV, market cap, pool age (`6h`, `2d`), buy or sell pressure, holders, top-10 share, safety score, vs stock price (stocks only), sort, order and 10 or 25 results. Amounts take `250K`, `1.5M` or `-10`.
- **Per route.** Fields the current data route can't answer are disabled with the reason (e.g. pool age with a sector filter, FDV for stocks), and the change windows and sorts offered follow the route, so the form only builds filters the engine can run.
- **Validation.** `filtersFromForm` reads the typed values; unreadable or inverted ranges are marked at the field and nothing runs. The rest goes through `validateFilters`, like every Ask query.
- **URL state.** Run screen puts the filters in `f=`, the same encoding as Ask, so each screen is a link to share or bookmark; opening one fills the form back (`formFromFilters`). Reset clears it.
- **Presets.** Fresh pools with buy pressure, AI tokens up today, Liquid large caps, Stocks below their close and Memes with safety 70+. Each is an `f=` link, and the active one is marked.
- **Results.** The query engine on the URL's filters (`runQuery`, cached 10 minutes per filter set; counted against the per-visitor query limit of 30 a minute and 300 a day). With no filters it shows the busiest tokens. The table, match count and "How this ran" are the ones Ask uses (`ResultsCard`).
- **Sortable columns.** Change, liquidity, volume, safety and the context column (pressure, pool age, FDV, market cap, vs stock) are links when the route can sort by them: a new column sorts highest first, the active one flips (`resortFilters`).
- **Phones.** The form becomes a bottom sheet behind a "Filters" bar that shows how many filters are on and what they are; the sheet scrolls with Reset and Run screen pinned to its foot, and closes on Escape, the backdrop or a run. Without column headers, the sorts are a row of chips above the list (the active one flips direction), and each row's second figure is what the screen is sorted by (liquidity, FDV or market cap) instead of volume. Ask's phone list shows the same.
- **Links with Ask.** Ask's results have "Open in Screener" (the same filters in the form), and the Screener has "Open in Ask" (`/ask?f=…`, chips with no AI parse) and a link to ask in plain English.

## Sign-in (optional)

Browsing is fully public; signing in only unlocks saved items. Sign-in is [Privy](https://privy.io): email or an external Solana wallet (Phantom, Solflare, Backpack…). No embedded wallets are created.

- **Never in the way.** No page checks sign-in on the server. `AuthProvider` (`components/auth/`) renders the page straight away and loads the Privy SDK afterwards in the browser, beside the page rather than around it (`PrivyBridge`, `next/dynamic` with `ssr: false`), then reports the session through `useAuth()`. A "Sign in" tapped before the SDK has loaded opens as soon as it has.
- **Where.** Sign in / the account menu (email or short wallet address, Sign out) sits at the right of the desktop top bar, and at the foot of the phone menu.
- **Tokens.** The browser asks Privy for a short-lived access token and sends it as `Authorization: Bearer …` to `/api/me/*`. `requireUser` (`lib/auth/server.ts`) verifies it locally with `jose` and `PRIVY_VERIFICATION_KEY`: ES256 signature, issuer `privy.io`, audience = our app ID, expiry, and a `did:privy:` subject. That ID is the key for all user data. Failures are 401 (`missing`, `malformed`, `expired`, `invalid`), or 503 when the server has no key. `GET /api/me` returns the signed-in user's ID.
- **Privy dashboard.** Allowed domains must include every origin the app runs on (`https://thirdscan.vercel.app`, `http://localhost:3002`); otherwise Privy refuses to load its login frame (`frame-ancestors`). Login methods: email and wallet, Solana only.
- **Storage** (`supabase/migrations/20261209000000_user_data.sql`, applied by hand in the Supabase SQL editor like the others): `watchlist` (user ID, token address, symbol, name, image, when added; one row per token per user, at most 100) and `saved_screens` (ID, user ID, name, `ask` or `screener`, the question and/or the validated filters, timestamps; at most 50). Row level security is on with no policies and no grants for `anon`/`authenticated`; only the server's service role key reaches them, and the browser never talks to Supabase.
- **Routes** (`lib/user-data/`, all need the bearer token, never cached): `GET/POST/DELETE /api/me/watchlist`, `GET/POST /api/me/screens`, `PATCH/DELETE /api/me/screens/:id`. The user always comes from the verified token, never the request, and every query is filtered by it (`createUserStore`), so another user's row reads as not found. Input is checked first (`validate.ts`): base58 addresses, names up to 60 characters with control characters and `<>` removed, https images only, filters through `validateFilters` and stored as it returns them, bodies up to 8 KB. Errors: 400 bad input, 401 not signed in, 404 not yours, 409 at a cap, 429 past 60 requests a minute or 2,000 a day per user, 503 before the migration is applied.
- **Watchlist.** A star sits on the token page, in the Tokens table and in Ask and Screener results (on phones, beside the row rather than inside its link). Signed in, it saves or removes the token at once and undoes itself if the server refuses (for example at 100 tokens). Signed out, it opens a small prompt next to it with a Sign in button; it never redirects. `WatchlistProvider` (`components/watchlist/`) loads the user's addresses once per session so every star knows its state. `/watchlist` (Overview in the sidebar) lists the starred tokens with price, 24h change (the main pool's), liquidity, 24h volume and safety from `GET /api/me/watchlist?with=market`: one cached `/tokens/multi?include=top_pools` call per 30 tokens (a minute, shared by everyone watching the same tokens) plus the query engine's 1-hour safety scores for the first 25, waited on for at most 6 seconds. Missing data shows as "—" and never fails the list. Signed out, the page explains what signing in adds.
- **Watchlist signals.** Pulse's live feed has a Watchlist tab and /signals a "My watchlist" toggle (`?mine=1`, combinable with the other filters). Both read `GET /api/me/signals`, which takes the same query as `/api/signals` (`lib/signals/query.ts`) and filters on the user's watchlist addresses on the server (`token_address=in.(…)`), so the list of tokens never leaves it. The Pulse tab polls every 60 seconds rather than 30, to stay inside the per-user limit. Signed out, both show a Sign in button in place of the list.
- **Saved screens.** "Save" in the Ask and Screener results header opens a small box with a name already filled in: the question for Ask, the filters as their chips read for the Screener (`lib/user-data/screen-name.ts`, cut to 60 characters). Ask saves the question and the filters it was understood as; the Screener saves the filters. The Watchlist page lists them newest first (at most 50), each with Open (reruns on live data through the usual `/ask?q=&f=` or `/screener?f=` link), Rename (inline) and Delete. Signed out, Save opens the same sign-in prompt as the stars. Stars and Save share one popover (`components/ui/popover.tsx`). The name box stays open when the phone keyboard resizes the window.
- **Keys.** `NEXT_PUBLIC_PRIVY_APP_ID` is public. `PRIVY_APP_SECRET` and `PRIVY_VERIFICATION_KEY` are server-only and never get a `NEXT_PUBLIC_` prefix (see `.env.example`).

## Whale tracker

`/whales` ranks wallets by large-trade volume over the last 24 hours (trades, volume, buy/sell split, tokens, last trade); `/wallet/[address]` lists every large trade Thirdscan has kept for one wallet, with Solscan links.

- **Source.** The fast signal run already reads `/pools/{pool}/trades` (swaps of $25K+) for the 10 busiest trending pools every 10 minutes. Every such trade, not only the ones that become whale signals, is saved with its full wallet address (`tx_from_address`) to `large_trades` (`lib/whales/store.ts`); anomalous trades are skipped. The endpoint returns the last 24 hours, so the first run fills a full day.
- **Scope.** Labelled "Large trades seen by Thirdscan": it is not a wallet's full history, only large swaps in the pools Thirdscan scans. Kept 7 days (pruned by the slow run).
- **Storage.** Apply `supabase/migrations/20261214000000_large_trades.sql` in the SQL editor (RLS on, no policies, service role only). Until then both pages say tracking isn't set up, and the runner skips saving quietly.
- **Reads.** Supabase only; no CoinGecko calls per view. Ranking is pure (`lib/whales/rank.ts`, tested).

## Tokenized Stocks Radar

`/stocks` compares tokenized stocks and ETFs on Solana with the real stock price.

- **Which tokens.** CoinGecko's RWA endpoints list each issuer's tokens with their contract per chain (`/rwas/issuers/{id}`) and every underlying asset with its ticker (`/rwas/list`). We use the xStocks, Ondo, Backpack Securities and Securitize issuers. A token's ticker comes from its symbol minus the issuer's suffix (`NVDAx` → NVDA, `aaplon` → AAPL). Pre-IPO tokens and commodities are excluded, as they have no listed stock price. Only tokens with at least $10K of liquidity on Solana are shown (about 100 of ~1,300).
- **Token price, volume and liquidity** come from Solana DEXs (`/onchain/networks/solana/tokens/multi`), not CoinGecko's cross-chain average.
- **Stock price** comes from [Finnhub](https://finnhub.io) (`/quote`), because CoinGecko's RWA data covers the tokens' own market, not the underlying stock. The key is server-only and sent as a header. Symbols Finnhub doesn't cover (it answers `403`) are cached as "no quote" rather than retried.
- **Premium/discount** = (token price − stock price) ÷ stock price. Gaps of 1% or more are in bold. Gaps over 20% are marked "check ratio" and sorted last: the token may not equal exactly one share (for example after dividends or splits), or the pairing may be off.
- **The read.** A rule-based headline (`lib/stocks/summary.ts`, no AI) says how Solana is pricing stocks: the median gap ("The typical token is 1.6% below its stock's last close") and how many tokens are 1% or more away, below and above. Four tiles back it up: tokens 1%+ off the close or live price, the median move, the biggest move, and 24h volume with the busiest token. Only rows with a believable gap count; "check ratio" and quote-less rows are left out. The market pill says open or closed, what the gaps are measured from and when the market next opens.
- **Table.** The move sits next to the ticker, followed by token and stock price, the token's 24h sparkline, volume, liquidity and issuer; every column sorts. On phones it's a list with the move beside each ticker and Biggest move / Volume / A–Z sort chips.
- **Market hours.** `lib/market-hours.ts` holds the NYSE calendar for 2026-27: 9:30-16:00 ET on weekdays, holidays and 13:00 early closes, with daylight saving handled. Tokens trade around the clock, so rows are never labelled closed: while the US market is shut, the gap column becomes **Off-hours move** (token price vs the stock's last close) and the banner says what it's measured from. Finnhub's quote after the close is the regular-session close. Extend the holiday list before 2028.
- **Caching and limits.**
  - The token list is cached for an hour (5 CoinGecko calls).
  - A liquidity screen over every stock token runs at most every 30 minutes (~45 calls).
  - The tokens that pass get fresh prices every 30 seconds (~4 calls).
  - Stock quotes are cached per ticker for 2 minutes while the market is open and 30 minutes while it's closed.
  - The 24h token sparklines are cached for an hour (one call per token), and the page refreshes every 3 minutes while open.
  - Finnhub's free plan allows about 60 calls a minute, one ticker per call, so calls go through a limiter at 50 a minute and back off on `429`. On a cold cache, the first load may show some rows without a stock price; they fill in on the next refresh.
  - Nothing is fetched unless someone opens the page.
- **Failures.** If Finnhub is down, rate-limited or not configured, the radar still lists the tokens with a notice, and the gap columns stay empty.

## Sector Rotation

`/sectors` shows where trading volume is moving on Solana across six sectors: tokenized stocks, RWA, DePIN, AI, memes and DeFi.

- **The read.** A rule-based headline (`lib/sectors/summary.ts`, no AI) names the largest sector and where share moved: the biggest gainer and loser over 7 days, or since yesterday when no week-old day can be compared (an estimated day isn't compared with a live one). Moves under 0.5 pts aren't called gains or losses. Tiles back it up: tracked volume, the top sector, the biggest share gain and the biggest 24h price move.
- **Which tokens.** Members come from CoinGecko categories (`/coins/markets?category=…`), kept when the coin has a Solana contract (from `/coins/list?include_platform=true`, cached for a day). Tokenized stocks reuse the radar's token list. Memes also include the base tokens of the top pump.fun pools (`/onchain/categories/pump-fun/pools`), since most new memes aren't on CoinGecko yet. A token in several sectors counts once, in the first of: stocks, RWA, DePIN, AI, memes, DeFi. That keeps volumes from being double counted. For example, mSOL is in DeFi and an AI meme coin is in AI.
- **Volume and share.** 24h volume is Solana DEX volume per token (`/onchain/networks/solana/tokens/multi`), summed per sector. A sector's share is its share of the volume across all six sectors. It is not a share of all Solana volume, which no endpoint provides.
- **24h / 7d change** is the market-cap-weighted price change of a sector's members that CoinGecko lists with a market cap.
- **Top 5 tokens** per sector by 24h volume, each linking to its token page.
- **Rotation history.** CoinGecko has no sector volume history, so we save our own daily snapshot of each sector's volume and share:
  - A Vercel Cron (`vercel.json`, 00:05 UTC daily) calls `/api/cron/sector-snapshot`, which saves today's snapshot and replaces any earlier row for the day. Vercel sends `Authorization: Bearer $CRON_SECRET`; other callers get `401`.
  - Write-on-first-view: if no snapshot exists for today when someone opens `/sectors`, the page saves one after responding (`after()`). It never overwrites, so the cron's capture wins.
  - On the chart, today is always the live overview.
- **Estimated backfill.** `/api/cron/sector-backfill` rebuilds the previous 30 days from daily candles (`/onchain/networks/solana/tokens/{address}/ohlcv/day`) of each sector's top 30 tokens by today's volume. That is 180 calls, about 20 seconds. Raw candle sums understate sectors whose volume is spread over many small or short-lived tokens. So each sector is **calibrated**: it is scaled so that its average over the 7 days before the first live snapshot matches that live day, and the factor is stored with each estimated day. A same-day comparison doesn't work, because today's top tokens (fresh memes, new stock listings) carry most of the volume on the live day but often barely traded a few days earlier. Estimated days are hatched and labelled **Estimated** on the chart. Re-running the backfill recalibrates them, but never replaces a day that has a live snapshot. The 7-day share change is only shown when both days were measured the same way. Run it once after setting up the table (add `?dry=1` to preview without saving):

  ```bash
  curl -H "Authorization: Bearer $CRON_SECRET" https://<your-app>/api/cron/sector-backfill
  ```
- **Storage: Supabase (Postgres).** Snapshots live in the `sector_snapshots` table, one row per UTC day. Create it by running [`supabase/migrations/20261204000000_sector_snapshots.sql`](supabase/migrations/20261204000000_sector_snapshots.sql) in the Supabase SQL editor (or `supabase db push` with the CLI linked to the project). Row level security is on with no policies, and `anon`/`authenticated` have no grants, so the table is only reachable with the service role key. The app talks to Supabase's REST API from the server only (`lib/supabase/server.ts` imports `server-only`). `SUPABASE_SERVICE_ROLE_KEY` must never be given a `NEXT_PUBLIC_` prefix. Reads are cached for 5 minutes and refreshed when the cron writes. If Supabase isn't configured or the table is missing, the page still works and shows only today, with a notice.
- **Caching and limits.**
  - Membership is cached for 15 minutes to a day (about 40 CoinGecko calls when cold).
  - Volumes are cached for 30 minutes (about 110 calls); stock tokens reuse the radar's cached screen.
  - The page refreshes every 5 minutes while open.

## Signals

Thirdscan watches Solana for events and explains each one in a sentence, e.g. "FIONA 1h volume 3.5× its hourly average". The engine lives in `lib/signals/`. Detectors are pure functions with unit tests, and every threshold is in `lib/signals/config.ts`.

| Signal | Source | Fires when (defaults) |
| --- | --- | --- |
| Volume spike | Trending pools (2 pages) | 1h volume ≥ 3× the pool's average hour before it (only hours the pool existed, up to 23) and ≥ $25K |
| Buy/sell pressure | Trending pools | ≥ 70% of the hour's unique wallets on one side, with ≥ 100 trades and ≥ $20K volume. Unique wallets, not trade counts, so bots can't fake it as cheaply |
| New pool | Pool megafilter (`/onchain/pools/megafilter`) | Created in the last hour with ≥ $50K liquidity and real two-way trading: ≥ 3 unique sellers and 1h volume ≥ 10% of liquidity. That drops fake-liquidity pools (a whole supply parked at a made-up price, untraded CLMM positions), which on the first live run were 15 of 20 fresh pools. Liquidity above 2× FDV, major-coin symbols (BTC, SOL, USDC…) and symbols with invisible characters are dropped too. Copycats (several new pools with one symbol) become one signal |
| Whale trade | Trades of the 10 busiest trending pools (`/pools/{pool}/trades`, min USD filter) | One swap ≥ $25K that is also ≥ 2% of the pool's liquidity; anomalous trades skipped |
| Liquidity pulled | Pool liquidity vs an earlier reading | ≥ 30% gone beyond what the price move explains. A constant-product pool's USD liquidity scales with √(base price × quote price), so a 50% dump alone cuts it ~29%; the earlier reading is scaled by that before comparing |
| Holder surge | Holder count from token info vs an earlier reading | +10% and +500 holders within 30 min to 6 h |
| Off-hours move | Stocks radar | US market shut and the token is ≥ 5% from the stock's last close ("check ratio" rows skipped). Moves of 3–5% are folded into one digest per run (how many, and the biggest), which is only added again when the set of tokens in it changes |
| Sector shift | Sector overview vs the previous live daily snapshot | A sector's share of tracked volume moves ≥ 3 pts, or one sector overtakes another (both ≥ 5%) |
| Risk | Safety score of the top 15 trending tokens | Score below 40 (same score as the token page), or flagged as a honeypot |

- **Severity.** Each signal is low, medium or high from a three-step ladder in the config (e.g. volume spike 3× / 5× / 10×).
- **De-duplication.** After a signal, the same type on the same subject stays quiet for a cooldown (2 h for spikes and pressure, 6 h for liquidity and holders, a day for sectors and risk) unless it gets more severe. Trades and pool launches are reported once. Each signal's storage key includes its cooldown window and severity, so two overlapping runs can't insert it twice.
- **Storage: Supabase.** Apply [`supabase/migrations/20261204120000_signals.sql`](supabase/migrations/20261204120000_signals.sql) the same way as the snapshot migration. It creates `signals` (kept 14 days), `signal_readings` (earlier pool liquidity and holder counts, kept 24 h) and `signal_runs` (a lock, the last run and its stats per detector group). Row level security is on with no policies and no grants for `anon`/`authenticated`.

### Signal history

`/signals` lists every signal still stored (14 days), newest first.

- **Last 24 hours.** A rule-based headline (`lib/signals/headline.ts`, no AI) from the 24 h counts: the total and how many are high priority, the two biggest types, and any risk signals (liquidity pulls, failed safety checks). Below it, the severity split and a tile per type with its 24 h count; the tiles are also the type filter.
- **High priority.** With no filters set, the newest three high-priority signals from the last 24 hours sit above the history, with a link to all of them.
- **Filters.** Category (All, Tokens, Stocks, Risk, Market), priority (any, medium and up, high) and type (one row that scrolls sideways on phones), kept in the URL (`/signals?type=whale_trade&priority=high`) so a view can be linked. A type implies its category.
- **List.** Grouped by day (Today, Yesterday, then dates) with clock times in the viewer's time zone. The server renders in UTC and the browser switches to local time after loading. Day headers stick under the top bar. "Show older signals" loads 50 more with the API cursor.
- **New signals.** Every minute while the tab is visible the page checks for newer signals and offers them in a bar at the top ("3 new signals · Show") instead of shifting the list while it's being read.
- **States.** Same as Pulse: reads give up after 4 s, then the last good copy is served and the header says "Delayed" with its age. Empty filters say what was looked for, e.g. "No high-priority whale trades in the last 14 days."

### How detection runs

Vercel Hobby crons run once a day, so a Supabase **pg_cron** job calls `/api/cron/signals` every 10 minutes with the `CRON_SECRET`. The route answers immediately and runs detection after responding. The SQL to set it up, with the URL and secret kept in Supabase Vault, is in [`supabase/cron/signals-schedule.sql`](supabase/cron/signals-schedule.sql).

The detectors run in three groups, each on its own schedule:

| Group | Every | Work | CoinGecko calls |
| --- | --- | --- | --- |
| fast | 10 min | Trending pools, new pools, whale trades, liquidity readings | ~13 |
| slow | 30 min | Safety + holders of 15 trending tokens, stocks radar, pruning | ~50 |
| sectors | 3 h | Sector overview and share shifts | up to ~110 (shared with `/sectors`' cache) |

That is about 7.5K calls a day, or ~45% of the Analyst plan's 500K a month, before page traffic.

- **Locking.** Each group takes a lock in `signal_runs` with one conditional update (free or expired, and due), so overlapping triggers run it once. A run that dies releases its lock after 5 minutes.
- **Fallback.** Opening the signal feed checks whether a group is overdue and, if so, runs it after the response. If the cron job stops, signals still update while people are looking. This only happens in production builds, so `npm run dev` never writes to the shared database.
- **Budget guard.** Once an hour the runner reads the month's usage from `/key` (1 call). If the pace projects above 80% of the monthly budget, the fast group slows to every 15 minutes; above 90%, to every 20.
- **Failures.** A failed group records its error in `signal_runs`, keeps its last stats and is retried on the next tick. One group failing doesn't stop the others.
- **Manual run.** `curl -H "Authorization: Bearer $CRON_SECRET" "https://<your-app>/api/cron/signals?wait=1"` runs the due groups and returns a report.

## Tweet drafts

Thirdscan writes tweet drafts from its own stored data (`src/lib/tweets`). Nothing is posted automatically: drafts wait on a private admin page, and each one is posted by hand.

- **When:** the signals cron (every 10 minutes) also runs the tweet runner. It makes a batch of up to 3 drafts every 2 hours, and one draft right away for each new high-priority volume spike, whale trade, buy/sell pressure, liquidity pull or holder surge. Intervals and limits live in `src/lib/tweets/config.ts`.
- **What:** market pulse, sector rotation, off-hours tokenized stock moves, safety flags (framed as "flagged by Thirdscan's checks") and the top recent signal. Kinds rotate, and a token, sector or stock isn't drafted again within 12 hours.
- **How:** each story carries pre-formatted facts. Claude Haiku writes the tweets in one call; every draft is checked (280 characters with the link, no number that isn't in the facts, no links, mentions, markdown or buy/sell advice) and falls back to a built-in template when it fails. The link to the matching thirdscan.com page is added by code.
- **Where:** `/admin/tweets`, only for the Privy user IDs in `TWEET_ADMIN_USER_IDS` (everyone else gets a 404). Each draft has Post on X (opens X's composer with the text filled in), Copy, Mark posted and Dismiss.

Setup: apply `supabase/migrations/20261218000000_tweet_drafts.sql`, set `TWEET_ADMIN_USER_IDS` (and optionally `TWEET_SITE_URL`). To preview drafts from live data without saving anything: `curl -H "Authorization: Bearer $CRON_SECRET" "https://<app>/api/cron/tweets?dry=1"` (add `&templates=1` to skip Claude).

---

Data provided by [CoinGecko](https://www.coingecko.com/en/api).
