-- Favoritos do associado e métricas de uso.
-- Cada pessoa só lê e grava as próprias linhas.

create table if not exists public.member_favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  offer_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, offer_id)
);

create index if not exists member_favorites_user_idx on public.member_favorites (user_id);

create table if not exists public.member_usage_stats (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  searches integer not null default 0 check (searches >= 0),
  store_views integer not null default 0 check (store_views >= 0),
  favorites integer not null default 0 check (favorites >= 0),
  qr_opens integer not null default 0 check (qr_opens >= 0),
  updated_at timestamptz not null default now()
);

alter table public.member_favorites enable row level security;
alter table public.member_usage_stats enable row level security;

drop policy if exists member_favorites_own on public.member_favorites;
create policy member_favorites_own on public.member_favorites
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists member_usage_own on public.member_usage_stats;
create policy member_usage_own on public.member_usage_stats
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.member_favorites from anon, authenticated;
revoke all on table public.member_usage_stats from anon, authenticated;
grant select, insert, update, delete on table public.member_favorites to authenticated;
grant select, insert, update, delete on table public.member_usage_stats to authenticated;
