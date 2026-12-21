-- ============================================================
-- NOVAES CONNECT — Vínculo de Contas Business (Admin)
-- Rode no SQL Editor do projeto dlwmieuyezqnwdqvajrb
-- ============================================================

create table if not exists public.business_account_links (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  store_name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.business_account_links enable row level security;

create policy "biz_links_own_or_admin_select"
  on public.business_account_links for select
  using (user_id = auth.uid() or public.has_role('admin'));

create policy "biz_links_admin_manage"
  on public.business_account_links for all
  using (public.has_role('admin'));
