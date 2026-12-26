create table public.push_config (
  id int primary key check (id = 1),
  vapid jsonb not null
);
create table public.push_subs (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  topics text[] not null default '{}',
  passes jsonb not null default '[]',
  sent text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.push_config enable row level security;
alter table public.push_subs enable row level security;
revoke all on public.push_config from anon, authenticated;
revoke all on public.push_subs from anon, authenticated;
create extension if not exists pg_cron;
create extension if not exists pg_net;
