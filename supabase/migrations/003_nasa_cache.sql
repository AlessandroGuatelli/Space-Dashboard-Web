create table public.nasa_cache (
  feed text primary key,
  payload jsonb not null,
  fetched_at timestamptz not null default now()
);
alter table public.nasa_cache enable row level security;
revoke all on public.nasa_cache from anon, authenticated;
