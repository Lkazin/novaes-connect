-- =========================================================================
-- Novaes Connect — Plano Empresarial (Benefício Corporativo / RH)
-- Execute no SQL Editor do projeto dlwmieuyezqnwdqvajrb.
-- IMPORTANTE: Por padrão inicia OCULTO no site público (show_plans_on_site = false
-- e allow_employee_signup = false), sendo controlado 100% pelo Admin!
-- =========================================================================

-- 1. Colunas corporativas em public.plans + 3 pacotes empresariais iniciais
alter table public.plans
  add column if not exists is_corporate boolean not null default false,
  add column if not exists max_seats integer,
  add column if not exists description text;

insert into public.plans (code, name, price_cents, interval, active, is_corporate, max_seats, description) values
  ('corporate_10',  'Empresarial 10',  8990,  'month', true, true, 10,  'Benefício corporativo para até 10 funcionários.'),
  ('corporate_30',  'Empresarial 30',  21990, 'month', true, true, 30,  'Ideal para equipes em crescimento — até 30 funcionários.'),
  ('corporate_100', 'Empresarial 100', 59900, 'month', true, true, 100, 'Pacote corporativo completo para até 100 funcionários.')
on conflict (code) do update set
  is_corporate = true,
  max_seats = coalesce(public.plans.max_seats, excluded.max_seats),
  description = coalesce(public.plans.description, excluded.description);

-- 2. Configuração global Empresarial (inicia DESATIVADO no site público!)
create table if not exists public.corporate_settings (
  id integer primary key default 1 check (id = 1),
  show_plans_on_site boolean not null default false,
  allow_employee_signup boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.corporate_settings (id, show_plans_on_site, allow_employee_signup)
values (1, false, false)
on conflict (id) do nothing;

-- 3. Contas Empresariais (empresas contratantes / RH)
create table if not exists public.corporate_accounts (
  id uuid primary key default gen_random_uuid(),
  company_name text not null check (char_length(trim(company_name)) between 2 and 120),
  owner_user_id uuid not null unique references auth.users(id) on delete cascade,
  plan_code text references public.plans(code),
  max_seats integer not null default 10 check (max_seats between 1 and 5000),
  access_code text not null unique,
  status text not null default 'active' check (status in ('active', 'pending', 'paused', 'cancelled', 'expired')),
  current_period_end timestamptz,
  asaas_customer_id text,
  asaas_subscription_id text,
  features jsonb not null default '{"can_manage_employees":true,"can_rotate_code":true,"can_view_plan":true}'::jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.corporate_accounts
  add column if not exists features jsonb not null default '{"can_manage_employees":true,"can_rotate_code":true,"can_view_plan":true}'::jsonb;

create index if not exists idx_corp_accounts_status on public.corporate_accounts(status);

-- 4. Funcionários vinculados às empresas contratantes
create table if not exists public.corporate_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.corporate_accounts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_code text not null,
  status text not null default 'active' check (status in ('active', 'removed')),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);

create unique index if not exists idx_corp_members_one_active_user
  on public.corporate_members(user_id)
  where status = 'active';

create index if not exists idx_corp_members_company
  on public.corporate_members(company_id, status);

alter table public.corporate_settings enable row level security;
alter table public.corporate_accounts enable row level security;
alter table public.corporate_members enable row level security;

drop policy if exists "corp_settings_read_all" on public.corporate_settings;
create policy "corp_settings_read_all" on public.corporate_settings
  for select using (true);

drop policy if exists "corp_accounts_owner_or_admin" on public.corporate_accounts;
create policy "corp_accounts_owner_or_admin" on public.corporate_accounts
  for select to authenticated
  using (owner_user_id = auth.uid() or public.has_role('admin'));

drop policy if exists "corp_members_read_related" on public.corporate_members;
create policy "corp_members_read_related" on public.corporate_members
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.has_role('admin')
    or exists (
      select 1 from public.corporate_accounts ca
      where ca.id = corporate_members.company_id and ca.owner_user_id = auth.uid()
    )
  );

-- 5. Helper: gera código exclusivo EMP-XXXXXX
create or replace function public.generate_unique_company_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_try int := 0;
begin
  loop
    v_try := v_try + 1;
    v_code := 'EMP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    if not exists (select 1 from public.corporate_accounts where upper(access_code) = v_code) then
      return v_code;
    end if;
    if v_try > 20 then raise exception 'Não foi possível gerar código empresarial único.'; end if;
  end loop;
end;
$$;

-- 6.Helper: verifica se um usuário possui benefício corporativo ativo (como funcionário ou titular RH)
create or replace function public.get_user_corporate_benefit(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
begin
  if p_user_id is null then return null; end if;

  -- Funcionário vinculado ativo em empresa ativa
  select ca.id, ca.company_name, ca.current_period_end, 'employee'::text as role_in_company
    into v_row
  from public.corporate_members cm
  join public.corporate_accounts ca on ca.id = cm.company_id
  where cm.user_id = p_user_id
    and cm.status = 'active'
    and ca.status = 'active'
    and (ca.current_period_end is null or ca.current_period_end > now())
  limit 1;

  if v_row.id is not null then
    return jsonb_build_object(
      'active', true,
      'company_id', v_row.id,
      'company_name', v_row.company_name,
      'current_period_end', v_row.current_period_end,
      'role', v_row.role_in_company
    );
  end if;

  -- Ou o próprio dono/RH da empresa contratante ativa
  select ca.id, ca.company_name, ca.current_period_end, 'owner'::text as role_in_company
    into v_row
  from public.corporate_accounts ca
  where ca.owner_user_id = p_user_id
    and ca.status = 'active'
    and (ca.current_period_end is null or ca.current_period_end > now())
  limit 1;

  if v_row.id is not null then
    return jsonb_build_object(
      'active', true,
      'company_id', v_row.id,
      'company_name', v_row.company_name,
      'current_period_end', v_row.current_period_end,
      'role', v_row.role_in_company
    );
  end if;

  return null;
end;
$$;

-- 7. Público: catálogo empresarial (NUNCA expõe access_code!)
create or replace function public.get_public_corporate_catalog()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s record;
  v_plans jsonb := '[]'::jsonb;
  v_companies jsonb := '[]'::jsonb;
begin
  select * into v_s from public.corporate_settings where id = 1;

  if coalesce(v_s.show_plans_on_site, false) then
    select coalesce(jsonb_agg(jsonb_build_object(
      'code', p.code,
      'name', p.name,
      'price_cents', p.price_cents,
      'interval', p.interval,
      'max_seats', coalesce(p.max_seats, 10),
      'description', coalesce(p.description, '')
    ) order by p.price_cents asc), '[]'::jsonb)
      into v_plans
    from public.plans p
    where p.is_corporate = true and p.active = true;
  end if;

  if coalesce(v_s.allow_employee_signup, false) then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', ca.id,
      'company_name', ca.company_name
    ) order by ca.company_name asc), '[]'::jsonb)
      into v_companies
    from public.corporate_accounts ca
    where ca.status = 'active'
      and (ca.current_period_end is null or ca.current_period_end > now());
  end if;

  return jsonb_build_object(
    'ok', true,
    'show_plans_on_site', coalesce(v_s.show_plans_on_site, false),
    'allow_employee_signup', coalesce(v_s.allow_employee_signup, false),
    'plans', v_plans,
    'companies', v_companies
  );
end;
$$;

-- 8. Painel do Empresário (RH) + status de funcionário para o usuário logado
create or replace function public.get_my_corporate_dashboard()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_comp record;
  v_employees jsonb := '[]'::jsonb;
  v_used int := 0;
  v_benefit jsonb := null;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'error', 'Não autenticado.'); end if;

  v_benefit := public.get_user_corporate_benefit(v_uid);

  select * into v_comp from public.corporate_accounts where owner_user_id = v_uid limit 1;
  if v_comp.id is null then
    return jsonb_build_object('ok', true, 'owned_company', null, 'employee_benefit', v_benefit);
  end if;

  select count(*)::int into v_used
  from public.corporate_members
  where company_id = v_comp.id and status = 'active';

  select coalesce(jsonb_agg(jsonb_build_object(
    'member_id', cm.id,
    'user_id', cm.user_id,
    'full_name', coalesce(pr.full_name, split_part(u.email, '@', 1), 'Funcionário'),
    'email', coalesce(pr.email, u.email, ''),
    'phone', coalesce(pr.phone, ''),
    'joined_code', cm.joined_code,
    'created_at', cm.created_at
  ) order by cm.created_at desc), '[]'::jsonb)
    into v_employees
  from public.corporate_members cm
  left join public.profiles pr on pr.id = cm.user_id
  left join auth.users u on u.id = cm.user_id
  where cm.company_id = v_comp.id and cm.status = 'active';

  return jsonb_build_object(
    'ok', true,
    'owned_company', jsonb_build_object(
      'id', v_comp.id,
      'company_name', v_comp.company_name,
      'plan_code', v_comp.plan_code,
      'max_seats', v_comp.max_seats,
      'seats_used', v_used,
      'access_code', v_comp.access_code,
      'status', v_comp.status,
      'current_period_end', v_comp.current_period_end,
      'features', coalesce(v_comp.features, '{"can_manage_employees":true,"can_rotate_code":true,"can_view_plan":true}'::jsonb),
      'employees', v_employees
    ),
    'employee_benefit', v_benefit
  );
end;
$$;

-- 9. Empresário (RH) ou Admin: gerar novo código da empresa (mantém funcionários atuais ativos!)
create or replace function public.rotate_company_access_code(p_company_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_comp record;
  v_new_code text;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'error', 'Não autenticado.'); end if;
  select exists (select 1 from public.user_roles where user_id = v_uid and role = 'admin') into v_is_admin;

  if p_company_id is not null then
    select * into v_comp from public.corporate_accounts where id = p_company_id;
  else
    select * into v_comp from public.corporate_accounts where owner_user_id = v_uid;
  end if;

  if v_comp.id is null then
    return jsonb_build_object('ok', false, 'error', 'Conta empresarial não encontrada.');
  end if;

  if v_comp.owner_user_id <> v_uid and not v_is_admin then
    return jsonb_build_object('ok', false, 'error', 'Sem permissão para alterar o código desta empresa.');
  end if;

  v_new_code := public.generate_unique_company_code();

  update public.corporate_accounts
  set access_code = v_new_code,
      updated_at = now()
  where id = v_comp.id;

  return jsonb_build_object('ok', true, 'company_id', v_comp.id, 'access_code', v_new_code);
end;
$$;

-- 10. Empresário (RH) ou Admin: remover funcionário (libera vaga e corta acesso na hora)
create or replace function public.remove_company_employee(p_member_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_row record;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'error', 'Não autenticado.'); end if;
  select exists (select 1 from public.user_roles where user_id = v_uid and role = 'admin') into v_is_admin;

  select cm.*, ca.owner_user_id, ca.company_name
    into v_row
  from public.corporate_members cm
  join public.corporate_accounts ca on ca.id = cm.company_id
  where cm.id = p_member_id and cm.status = 'active';

  if v_row.id is null then
    return jsonb_build_object('ok', false, 'error', 'Vínculo não encontrado ou já removido.');
  end if;

  if v_row.owner_user_id <> v_uid and not v_is_admin then
    return jsonb_build_object('ok', false, 'error', 'Sem permissão para remover funcionários desta empresa.');
  end if;

  update public.corporate_members
  set status = 'removed',
      removed_at = now()
  where id = p_member_id;

  return jsonb_build_object('ok', true, 'member_id', p_member_id);
end;
$$;

-- 11. Funcionário: ativar benefício informando Empresa + Código exclusivo (antifraude com lock)
create or replace function public.join_company_with_code(p_company_id uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := upper(trim(coalesce(p_code, '')));
  v_comp record;
  v_used int := 0;
  v_existing record;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Entre ou crie sua conta para ativar o benefício da empresa.');
  end if;

  if length(v_clean) < 4 then
    return jsonb_build_object('ok', false, 'error', 'Digite o código fornecido pelo RH da sua empresa.');
  end if;

  -- Verifica se o funcionário já está ativo em alguma empresa
  select cm.id, ca.company_name into v_existing
  from public.corporate_members cm
  join public.corporate_accounts ca on ca.id = cm.company_id
  where cm.user_id = v_uid and cm.status = 'active'
  limit 1;

  if v_existing.id is not null then
    return jsonb_build_object('ok', false, 'error', 'Sua conta já está vinculada à empresa ' || v_existing.company_name || '.');
  end if;

  -- Lock da empresa para impedir ultrapassar o limite de vagas simultaneamente
  if p_company_id is not null then
    select * into v_comp from public.corporate_accounts where id = p_company_id for update;
  else
    select * into v_comp from public.corporate_accounts where upper(access_code) = v_clean for update;
  end if;

  if v_comp.id is null then
    return jsonb_build_object('ok', false, 'error', 'Empresa ou código não encontrado. Confira com o RH da sua empresa.');
  end if;

  if upper(v_comp.access_code) <> v_clean then
    return jsonb_build_object('ok', false, 'error', 'O código informado não confere com a empresa selecionada.');
  end if;

  if v_comp.status <> 'active' or (v_comp.current_period_end is not null and v_comp.current_period_end <= now()) then
    return jsonb_build_object('ok', false, 'error', 'O plano empresarial desta empresa não está ativo no momento.');
  end if;

  if v_comp.owner_user_id = v_uid then
    return jsonb_build_object('ok', true, 'company_name', v_comp.company_name, 'message', 'Você já é o responsável titular desta conta empresarial e possui acesso ativo!');
  end if;

  select count(*)::int into v_used
  from public.corporate_members
  where company_id = v_comp.id and status = 'active';

  if v_used >= v_comp.max_seats then
    return jsonb_build_object('ok', false, 'error', 'Todas as ' || v_comp.max_seats || ' vagas do plano desta empresa já estão ocupadas. Avise o RH.');
  end if;

  insert into public.corporate_members (company_id, user_id, joined_code, status)
  values (v_comp.id, v_uid, v_clean, 'active');

  return jsonb_build_object(
    'ok', true,
    'company_id', v_comp.id,
    'company_name', v_comp.company_name,
    'message', 'Benefício corporativo ativado por ' || v_comp.company_name || '! Seus cupons já estão liberados.'
  );
end;
$$;

-- 12. Admin: visão geral completa (configurações + planos empresariais + empresas + funcionários)
create or replace function public.get_admin_corporate_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_settings jsonb;
  v_plans jsonb;
  v_companies jsonb;
begin
  select exists (select 1 from public.user_roles where user_id = v_uid and role = 'admin') into v_is_admin;
  if not v_is_admin then
    return jsonb_build_object('ok', false, 'error', 'Acesso restrito ao Admin.');
  end if;

  select jsonb_build_object(
    'show_plans_on_site', show_plans_on_site,
    'allow_employee_signup', allow_employee_signup,
    'updated_at', updated_at
  ) into v_settings
  from public.corporate_settings where id = 1;

  select coalesce(jsonb_agg(jsonb_build_object(
    'code', p.code,
    'name', p.name,
    'price_cents', p.price_cents,
    'interval', p.interval,
    'active', p.active,
    'max_seats', coalesce(p.max_seats, 10),
    'description', coalesce(p.description, '')
  ) order by p.price_cents asc), '[]'::jsonb)
    into v_plans
  from public.plans p
  where p.is_corporate = true;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ca.id,
    'company_name', ca.company_name,
    'owner_user_id', ca.owner_user_id,
    'owner_name', coalesce(pr.full_name, split_part(u.email, '@', 1), 'Responsável'),
    'owner_email', coalesce(pr.email, u.email, ''),
    'plan_code', ca.plan_code,
    'max_seats', ca.max_seats,
    'seats_used', (select count(*)::int from public.corporate_members cm where cm.company_id = ca.id and cm.status = 'active'),
    'access_code', ca.access_code,
    'status', ca.status,
    'current_period_end', ca.current_period_end,
    'features', coalesce(ca.features, '{"can_manage_employees":true,"can_rotate_code":true,"can_view_plan":true}'::jsonb),
    'created_at', ca.created_at,
    'employees', coalesce((
      select jsonb_agg(jsonb_build_object(
        'member_id', cm.id,
        'user_id', cm.user_id,
        'full_name', coalesce(ep.full_name, split_part(eu.email, '@', 1), 'Funcionário'),
        'email', coalesce(ep.email, eu.email, ''),
        'created_at', cm.created_at
      ) order by cm.created_at desc)
      from public.corporate_members cm
      left join public.profiles ep on ep.id = cm.user_id
      left join auth.users eu on eu.id = cm.user_id
      where cm.company_id = ca.id and cm.status = 'active'
    ), '[]'::jsonb)
  ) order by ca.created_at desc), '[]'::jsonb)
    into v_companies
  from public.corporate_accounts ca
  left join public.profiles pr on pr.id = ca.owner_user_id
  left join auth.users u on u.id = ca.owner_user_id;

  return jsonb_build_object(
    'ok', true,
    'settings', v_settings,
    'plans', v_plans,
    'companies', v_companies
  );
end;
$$;

-- 13. Admin: atualizar switches de visibilidade no site
create or replace function public.admin_update_corporate_settings(
  p_show_plans_on_site boolean,
  p_allow_employee_signup boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
begin
  select exists (select 1 from public.user_roles where user_id = v_uid and role = 'admin') into v_is_admin;
  if not v_is_admin then return jsonb_build_object('ok', false, 'error', 'Acesso restrito ao Admin.'); end if;

  update public.corporate_settings
  set show_plans_on_site = coalesce(p_show_plans_on_site, false),
      allow_employee_signup = coalesce(p_allow_employee_signup, false),
      updated_at = now()
  where id = 1;

  return jsonb_build_object(
    'ok', true,
    'show_plans_on_site', coalesce(p_show_plans_on_site, false),
    'allow_employee_signup', coalesce(p_allow_employee_signup, false)
  );
end;
$$;

-- 14. Admin: editar ou criar plano empresarial (nome, vagas, valor mensal, ativo/inativo)
create or replace function public.admin_save_corporate_plan(
  p_code text,
  p_name text,
  p_price_cents integer,
  p_max_seats integer,
  p_active boolean,
  p_description text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_code text := lower(regexp_replace(trim(coalesce(p_code, '')), '[^a-z0-9_]', '_', 'g'));
begin
  select exists (select 1 from public.user_roles where user_id = v_uid and role = 'admin') into v_is_admin;
  if not v_is_admin then return jsonb_build_object('ok', false, 'error', 'Acesso restrito ao Admin.'); end if;

  if v_code = '' then
    v_code := 'corporate_' || greatest(1, coalesce(p_max_seats, 10))::text || '_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
  end if;

  insert into public.plans (code, name, price_cents, interval, active, is_corporate, max_seats, description)
  values (
    v_code,
    coalesce(nullif(trim(p_name), ''), 'Plano Empresarial'),
    greatest(500, coalesce(p_price_cents, 8990)),
    'month',
    coalesce(p_active, true),
    true,
    greatest(1, least(5000, coalesce(p_max_seats, 10))),
    coalesce(trim(p_description), '')
  )
  on conflict (code) do update set
    name = excluded.name,
    price_cents = excluded.price_cents,
    active = excluded.active,
    is_corporate = true,
    max_seats = excluded.max_seats,
    description = excluded.description;

  return jsonb_build_object('ok', true, 'code', v_code);
end;
$$;

-- 15. Admin: gerenciar empresa contratante existente (pausar, ativar, +30 dias, permanente, editar vagas/nome, excluir)
drop function if exists public.admin_manage_corporate_company(uuid, text, text, integer, integer);
create or replace function public.admin_manage_corporate_company(
  p_company_id uuid,
  p_action text,
  p_company_name text default null,
  p_max_seats integer default null,
  p_days integer default null,
  p_features jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_comp record;
  v_base timestamptz;
begin
  select exists (select 1 from public.user_roles where user_id = v_uid and role = 'admin') into v_is_admin;
  if not v_is_admin then return jsonb_build_object('ok', false, 'error', 'Acesso restrito ao Admin.'); end if;

  select * into v_comp from public.corporate_accounts where id = p_company_id;
  if v_comp.id is null then return jsonb_build_object('ok', false, 'error', 'Empresa não encontrada.'); end if;

  if p_action = 'toggle_status' then
    update public.corporate_accounts
    set status = case when status = 'active' then 'paused' else 'active' end,
        updated_at = now()
    where id = p_company_id;
  elsif p_action = 'grant_days' then
    v_base := case when v_comp.current_period_end is not null and v_comp.current_period_end > now() then v_comp.current_period_end else now() end;
    update public.corporate_accounts
    set status = 'active',
        current_period_end = v_base + (greatest(1, coalesce(p_days, 30)) || ' days')::interval,
        updated_at = now()
    where id = p_company_id;
  elsif p_action = 'make_permanent' then
    update public.corporate_accounts
    set status = 'active',
        current_period_end = now() + interval '50 years',
        updated_at = now()
    where id = p_company_id;
  elsif p_action = 'edit' then
    update public.corporate_accounts
    set company_name = coalesce(nullif(trim(p_company_name), ''), company_name),
        max_seats = greatest(1, least(5000, coalesce(p_max_seats, max_seats))),
        features = coalesce(p_features, features),
        updated_at = now()
    where id = p_company_id;
  elsif p_action = 'delete' then
    delete from public.corporate_accounts where id = p_company_id;
  else
    return jsonb_build_object('ok', false, 'error', 'Ação inválida.');
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

-- 16. Atualiza get_my_billing_status() para incluir benefício corporativo e propriedade RH
create or replace function public.get_my_billing_status()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_sub jsonb := null;
  v_payments jsonb := '[]'::jsonb;
  v_corp jsonb := null;
  v_owns_corp boolean := false;
begin
  if v_uid is null then return jsonb_build_object('ok', false); end if;

  select jsonb_build_object(
    'status', s.status,
    'plan_code', s.plan_code,
    'current_period_end', s.current_period_end,
    'cancel_at_period_end', coalesce(s.cancel_at_period_end, false)
  ) into v_sub
  from public.subscriptions s
  where s.user_id = v_uid
  order by s.updated_at desc nulls last, s.current_period_end desc nulls last
  limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'plan_code', p.plan_code,
    'billing_type', p.billing_type,
    'amount_cents', p.amount_cents,
    'status', p.status,
    'invoice_url', p.invoice_url,
    'pix_qr_code', p.pix_qr_code,
    'pix_payload', p.pix_payload,
    'due_date', p.due_date,
    'paid_at', p.paid_at,
    'created_at', p.created_at
  ) order by p.created_at desc), '[]'::jsonb)
    into v_payments
  from public.payments p
  where p.user_id = v_uid;

  v_corp := public.get_user_corporate_benefit(v_uid);
  select exists (select 1 from public.corporate_accounts where owner_user_id = v_uid) into v_owns_corp;

  return jsonb_build_object(
    'ok', true,
    'subscription', v_sub,
    'payments', v_payments,
    'corporate_benefit', v_corp,
    'owns_corporate', v_owns_corp
  );
end;
$$;

-- 17. Atualiza generate_live_qr() para reconhecer também o Benefício Corporativo ativo!
create or replace function public.generate_live_qr(
  p_store_name text,
  p_offer_slug text,
  p_offer_title text,
  p_discount_pct integer,
  p_usage_limit text default 'once',
  p_device_id text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_email_key text;
  v_phone_norm text;
  v_has_sub boolean := false;
  v_free_limit integer := 1;
  v_ttl integer := 120;
  v_is_free boolean := false;
  v_clean_limit text := coalesce(nullif(p_usage_limit, ''), 'once');
  v_already_used boolean := false;
  v_code text;
  v_token_id uuid;
  v_expires timestamptz;
  v_tries integer := 0;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'auth_required', 'message', 'Entre na sua conta para gerar um QR Code.');
  end if;

  if p_discount_pct is null or p_discount_pct < 1 or p_discount_pct > 90 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_offer', 'message', 'Desconto inválido para esta oferta.');
  end if;

  if v_clean_limit not in ('once','daily','weekly','monthly','unlimited') then
    v_clean_limit := 'once';
  end if;

  select email into v_email from auth.users where id = v_uid;
  v_email_key := public.normalize_email_key(v_email);
  select phone_normalized into v_phone_norm from public.profiles where id = v_uid;

  -- Verifica assinatura individual ativa OU benefício empresarial ativo
  select (
    exists (
      select 1 from public.subscriptions
      where user_id = v_uid and status = 'active'
        and (current_period_end is null or current_period_end > now())
    )
    or public.get_user_corporate_benefit(v_uid) is not null
  ) into v_has_sub;

  select coalesce(free_coupons_limit, 1), greatest(30, least(900, coalesce(qr_ttl_seconds, 120)))
    into v_free_limit, v_ttl
  from public.platform_settings where id = 1;

  if not v_has_sub then
    if v_free_limit <= 0 then
      return jsonb_build_object('ok', false, 'reason', 'subscription_required', 'message', 'Ative sua assinatura para gerar cupons.');
    end if;

    if exists (
      select 1 from public.free_coupon_claims
      where user_id = v_uid
         or (v_email_key is not null and email_key = v_email_key)
         or (v_phone_norm is not null and phone_normalized = v_phone_norm)
         or (coalesce(p_device_id, '') <> '' and device_id = p_device_id)
    ) then
      return jsonb_build_object('ok', false, 'reason', 'subscription_required', 'message', 'Seu 1º cupom grátis já foi utilizado. Ative sua assinatura para continuar economizando!');
    end if;

    v_is_free := true;
  end if;

  if v_clean_limit = 'once' then
    select exists (select 1 from public.live_redemptions where user_id = v_uid and offer_slug = p_offer_slug) into v_already_used;
  elsif v_clean_limit = 'daily' then
    select exists (select 1 from public.live_redemptions where user_id = v_uid and offer_slug = p_offer_slug and created_at >= date_trunc('day', now())) into v_already_used;
  elsif v_clean_limit = 'weekly' then
    select exists (select 1 from public.live_redemptions where user_id = v_uid and offer_slug = p_offer_slug and created_at >= now() - interval '7 days') into v_already_used;
  elsif v_clean_limit = 'monthly' then
    select exists (select 1 from public.live_redemptions where user_id = v_uid and offer_slug = p_offer_slug and created_at >= date_trunc('month', now())) into v_already_used;
  end if;

  if v_already_used then
    return jsonb_build_object('ok', false, 'reason', 'limit_reached', 'message', 'Você já atingiu o limite de utilização desta oferta.');
  end if;

  update public.live_qr_tokens
  set cancelled_at = now()
  where user_id = v_uid and used_at is null and cancelled_at is null and expires_at > now();

  loop
    v_tries := v_tries + 1;
    v_code := lpad((floor(random() * 900000)::int + 100000)::text, 6, '0');
    exit when not exists (
      select 1 from public.live_qr_tokens
      where numeric_code = v_code and used_at is null and cancelled_at is null and expires_at > now()
    ) or v_tries >= 20;
  end loop;

  v_expires := now() + make_interval(secs => v_ttl);

  insert into public.live_qr_tokens (
    user_id, numeric_code, store_name, offer_slug, offer_title,
    discount_pct, usage_limit, used_free_coupon, device_id, expires_at
  ) values (
    v_uid, v_code, left(p_store_name, 120), left(p_offer_slug, 120), left(p_offer_title, 180),
    p_discount_pct, v_clean_limit, v_is_free, left(coalesce(p_device_id, ''), 120), v_expires
  ) returning id into v_token_id;

  insert into public.audit_logs (actor_id, actor_email, actor_role, event, target_type, target_id, metadata)
  values (v_uid, coalesce(v_email, ''), 'consumer', 'qr_generated', 'live_qr_token', v_token_id::text,
    jsonb_build_object('store_name', p_store_name, 'discount_pct', p_discount_pct, 'free', v_is_free));

  return jsonb_build_object(
    'ok', true,
    'token_id', v_token_id,
    'numeric_code', v_code,
    'expires_at', v_expires,
    'ttl_seconds', v_ttl,
    'used_free_coupon', v_is_free,
    'store_name', p_store_name,
    'offer_title', p_offer_title,
    'discount_pct', p_discount_pct
  );
end;
$$;

-- 18. Atualiza get_my_economy_summary() para considerar Benefício Corporativo ativo
create or replace function public.get_my_economy_summary()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_has_sub boolean := false;
  v_free_used boolean := false;
  v_free_limit integer := 1;
  v_items jsonb := '[]'::jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false); end if;

  select (
    exists (
      select 1 from public.subscriptions
      where user_id = v_uid and status = 'active'
        and (current_period_end is null or current_period_end > now())
    )
    or public.get_user_corporate_benefit(v_uid) is not null
  ) into v_has_sub;

  select exists (select 1 from public.free_coupon_claims where user_id = v_uid) into v_free_used;
  select coalesce(free_coupons_limit, 1) into v_free_limit from public.platform_settings where id = 1;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'store_name', r.store_name,
    'offer_title', r.offer_title,
    'discount_pct', r.discount_pct,
    'original_cents', r.original_cents,
    'discount_cents', r.discount_cents,
    'final_cents', r.final_cents,
    'used_free_coupon', r.used_free_coupon,
    'created_at', r.created_at
  ) order by r.created_at desc), '[]'::jsonb)
    into v_items
  from public.live_redemptions r
  where r.user_id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'has_active_subscription', v_has_sub,
    'free_coupon_used', v_free_used,
    'free_coupons_limit', v_free_limit,
    'items', v_items
  );
end;
$$;

grant execute on function public.get_my_billing_status() to authenticated;
grant execute on function public.generate_live_qr(text, text, text, integer, text, text) to authenticated;
grant execute on function public.get_my_economy_summary() to authenticated;

grant execute on function public.get_public_corporate_catalog() to anon, authenticated;
grant execute on function public.get_my_corporate_dashboard() to authenticated;
grant execute on function public.rotate_company_access_code(uuid) to authenticated;
grant execute on function public.remove_company_employee(uuid) to authenticated;
grant execute on function public.join_company_with_code(uuid, text) to authenticated;
grant execute on function public.get_admin_corporate_overview() to authenticated;
grant execute on function public.admin_update_corporate_settings(boolean, boolean) to authenticated;
grant execute on function public.admin_save_corporate_plan(text, text, integer, integer, boolean, text) to authenticated;
grant execute on function public.admin_manage_corporate_company(uuid, text, text, integer, integer, jsonb) to authenticated;

create or replace function public.enforce_corporate_seat_limit()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_max integer;
  v_used integer;
begin
  if new.status is distinct from 'active' then
    return new;
  end if;
  select max_seats into v_max from public.corporate_accounts where id = new.company_id for update;
  select count(*) into v_used
  from public.corporate_members
  where company_id = new.company_id
    and status = 'active'
    and id is distinct from new.id;
  if v_used >= coalesce(v_max, 0) then
    raise exception 'Limite de vagas atingido';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_corporate_seat_limit on public.corporate_members;
create trigger trg_enforce_corporate_seat_limit
before insert or update of status, company_id on public.corporate_members
for each row execute function public.enforce_corporate_seat_limit();
