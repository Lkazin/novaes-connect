-- =========================================================================
-- Novaes Connect — Adequação LGPD (Lei 13.709/2018) e Marco Civil (Art. 15)
-- Execute no SQL Editor do Supabase (projeto dlwmieuyezqnwdqvajrb).
-- Script idempotente: pode ser rodado mais de uma vez com segurança.
-- =========================================================================

-- 1. PROVA DE ACEITE DO CONSUMIDOR (Termos, Privacidade e Declaração 18+)
create table if not exists public.terms_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  doc_type text not null check (doc_type in ('terms', 'privacy', 'age_18_plus')),
  doc_version text not null default '1.1',
  user_agent text default '',
  accepted_at timestamptz not null default now(),
  unique (user_id, doc_type, doc_version)
);

create index if not exists idx_terms_acceptances_user on public.terms_acceptances(user_id);

alter table public.terms_acceptances enable row level security;

drop policy if exists "terms_accept_own_insert" on public.terms_acceptances;
create policy "terms_accept_own_insert" on public.terms_acceptances
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "terms_accept_own_or_admin_select" on public.terms_acceptances;
create policy "terms_accept_own_or_admin_select" on public.terms_acceptances
  for select to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid() and ur.role = 'admin'
    )
  );

-- Registro de aceite é imutável (não permite alterar nem apagar pelo cliente)
-- (Sem políticas de UPDATE/DELETE para authenticated/anon)

-- 2. AUDITORIA E REGISTRO DE ACESSO (Marco Civil, Art. 15 — mínimo 6 meses)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text default '',
  actor_role text not null default 'user',
  event text not null,
  target_type text default '',
  target_id text default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created on public.audit_logs(created_at desc);
create index if not exists idx_audit_logs_actor on public.audit_logs(actor_id);

alter table public.audit_logs enable row level security;

drop policy if exists "audit_logs_admin_select" on public.audit_logs;
create policy "audit_logs_admin_select" on public.audit_logs
  for select to authenticated
  using (
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid() and ur.role = 'admin'
    )
  );

-- Função segura para registrar eventos sem permitir falsificar actor_id/actor_role
create or replace function public.log_access_event(
  p_event text,
  p_target_type text default '',
  p_target_id text default '',
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := '';
  v_role text := 'user';
begin
  if v_uid is null then
    return;
  end if;

  select email into v_email from auth.users where id = v_uid;

  if exists (select 1 from public.user_roles where user_id = v_uid and role = 'admin') then
    v_role := 'admin';
  elsif exists (select 1 from public.user_roles where user_id = v_uid and role = 'business') then
    v_role := 'business';
  end if;

  insert into public.audit_logs (actor_id, actor_email, actor_role, event, target_type, target_id, metadata)
  values (
    v_uid,
    coalesce(v_email, ''),
    v_role,
    left(coalesce(p_event, 'event'), 80),
    left(coalesce(p_target_type, ''), 60),
    left(coalesce(p_target_id, ''), 120),
    coalesce(p_metadata, '{}'::jsonb)
  );
end;
$$;

grant execute on function public.log_access_event(text, text, text, jsonb) to authenticated;

-- 3. SOLICITAÇÕES LGPD DO TITULAR (Prazo legal de resposta: 15 dias — Art. 19)
create table if not exists public.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  protocol text not null unique default ('LGPD-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substring(gen_random_uuid()::text, 1, 6))),
  user_id uuid references auth.users(id) on delete set null,
  email text not null,
  request_type text not null check (request_type in ('acesso', 'correcao', 'exportacao', 'exclusao', 'oposicao', 'duvida')),
  details text not null default '',
  status text not null default 'open' check (status in ('open', 'in_progress', 'done')),
  due_at timestamptz not null default (now() + interval '15 days'),
  admin_response text default '',
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_privacy_requests_user on public.privacy_requests(user_id);
create index if not exists idx_privacy_requests_status on public.privacy_requests(status, due_at);

alter table public.privacy_requests enable row level security;

drop policy if exists "privacy_req_own_insert" on public.privacy_requests;
create policy "privacy_req_own_insert" on public.privacy_requests
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "privacy_req_own_or_admin_select" on public.privacy_requests;
create policy "privacy_req_own_or_admin_select" on public.privacy_requests
  for select to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid() and ur.role = 'admin'
    )
  );

drop policy if exists "privacy_req_admin_update" on public.privacy_requests;
create policy "privacy_req_admin_update" on public.privacy_requests
  for update to authenticated
  using (
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid() and ur.role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid() and ur.role = 'admin'
    )
  );

-- 4. RETENÇÃO / LIMPEZA DE LOGS APÓS 6 MESES (Marco Civil, Art. 15)
-- Execute manualmente ou via pg_cron quando desejar limpar logs com mais de 185 dias.
create or replace function public.cleanup_expired_access_logs()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  delete from public.audit_logs
  where created_at < (now() - interval '185 days');
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;
revoke all on function public.cleanup_expired_access_logs() from public, anon, authenticated;
grant execute on function public.cleanup_expired_access_logs() to service_role;
