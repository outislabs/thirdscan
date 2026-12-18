-- Tweet drafts written from Thirdscan's own data (src/lib/tweets). Drafts
-- only: nothing posts to X. The admin page (/admin/tweets) opens X's composer
-- with a draft filled in, and the post is sent by hand.
--
--   dedupe_key  one draft per scheduled slot and kind ("scheduled:<slot>:<kind>"),
--               per high-priority signal ("signal:<signal key>") or per manual run
--   status      new -> posted or dismissed, set from the admin page
--
-- Like the other tables: row level security on with no policies, and no
-- grants for anon/authenticated, so only the service role key (server) can
-- read or write.

create table if not exists public.tweet_drafts (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique check (char_length(dedupe_key) <= 300),
  kind text not null check (kind in ('market_pulse', 'sector_rotation', 'stock_move', 'safety_flag', 'signal')),
  source text not null check (source in ('scheduled', 'instant', 'manual')),
  text text not null check (char_length(text) between 1 and 1000),
  link text not null check (link ~ '^https://' and char_length(link) <= 500),
  subject_key text not null check (char_length(subject_key) <= 200),
  -- The model that wrote the text, or null for the built-in template.
  model text check (model is null or char_length(model) <= 100),
  -- The facts the text was written from, for checking a draft before posting it.
  facts jsonb check (facts is null or (jsonb_typeof(facts) = 'array' and pg_column_size(facts) <= 8192)),
  status text not null default 'new' check (status in ('new', 'posted', 'dismissed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tweet_drafts_created_idx on public.tweet_drafts (created_at desc);
create index if not exists tweet_drafts_status_created_idx on public.tweet_drafts (status, created_at desc);

comment on table public.tweet_drafts is 'Thirdscan tweet drafts from its own data. Server-only (service role).';

alter table public.tweet_drafts enable row level security;

revoke all on table public.tweet_drafts from anon, authenticated;
