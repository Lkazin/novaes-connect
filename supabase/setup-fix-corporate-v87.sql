-- =========================================================================
-- Novaes Connect — Migração de Correção & Sincronização Empresarial (v87)
-- Garante colunas features + billing_mode, pacotes corporate_10/30/100,
-- RPCs atualizadas e planos empresariais OCULTOS no site público por padrão.
-- =========================================================================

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

create table if not exists public.corporate_settings (
  id integer primary key default 1 check (id = 1),
  show_plans_on_site boolean not null default false,
  allow_employee_signup boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.corporate_settings (id, show_plans_on_site, allow_employee_signup)
values (1, false, false)
on conflict (id) do nothing;

-- Mantém os planos empresariais ocultos no site público até o Admin ativar
update public.corporate_settings
set show_plans_on_site = false,
    updated_at = now()
where id = 1;

alter table public.corporate_accounts
  add column if not exists features jsonb not null default '{"can_manage_employees":true,"can_rotate_code":true,"can_view_plan":true}'::jsonb,
  add column if not exists billing_mode text not null default 'company_pays';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'corporate_accounts_billing_mode_check'
      and conrelid = 'public.corporate_accounts'::regclass
  ) then
    alter table public.corporate_accounts
      add constraint corporate_accounts_billing_mode_check
      check (billing_mode in ('company_pays', 'employee_discount'));
  end if;
end $$;

-- Garante papel 'business' para todos os responsáveis de empresas contratantes
insert into public.user_roles (user_id, role)
select ca.owner_user_id, 'business'
from public.corporate_accounts ca
join public.profiles p on p.id = ca.owner_user_id
on conflict (user_id, role) do nothing;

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
  v_month int := 0;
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

  select count(*)::int into v_month
  from public.corporate_members
  where company_id = v_comp.id
    and status = 'active'
    and created_at >= date_trunc('month', now());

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
      'activated_this_month', v_month,
      'access_code', v_comp.access_code,
      'status', v_comp.status,
      'billing_mode', coalesce(v_comp.billing_mode, 'company_pays'),
      'current_period_end', v_comp.current_period_end,
      'features', coalesce(v_comp.features, '{"can_manage_employees":true,"can_rotate_code":true,"can_view_plan":true}'::jsonb),
      'employees', v_employees
    ),
    'employee_benefit', v_benefit
  );
end;
$$;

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
    'billing_mode', coalesce(ca.billing_mode, 'company_pays'),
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
  elsif p_action = 'set_convenio' then
    update public.corporate_accounts
    set billing_mode = 'employee_discount',
        status = 'active',
        max_seats = greatest(max_seats, 500),
        current_period_end = coalesce(current_period_end, now() + interval '50 years'),
        updated_at = now()
    where id = p_company_id;
  elsif p_action = 'set_company_pays' then
    update public.corporate_accounts
    set billing_mode = 'company_pays',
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

grant execute on function public.generate_unique_company_code() to authenticated;
grant execute on function public.get_my_corporate_dashboard() to authenticated;
grant execute on function public.get_admin_corporate_overview() to authenticated;
grant execute on function public.admin_manage_corporate_company(uuid, text, text, integer, integer, jsonb) to authenticated;
