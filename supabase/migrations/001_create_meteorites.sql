create table public.meteorites (
  id bigint primary key,
  name text not null,
  recclass text,
  mass double precision,
  year integer,
  reclat double precision,
  reclong double precision
);
alter table public.meteorites enable row level security;
create policy "Lettura pubblica" on public.meteorites for select to anon, authenticated using (true);
revoke all on public.meteorites from anon, authenticated;
grant select on public.meteorites to anon, authenticated;
create index meteorites_mass_idx on public.meteorites (mass desc nulls last);
