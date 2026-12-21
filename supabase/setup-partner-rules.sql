-- ============================================================
-- NOVAES CONNECT — Registro de Aceite das Regras de Parceria
-- Rode no SQL Editor do projeto dlwmieuyezqnwdqvajrb
-- ============================================================

create table if not exists public.partner_rule_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  store_name text not null,
  version text not null default '1.0',
  accepted_at timestamptz not null default now(),
  unique (user_id, version)
);

alter table public.partner_rule_acceptances enable row level security;

create policy "rules_own_insert"
  on public.partner_rule_acceptances for insert
  with check (user_id = auth.uid());

create policy "rules_own_or_admin_select"
  on public.partner_rule_acceptances for select
  using (user_id = auth.uid() or public.has_role('admin'));
