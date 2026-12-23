-- Novaes Connect — plano comercial: 15 dias por R$ 4,90, convênio 20%, família e anual R$ 139.

alter table public.platform_settings
  add column if not exists intro_trial_cents integer not null default 490,
  add column if not exists intro_trial_days integer not null default 15;

alter table public.corporate_accounts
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

update public.plans set price_cents = 15290 where code = 'individual_annual';
update public.platform_settings
set first_month_promo_cents = 490,
    intro_trial_cents = 490,
    intro_trial_days = 15
where id = 1;

insert into public.plans (code, name, price_cents, interval, active, is_corporate, description) values
  ('trial_15', '15 dias por R$ 4,90', 490, 'month', true, false, 'Acesso de 15 dias. Depois segue a mensalidade vigente.'),
  ('employee_monthly', 'Mensal conveniado', 1112, 'month', true, false, 'Mensalidade com 20% para funcionário de empresa conveniada.'),
  ('family_monthly', 'Combo família', 1251, 'month', true, false, 'Mensalidade do familiar com 10% de desconto.'),
  ('family_employee_monthly', 'Combo família conveniado', 1001, 'month', true, false, 'Familiar de funcionário conveniado, com 10% extra.')
on conflict (code) do update set
  name = excluded.name,
  price_cents = excluded.price_cents,
  interval = excluded.interval,
  active = excluded.active,
  is_corporate = false,
  description = excluded.description;

update public.corporate_settings
set show_plans_on_site = true,
    allow_employee_signup = true,
    updated_at = now()
where id = 1;

create table if not exists public.family_invites (
  id uuid primary key default gen_random_uuid(),
  sponsor_user_id uuid not null unique references public.profiles(id) on delete cascade,
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.family_members (
  id uuid primary key default gen_random_uuid(),
  sponsor_user_id uuid not null references public.profiles(id) on delete cascade,
  member_user_id uuid not null unique references public.profiles(id) on delete cascade,
  invite_code text not null,
  status text not null default 'active' check (status in ('active', 'removed')),
  created_at timestamptz not null default now()
);

create index if not exists family_members_sponsor_idx on public.family_members (sponsor_user_id);
create index if not exists family_invites_sponsor_idx on public.family_invites (sponsor_user_id);

alter table public.family_invites enable row level security;
alter table public.family_members enable row level security;

drop policy if exists family_invites_own on public.family_invites;
create policy family_invites_own on public.family_invites
  for select to authenticated
  using ((select auth.uid()) = sponsor_user_id);

drop policy if exists family_members_related on public.family_members;
create policy family_members_related on public.family_members
  for select to authenticated
  using (
    (select auth.uid()) = sponsor_user_id
    or (select auth.uid()) = member_user_id
  );

grant select on public.family_invites to authenticated;
grant select on public.family_members to authenticated;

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

  select ca.id, ca.company_name, ca.current_period_end, ca.billing_mode, 'employee'::text as role_in_company
    into v_row
  from public.corporate_members cm
  join public.corporate_accounts ca on ca.id = cm.company_id
  where cm.user_id = p_user_id
    and cm.status = 'active'
    and ca.status = 'active'
    and (ca.current_period_end is null or ca.current_period_end > now())
  limit 1;

  if v_row.id is not null then
    if coalesce(v_row.billing_mode, 'company_pays') = 'employee_discount' then
      return jsonb_build_object(
        'active', false,
        'discount', true,
        'discount_pct', 20,
        'company_id', v_row.id,
        'company_name', v_row.company_name,
        'current_period_end', v_row.current_period_end,
        'role', v_row.role_in_company,
        'billing_mode', 'employee_discount'
      );
    end if;
    return jsonb_build_object(
      'active', true,
      'discount', false,
      'company_id', v_row.id,
      'company_name', v_row.company_name,
      'current_period_end', v_row.current_period_end,
      'role', v_row.role_in_company,
      'billing_mode', 'company_pays'
    );
  end if;

  select ca.id, ca.company_name, ca.current_period_end, ca.billing_mode, 'owner'::text as role_in_company
    into v_row
  from public.corporate_accounts ca
  where ca.owner_user_id = p_user_id
    and ca.status = 'active'
    and (ca.current_period_end is null or ca.current_period_end > now())
  limit 1;

  if v_row.id is not null and coalesce(v_row.billing_mode, 'company_pays') = 'company_pays' then
    return jsonb_build_object(
      'active', true,
      'discount', false,
      'company_id', v_row.id,
      'company_name', v_row.company_name,
      'current_period_end', v_row.current_period_end,
      'role', v_row.role_in_company,
      'billing_mode', 'company_pays'
    );
  end if;

  return null;
end;
$$;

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
      'company_name', ca.company_name,
      'billing_mode', coalesce(ca.billing_mode, 'company_pays')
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
  v_discount boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Entre ou crie sua conta para ativar o benefício da empresa.');
  end if;

  if length(v_clean) < 4 then
    return jsonb_build_object('ok', false, 'error', 'Digite o código fornecido pelo RH da sua empresa.');
  end if;

  select cm.id, ca.company_name into v_existing
  from public.corporate_members cm
  join public.corporate_accounts ca on ca.id = cm.company_id
  where cm.user_id = v_uid and cm.status = 'active'
  limit 1;

  if v_existing.id is not null then
    return jsonb_build_object('ok', false, 'error', 'Sua conta já está vinculada à empresa ' || v_existing.company_name || '.');
  end if;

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

  v_discount := coalesce(v_comp.billing_mode, 'company_pays') = 'employee_discount';

  if v_comp.owner_user_id = v_uid then
    if v_discount then
      return jsonb_build_object('ok', true, 'discount', true, 'company_name', v_comp.company_name, 'message', 'Você é o responsável desta empresa conveniada. Assine com 20% de desconto na Carteirinha.');
    end if;
    return jsonb_build_object('ok', true, 'company_name', v_comp.company_name, 'message', 'Você já é o responsável titular desta conta empresarial e possui acesso ativo!');
  end if;

  select count(*)::int into v_used
  from public.corporate_members
  where company_id = v_comp.id and status = 'active';

  if not v_discount and v_used >= v_comp.max_seats then
    return jsonb_build_object('ok', false, 'error', 'Todas as ' || v_comp.max_seats || ' vagas do plano desta empresa já estão ocupadas. Avise o RH.');
  end if;

  insert into public.corporate_members (company_id, user_id, joined_code, status)
  values (v_comp.id, v_uid, v_clean, 'active');

  if v_discount then
    return jsonb_build_object(
      'ok', true,
      'discount', true,
      'company_id', v_comp.id,
      'company_name', v_comp.company_name,
      'message', 'Convênio ativado por ' || v_comp.company_name || '. Sua mensalidade sai com 20% de desconto.'
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'company_id', v_comp.id,
    'company_name', v_comp.company_name,
    'message', 'Benefício corporativo ativado por ' || v_comp.company_name || '! Seus cupons já estão liberados.'
  );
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

create or replace function public.get_or_create_family_invite()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_paid boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Entre na conta para gerar o código da família.');
  end if;

  select exists (
    select 1 from public.subscriptions s
    where s.user_id = v_uid
      and s.status = 'active'
      and (s.current_period_end is null or s.current_period_end > now())
  ) or coalesce((public.get_user_corporate_benefit(v_uid)->>'active')::boolean, false)
    into v_paid;

  if not v_paid then
    return jsonb_build_object('ok', false, 'error', 'O combo família fica disponível depois que a sua assinatura estiver ativa.');
  end if;

  select invite_code into v_code from public.family_invites where sponsor_user_id = v_uid;
  if v_code is null then
    v_code := 'FAM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    insert into public.family_invites (sponsor_user_id, invite_code) values (v_uid, v_code);
  end if;

  return jsonb_build_object('ok', true, 'invite_code', v_code);
end;
$$;

create or replace function public.join_family_with_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := upper(trim(coalesce(p_code, '')));
  v_invite record;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Entre na conta para ativar o combo família.');
  end if;
  if length(v_clean) < 4 then
    return jsonb_build_object('ok', false, 'error', 'Digite o código da família.');
  end if;

  select * into v_invite from public.family_invites where upper(invite_code) = v_clean;
  if v_invite.id is null then
    return jsonb_build_object('ok', false, 'error', 'Código da família não encontrado.');
  end if;
  if v_invite.sponsor_user_id = v_uid then
    return jsonb_build_object('ok', false, 'error', 'Você não pode usar o próprio código da família.');
  end if;

  insert into public.family_members (sponsor_user_id, member_user_id, invite_code, status)
  values (v_invite.sponsor_user_id, v_uid, v_clean, 'active')
  on conflict (member_user_id) do update
    set sponsor_user_id = excluded.sponsor_user_id,
        invite_code = excluded.invite_code,
        status = 'active';

  return jsonb_build_object('ok', true, 'message', 'Combo família ativado. Sua mensalidade sai com 10% de desconto.');
end;
$$;

create or replace function public.get_my_commercial_offer()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_settings record;
  v_monthly integer := 1390;
  v_annual integer := 15290;
  v_employee integer := 1112;
  v_family integer := 1251;
  v_family_emp integer := 1001;
  v_trial_used boolean := false;
  v_had_paid boolean := false;
  v_benefit jsonb;
  v_family_ok boolean := false;
  v_sponsor_discount boolean := false;
begin
  select * into v_settings from public.platform_settings where id = 1;
  select coalesce(price_cents, 1390) into v_monthly from public.plans where code = 'individual_monthly';
  select coalesce(price_cents, 15290) into v_annual from public.plans where code = 'individual_annual';
  select coalesce(price_cents, 1112) into v_employee from public.plans where code = 'employee_monthly';
  select coalesce(price_cents, 1251) into v_family from public.plans where code = 'family_monthly';
  select coalesce(price_cents, 1001) into v_family_emp from public.plans where code = 'family_employee_monthly';

  if v_uid is not null then
    select exists (
      select 1 from public.payments
      where user_id = v_uid and plan_code = 'trial_15' and status = 'confirmed'
    ) into v_trial_used;
    select exists (
      select 1 from public.subscriptions
      where user_id = v_uid and status in ('active', 'expired', 'cancelled')
    ) into v_had_paid;
    v_benefit := public.get_user_corporate_benefit(v_uid);
    select exists (
      select 1 from public.family_members
      where member_user_id = v_uid and status = 'active'
    ) into v_family_ok;
    if v_family_ok then
      select coalesce((public.get_user_corporate_benefit(fm.sponsor_user_id)->>'discount')::boolean, false)
        into v_sponsor_discount
      from public.family_members fm
      where fm.member_user_id = v_uid and fm.status = 'active'
      limit 1;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'monthly_cents', v_monthly,
    'annual_cents', v_annual,
    'trial_cents', coalesce(v_settings.intro_trial_cents, 490),
    'trial_days', coalesce(v_settings.intro_trial_days, 15),
    'trial_available', v_uid is not null and not v_trial_used and not v_had_paid and coalesce(v_settings.intro_trial_cents, 0) > 0,
    'employee_discount', coalesce((v_benefit->>'discount')::boolean, false),
    'employee_company', v_benefit->>'company_name',
    'employee_cents', v_employee,
    'family_eligible', v_family_ok,
    'family_cents', case when v_sponsor_discount then v_family_emp else v_family end,
    'family_plan_code', case when v_sponsor_discount then 'family_employee_monthly' else 'family_monthly' end
  );
end;
$$;

revoke all on function public.get_or_create_family_invite() from public;
revoke all on function public.join_family_with_code(text) from public;
revoke all on function public.get_my_commercial_offer() from public;
grant execute on function public.get_or_create_family_invite() to authenticated;
grant execute on function public.join_family_with_code(text) to authenticated;
grant execute on function public.get_my_commercial_offer() to anon, authenticated;
grant execute on function public.get_user_corporate_benefit(uuid) to authenticated;
grant execute on function public.get_public_corporate_catalog() to anon, authenticated;
grant execute on function public.join_company_with_code(uuid, text) to authenticated;
grant execute on function public.get_my_corporate_dashboard() to authenticated;
grant execute on function public.get_admin_corporate_overview() to authenticated;
grant execute on function public.admin_manage_corporate_company(uuid, text, text, integer, integer, jsonb) to authenticated;
