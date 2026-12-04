-- Daily sector volume snapshots for the Sector Rotation page (/sectors).
--
-- One row per UTC day. `sectors` holds each sector's Solana DEX volume and
-- share, e.g. {"memes": {"volumeUsd": 105500000, "sharePct": 31.7}, ...}.
-- Rows with estimated = true were rebuilt from token OHLCV (backfill);
-- a live snapshot for the same day replaces an estimate.

create table if not exists public.sector_snapshots (
  day date primary key,
  taken_at timestamptz not null default now(),
  estimated boolean not null default false,
  total_volume_usd numeric not null check (total_volume_usd >= 0),
  sectors jsonb not null
);

comment on table public.sector_snapshots is
  'Daily Solana sector volume snapshots for Thirdscan /sectors. Server-only (service role).';

-- Row level security on, with no policies: the anon and authenticated roles
-- can neither read nor write. Only the server, using the service role key
-- (which bypasses RLS), touches this table.
alter table public.sector_snapshots enable row level security;

revoke all on table public.sector_snapshots from anon, authenticated;
