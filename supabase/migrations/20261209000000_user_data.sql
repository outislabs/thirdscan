-- Per-user data for optional sign-in (Privy): watchlists and saved screens.
--
--   watchlist      tokens a user starred, at most 100 per user (enforced by the app)
--   saved_screens  named Ask questions and Screener filter sets, at most 50 per user
--
-- Keyed by the Privy user ID ("did:privy:…"), which the server takes from a
-- verified access token; the browser never talks to Supabase. Like the other
-- tables: row level security on with no policies, and no grants for
-- anon/authenticated, so only the service role key (server) can read or write.

create table if not exists public.watchlist (
  user_id text not null check (user_id ~ '^did:privy:[A-Za-z0-9]{1,64}$'),
  token_address text not null check (token_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  -- Shown while live market data loads; refreshed from CoinGecko on display.
  symbol text check (symbol is null or char_length(symbol) <= 40),
  name text check (name is null or char_length(name) <= 100),
  image_url text check (image_url is null or (image_url ~ '^https://' and char_length(image_url) <= 500)),
  added_at timestamptz not null default now(),
  primary key (user_id, token_address)
);

-- Watchlist signals: which users follow a token.
create index if not exists watchlist_token_address_idx on public.watchlist (token_address);
create index if not exists watchlist_user_added_idx on public.watchlist (user_id, added_at desc);

create table if not exists public.saved_screens (
  id uuid primary key default gen_random_uuid(),
  user_id text not null check (user_id ~ '^did:privy:[A-Za-z0-9]{1,64}$'),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  kind text not null check (kind in ('ask', 'screener')),
  -- Ask: the question as typed (and its edited filters, if any).
  question text check (question is null or char_length(question) between 1 and 280),
  -- Validated query filters (lib/query/schema.ts), as the URL's f= parameter holds them.
  filters jsonb check (filters is null or (jsonb_typeof(filters) = 'object' and pg_column_size(filters) <= 4096)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (question is not null or filters is not null),
  check (kind = 'ask' or filters is not null)
);

create index if not exists saved_screens_user_created_idx on public.saved_screens (user_id, created_at desc);

comment on table public.watchlist is 'Thirdscan user watchlists (Privy user ID). Server-only (service role).';
comment on table public.saved_screens is 'Thirdscan saved Ask questions and Screener filter sets (Privy user ID). Server-only (service role).';

alter table public.watchlist enable row level security;
alter table public.saved_screens enable row level security;

revoke all on table public.watchlist from anon, authenticated;
revoke all on table public.saved_screens from anon, authenticated;
