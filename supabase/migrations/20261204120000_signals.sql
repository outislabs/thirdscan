-- Signals engine storage for Thirdscan (Pulse feed, /signals).
--
--   signals          detected events, kept 14 days (pruned by the app)
--   signal_readings  earlier pool liquidity / holder counts to compare against, kept 24h
--   signal_runs      one row per detector group: run lock, last run and its stats
--
-- Like sector_snapshots: row level security on with no policies, and no
-- grants for anon/authenticated. Only the server (service role key, which
-- bypasses RLS) can read or write.

create table if not exists public.signals (
  -- type:subject:cooldown-window:severity. Two runs in one window produce the
  -- same key, so a duplicate insert is ignored.
  key text primary key,
  type text not null check (type in (
    'volume_spike', 'pressure', 'new_pool', 'whale_trade', 'liquidity_pulled',
    'holder_surge', 'off_hours_move', 'sector_shift', 'risk'
  )),
  category text not null check (category in ('tokens', 'stocks', 'risk', 'market')),
  severity text not null check (severity in ('low', 'medium', 'high')),
  direction text check (direction in ('up', 'down')),
  subject_kind text not null check (subject_kind in ('token', 'pool', 'stock', 'sector')),
  subject_id text not null,
  subject_label text not null,
  token_address text,
  image_url text,
  text text not null,
  detail text not null,
  -- {"label": "vs average hour", "value": 6.2, "display": "6.2×", "tone": "accent"}
  metric jsonb not null,
  link text not null,
  detected_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists signals_detected_at_idx on public.signals (detected_at desc);
create index if not exists signals_category_detected_at_idx on public.signals (category, detected_at desc);
create index if not exists signals_type_subject_idx on public.signals (type, subject_id, detected_at desc);

create table if not exists public.signal_readings (
  kind text not null check (kind in ('pool', 'holders')),
  -- Pool address or token address.
  subject text not null,
  read_at timestamptz not null,
  -- Liquidity in USD (pool) or holder count (holders).
  value numeric not null,
  -- pool: {"basePriceUsd": …, "quotePriceUsd": …}; holders: {"top10Pct": …}
  data jsonb not null default '{}'::jsonb,
  primary key (kind, subject, read_at)
);

create index if not exists signal_readings_read_at_idx on public.signal_readings (read_at);

create table if not exists public.signal_runs (
  group_name text primary key check (group_name in ('fast', 'slow', 'sectors', 'budget')),
  -- Set while a run holds the lock; cleared when it ends. A stale value
  -- (crashed run) expires after the app's lease.
  started_at timestamptz,
  -- Last completed run.
  finished_at timestamptz,
  status text check (status in ('ok', 'error')),
  error text,
  -- Group output for the Pulse page (KPIs, safety watch, off-hours movers,
  -- sector shares) or, for 'budget', the CoinGecko usage reading.
  stats jsonb not null default '{}'::jsonb
);

insert into public.signal_runs (group_name)
values ('fast'), ('slow'), ('sectors'), ('budget')
on conflict (group_name) do nothing;

comment on table public.signals is 'Thirdscan detected market signals. Server-only (service role).';
comment on table public.signal_readings is 'Thirdscan signal baselines (pool liquidity, holder counts). Server-only (service role).';
comment on table public.signal_runs is 'Thirdscan signal detector runs: lock, schedule and stats. Server-only (service role).';

alter table public.signals enable row level security;
alter table public.signal_readings enable row level security;
alter table public.signal_runs enable row level security;

revoke all on table public.signals from anon, authenticated;
revoke all on table public.signal_readings from anon, authenticated;
revoke all on table public.signal_runs from anon, authenticated;
