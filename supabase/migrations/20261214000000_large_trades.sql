-- Thirdscan whale tracker: every large swap (USD 25K+) the signal runner sees
-- in the busiest trending Solana pools, kept 7 days. Feeds /whales and
-- /wallet/[address]. It is not a full wallet history: only trades in the
-- pools Thirdscan scans every 10 minutes.
--
-- Server-only, like the other tables: row level security on, no policies,
-- no grants for anon/authenticated. Run once in the Supabase SQL editor.

create table if not exists public.large_trades (
  tx_hash text primary key check (char_length(tx_hash) between 32 and 128),
  wallet text not null check (wallet ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  pool_address text not null check (char_length(pool_address) <= 64),
  token_address text check (token_address is null or token_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  token_symbol text check (char_length(token_symbol) <= 40),
  token_image text check (char_length(token_image) <= 500),
  dex text check (char_length(dex) <= 60),
  kind text not null check (kind in ('buy', 'sell')),
  volume_usd numeric not null check (volume_usd >= 0),
  traded_at timestamptz not null
);

create index if not exists large_trades_traded_at_idx on public.large_trades (traded_at desc);
create index if not exists large_trades_wallet_idx on public.large_trades (wallet, traded_at desc);

comment on table public.large_trades is 'Thirdscan large swaps seen in scanned trending pools (7 days). Server-only (service role).';

alter table public.large_trades enable row level security;
revoke all on table public.large_trades from anon, authenticated;
