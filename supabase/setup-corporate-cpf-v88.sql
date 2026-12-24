-- =========================================================================
-- Novaes Connect — Acesso Empresarial Nominal Antifraude (v88)
-- CPF validado + Credencial Individual de Uso Único (NV-XXXXXX) por funcionário.
-- Elimina o uso de código geral compartilhado da empresa.
-- =========================================================================

-- 1. Evolução da tabela public.corporate_members para suportar pré-cadastro nominal pelo RH
alter table public.corporate_members
  alter column user_id drop not null;

alter table public.corporate_members
  add column if not exists employee_name text,
  add column if not exists employee_cpf text,
  add column if not exists employee_email text,
  add column if not exists employee_phone text,
  add column if not exists department text,
  add column if not exists invite_code text,
  add column if not exists activated_at timestamptz;

-- Atualiza constraint de status para permitir 'pending' (pré-cadastrado pelo RH aguardando validação de CPF)
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.corporate_members'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.corporate_members drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.corporate_members
  add constraint corporate_members_status_check
  check (status in ('pending', 'active', 'removed'));

update public.corporate_members
set activated_at = coalesce(activated_at, created_at)
where status = 'active' and activated_at is null;

-- Índices únicos antifraude (1 vaga ativa/pendente por usuário, 1 por CPF, 1 código individual único)
drop index if exists public.idx_corp_members_one_active_user;
create unique index idx_corp_members_one_active_user
  on public.corporate_members(user_id)
  where status in ('pending', 'active') and user_id is not null;

drop index if exists public.idx_corp_members_one_active_cpf;
create unique index idx_corp_members_one_active_cpf
  on public.corporate_members(employee_cpf)
  where status in ('pending', 'active') and employee_cpf is not null and employee_cpf <> '';

drop index if exists public.idx_corp_members_unique_invite_code;
create unique index idx_corp_members_unique_invite_code
  on public.corporate_members(upper(invite_code))
  where invite_code is not null and invite_code <> '';

-- Mantém planos empresariais ocultos no site público até o Admin ativar
update public.corporate_settings
set show_plans_on_site = false,
    updated_at = now()
where id = 1;

-- 2. Validador matemático oficial de CPF (11 dígitos + dígitos verificadores)
create or replace function public.is_valid_cpf(p_cpf text)
returns boolean
language plpgsql
immutable
as $$
declare
  v_d text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  v_sum int := 0;
  v_rem int;
  i int;
begin
  if length(v_d) <> 11 then
    return false;
  end if;
  if v_d ~ '^(\d)\1{10}$' then
    return false;
  end if;

  v_sum := 0;
  for i in 1..9 loop
    v_sum := v_sum + (substr(v_d, i, 1)::int * (11 - i));
  end loop;
  v_rem := (v_sum * 10) % 11;
  if v_rem = 10 then v_rem := 0; end if;
  if v_rem <> substr(v_d, 10, 1)::int then
    return false;
  end if;

  v_sum := 0;
  for i in 1..10 loop
    v_sum := v_sum + (substr(v_d, i, 1)::int * (12 - i));
  end loop;
  v_rem := (v_sum * 10) % 11;
  if v_rem = 10 then v_rem := 0; end if;
  if v_rem <> substr(v_d, 11, 1)::int then
    return false;
  end if;

  return true;
end;
$$;

-- Máscara LGPD para exibição na carteirinha do funcionário (***.456.789-**)
create or replace function public.mask_cpf(p_cpf text)
returns text
language sql
immutable
as $$
  select case
    when length(regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g')) = 11 then
      '***.' ||
      substr(regexp_replace(p_cpf, '\D', '', 'g'), 4, 3) || '.' ||
      substr(regexp_replace(p_cpf, '\D', '', 'g'), 7, 3) || '-**'
    else ''
  end;
$$;

-- Formatação completa de CPF para conferência interna do RH / Admin (123.456.789-01)
create or replace function public.format_cpf(p_cpf text)
returns text
language sql
immutable
as $$
  select case
    when length(regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g')) = 11 then
      substr(regexp_replace(p_cpf, '\D', '', 'g'), 1, 3) || '.' ||
      substr(regexp_replace(p_cpf, '\D', '', 'g'), 4, 3) || '.' ||
      substr(regexp_replace(p_cpf, '\D', '', 'g'), 7, 3) || '-' ||
      substr(regexp_replace(p_cpf, '\D', '', 'g'), 10, 2)
    else coalesce(p_cpf, '')
  end;
$$;

-- Gerador de código individual único de funcionário (NV-XXXXXX sem 0/O/1/I ambíguos)
create or replace function public.generate_unique_employee_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_try int := 0;
  i int;
begin
  loop
    v_try := v_try + 1;
    v_code := 'NV-';
    for i in 1..6 loop
      v_code := v_code || substr(v_chars, floor(random() * length(v_chars) + 1)::int, 1);
    end loop;
    if not exists (select 1 from public.corporate_members where upper(invite_code) = v_code) then
      return v_code;
    end if;
    if v_try > 30 then
      raise exception 'Não foi possível gerar credencial individual única.';
    end if;
  end loop;
end;
$$;

-- 3. Benefício corporativo do usuário (inclui nome nominal e CPF mascarado na carteirinha)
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

  select
    ca.id,
    ca.company_name,
    ca.current_period_end,
    ca.billing_mode,
    cm.employee_name,
    cm.employee_cpf,
    cm.department,
    'employee'::text as role_in_company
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
        'billing_mode', 'employee_discount',
        'employee_name', coalesce(v_row.employee_name, ''),
        'cpf_masked', public.mask_cpf(v_row.employee_cpf),
        'department', coalesce(v_row.department, '')
      );
    end if;
    return jsonb_build_object(
      'active', true,
      'discount', false,
      'company_id', v_row.id,
      'company_name', v_row.company_name,
      'current_period_end', v_row.current_period_end,
      'role', v_row.role_in_company,
      'billing_mode', 'company_pays',
      'employee_name', coalesce(v_row.employee_name, ''),
      'cpf_masked', public.mask_cpf(v_row.employee_cpf),
      'department', coalesce(v_row.department, '')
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

-- 4. Catálogo público empresarial: NUNCA lista nomes de empresas nem códigos!
create or replace function public.get_public_corporate_catalog()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s record;
  v_plans jsonb := '[]'::jsonb;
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

  return jsonb_build_object(
    'ok', true,
    'show_plans_on_site', coalesce(v_s.show_plans_on_site, false),
    'allow_employee_signup', coalesce(v_s.allow_employee_signup, false),
    'plans', v_plans,
    'companies', '[]'::jsonb
  );
end;
$$;

-- 5. Pré-validação de CPF + Código Individual antes de criar conta no primeiro acesso
create or replace function public.check_employee_invite(p_cpf text, p_invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_row record;
begin
  if not public.is_valid_cpf(v_cpf) then
    return jsonb_build_object('ok', false, 'error', 'CPF inválido. Digite os 11 números corretos do seu CPF.');
  end if;

  if length(v_code) < 5 then
    return jsonb_build_object('ok', false, 'error', 'Informe o código individual enviado pelo RH (ex.: NV-482910).');
  end if;

  select
    cm.id,
    cm.user_id,
    cm.status,
    cm.employee_name,
    cm.employee_cpf,
    cm.employee_email,
    cm.employee_phone,
    cm.department,
    ca.company_name,
    ca.status as company_status,
    ca.current_period_end,
    coalesce(ca.billing_mode, 'company_pays') as billing_mode
    into v_row
  from public.corporate_members cm
  join public.corporate_accounts ca on ca.id = cm.company_id
  where upper(cm.invite_code) = v_code
    and cm.status in ('pending', 'active')
  limit 1;

  if v_row.id is null then
    return jsonb_build_object('ok', false, 'error', 'Código individual não encontrado ou cancelado pelo RH.');
  end if;

  if coalesce(v_row.employee_cpf, '') <> v_cpf then
    return jsonb_build_object('ok', false, 'error', 'O CPF informado não confere com o colaborador cadastrado para este código.');
  end if;

  if v_row.company_status <> 'active' or (v_row.current_period_end is not null and v_row.current_period_end <= now()) then
    return jsonb_build_object('ok', false, 'error', 'O plano empresarial desta empresa não está ativo no momento.');
  end if;

  if v_row.status = 'active' and v_row.user_id is not null then
    return jsonb_build_object(
      'ok', false,
      'already_used', true,
      'error', 'Este código individual já foi ativado. Entre normalmente com seu e-mail e senha.'
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'member_id', v_row.id,
    'company_name', v_row.company_name,
    'employee_name', coalesce(v_row.employee_name, ''),
    'employee_email', coalesce(v_row.employee_email, ''),
    'employee_phone', coalesce(v_row.employee_phone, ''),
    'department', coalesce(v_row.department, ''),
    'billing_mode', v_row.billing_mode
  );
end;
$$;

-- 6. Ativação definitiva (queima o código individual de uso único e amarra ao user_id + CPF!)
create or replace function public.activate_employee_benefit(p_cpf text, p_invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_row record;
  v_other record;
  v_discount boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Entre ou crie sua conta para ativar seu benefício.');
  end if;

  if not public.is_valid_cpf(v_cpf) then
    return jsonb_build_object('ok', false, 'error', 'CPF inválido. Confira os 11 números digitados.');
  end if;

  if length(v_code) < 5 then
    return jsonb_build_object('ok', false, 'error', 'Informe o código individual enviado pelo RH.');
  end if;

  select
    cm.*,
    ca.company_name,
    ca.owner_user_id,
    ca.status as company_status,
    ca.current_period_end,
    coalesce(ca.billing_mode, 'company_pays') as billing_mode
    into v_row
  from public.corporate_members cm
  join public.corporate_accounts ca on ca.id = cm.company_id
  where upper(cm.invite_code) = v_code
    and cm.status in ('pending', 'active')
  for update of cm;

  if v_row.id is null then
    return jsonb_build_object('ok', false, 'error', 'Código individual inválido ou cancelado pelo RH.');
  end if;

  if coalesce(v_row.employee_cpf, '') <> v_cpf then
    return jsonb_build_object('ok', false, 'error', 'O CPF informado não confere com o titular deste código individual.');
  end if;

  if v_row.company_status <> 'active' or (v_row.current_period_end is not null and v_row.current_period_end <= now()) then
    return jsonb_build_object('ok', false, 'error', 'O plano empresarial desta empresa não está ativo no momento.');
  end if;

  if v_row.status = 'active' and v_row.user_id is not null then
    if v_row.user_id = v_uid then
      return jsonb_build_object(
        'ok', true,
        'company_id', v_row.company_id,
        'company_name', v_row.company_name,
        'employee_name', coalesce(v_row.employee_name, ''),
        'cpf_masked', public.mask_cpf(v_cpf),
        'discount', v_row.billing_mode = 'employee_discount',
        'message', 'Seu benefício empresarial já está ativo em ' || v_row.company_name || '!'
      );
    end if;
    return jsonb_build_object('ok', false, 'error', 'Este código individual é de uso único e já foi ativado pelo titular.');
  end if;

  -- Impede que a mesma conta ocupe duas vagas empresariais diferentes
  select cm.id, ca.company_name into v_other
  from public.corporate_members cm
  join public.corporate_accounts ca on ca.id = cm.company_id
  where cm.user_id = v_uid
    and cm.id <> v_row.id
    and cm.status in ('pending', 'active')
  limit 1;

  if v_other.id is not null then
    return jsonb_build_object('ok', false, 'error', 'Sua conta já possui vínculo ativo pela empresa ' || v_other.company_name || '.');
  end if;

  update public.corporate_members
  set user_id = v_uid,
      status = 'active',
      activated_at = coalesce(activated_at, now())
  where id = v_row.id;

  -- Sincroniza o nome completo nominal no perfil caso esteja vazio
  if coalesce(trim(v_row.employee_name), '') <> '' then
    update public.profiles
    set full_name = v_row.employee_name
    where id = v_uid and (full_name is null or trim(full_name) = '' or position('@' in full_name) > 0);
  end if;

  v_discount := v_row.billing_mode = 'employee_discount';

  if v_discount then
    return jsonb_build_object(
      'ok', true,
      'discount', true,
      'company_id', v_row.company_id,
      'company_name', v_row.company_name,
      'employee_name', coalesce(v_row.employee_name, ''),
      'cpf_masked', public.mask_cpf(v_cpf),
      'message', 'Convênio nominal confirmado por ' || v_row.company_name || '! Sua mensalidade tem 20% de desconto.'
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'discount', false,
    'company_id', v_row.company_id,
    'company_name', v_row.company_name,
    'employee_name', coalesce(v_row.employee_name, ''),
    'cpf_masked', public.mask_cpf(v_cpf),
    'message', 'Benefício corporativo ativado em seu CPF por ' || v_row.company_name || '! Seus cupons já estão liberados.'
  );
end;
$$;

-- Bloqueia definitivamente códigos antigos gerais da empresa
create or replace function public.join_company_with_code(p_company_id uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  return jsonb_build_object(
    'ok', false,
    'error', 'O acesso empresarial agora é individual e nominal. Valide seu CPF + Código Individual enviado pelo RH.'
  );
end;
$$;

-- 7. RH ou Admin: gerar novo código individual apenas para 1 funcionário pendente
create or replace function public.rotate_employee_invite_code(p_member_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_row record;
  v_new_code text;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'error', 'Não autenticado.'); end if;
  select exists (select 1 from public.user_roles where user_id = v_uid and role = 'admin') into v_is_admin;

  select cm.*, ca.owner_user_id
    into v_row
  from public.corporate_members cm
  join public.corporate_accounts ca on ca.id = cm.company_id
  where cm.id = p_member_id and cm.status in ('pending', 'active');

  if v_row.id is null then
    return jsonb_build_object('ok', false, 'error', 'Colaborador não encontrado.');
  end if;

  if v_row.owner_user_id <> v_uid and not v_is_admin then
    return jsonb_build_object('ok', false, 'error', 'Sem permissão para alterar este colaborador.');
  end if;

  if v_row.status = 'active' and v_row.user_id is not null then
    return jsonb_build_object('ok', false, 'error', 'Este colaborador já ativou a conta e não precisa mais de código de convite.');
  end if;

  v_new_code := public.generate_unique_employee_code();

  update public.corporate_members
  set invite_code = v_new_code,
      joined_code = v_new_code
  where id = p_member_id;

  return jsonb_build_object('ok', true, 'member_id', p_member_id, 'invite_code', v_new_code);
end;
$$;

-- 8. RH ou Admin: desligar funcionário ou cancelar convite pendente (libera vaga na hora e invalida código)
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
  where cm.id = p_member_id and cm.status in ('pending', 'active');

  if v_row.id is null then
    return jsonb_build_object('ok', false, 'error', 'Vínculo não encontrado ou já encerrado.');
  end if;

  if v_row.owner_user_id <> v_uid and not v_is_admin then
    return jsonb_build_object('ok', false, 'error', 'Sem permissão para remover funcionários desta empresa.');
  end if;

  update public.corporate_members
  set status = 'removed',
      invite_code = null,
      removed_at = now()
  where id = p_member_id;

  return jsonb_build_object('ok', true, 'member_id', p_member_id);
end;
$$;

-- 9. Painel do RH atualizado com CPF, código individual pendente e contagem exata de vagas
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
  v_active int := 0;
  v_pending int := 0;
  v_month int := 0;
  v_benefit jsonb := null;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'error', 'Não autenticado.'); end if;

  v_benefit := public.get_user_corporate_benefit(v_uid);

  select * into v_comp from public.corporate_accounts where owner_user_id = v_uid limit 1;
  if v_comp.id is null then
    return jsonb_build_object('ok', true, 'owned_company', null, 'employee_benefit', v_benefit);
  end if;

  select
    count(*)::int,
    count(*) filter (where status = 'active')::int,
    count(*) filter (where status = 'pending')::int
    into v_used, v_active, v_pending
  from public.corporate_members
  where company_id = v_comp.id and status in ('pending', 'active');

  select count(*)::int into v_month
  from public.corporate_members
  where company_id = v_comp.id
    and status = 'active'
    and coalesce(activated_at, created_at) >= date_trunc('month', now());

  select coalesce(jsonb_agg(jsonb_build_object(
    'member_id', cm.id,
    'user_id', cm.user_id,
    'status', cm.status,
    'full_name', coalesce(nullif(cm.employee_name, ''), pr.full_name, split_part(u.email, '@', 1), 'Funcionário'),
    'cpf', public.format_cpf(cm.employee_cpf),
    'cpf_masked', public.mask_cpf(cm.employee_cpf),
    'email', coalesce(nullif(cm.employee_email, ''), pr.email, u.email, ''),
    'phone', coalesce(nullif(cm.employee_phone, ''), pr.phone, ''),
    'department', coalesce(cm.department, ''),
    'invite_code', case when cm.status = 'pending' then cm.invite_code else null end,
    'created_at', cm.created_at,
    'activated_at', cm.activated_at
  ) order by case when cm.status = 'pending' then 0 else 1 end, cm.created_at desc), '[]'::jsonb)
    into v_employees
  from public.corporate_members cm
  left join public.profiles pr on pr.id = cm.user_id
  left join auth.users u on u.id = cm.user_id
  where cm.company_id = v_comp.id and cm.status in ('pending', 'active');

  return jsonb_build_object(
    'ok', true,
    'owned_company', jsonb_build_object(
      'id', v_comp.id,
      'company_name', v_comp.company_name,
      'plan_code', v_comp.plan_code,
      'max_seats', v_comp.max_seats,
      'seats_used', v_used,
      'active_count', v_active,
      'pending_count', v_pending,
      'activated_this_month', v_month,
      'status', v_comp.status,
      'billing_mode', coalesce(v_comp.billing_mode, 'company_pays'),
      'current_period_end', v_comp.current_period_end,
      'features', coalesce(v_comp.features, '{"can_manage_employees":true,"can_bulk_import":true,"can_view_plan":true}'::jsonb),
      'employees', v_employees
    ),
    'employee_benefit', v_benefit
  );
end;
$$;

-- 10. Visão Admin atualizada (sem código geral da empresa, exibindo CPF e status nominal de cada colaborador)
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
    'seats_used', (select count(*)::int from public.corporate_members cm where cm.company_id = ca.id and cm.status in ('pending', 'active')),
    'active_count', (select count(*)::int from public.corporate_members cm where cm.company_id = ca.id and cm.status = 'active'),
    'pending_count', (select count(*)::int from public.corporate_members cm where cm.company_id = ca.id and cm.status = 'pending'),
    'status', ca.status,
    'billing_mode', coalesce(ca.billing_mode, 'company_pays'),
    'current_period_end', ca.current_period_end,
    'features', coalesce(ca.features, '{"can_manage_employees":true,"can_bulk_import":true,"can_view_plan":true}'::jsonb),
    'created_at', ca.created_at,
    'employees', coalesce((
      select jsonb_agg(jsonb_build_object(
        'member_id', cm.id,
        'user_id', cm.user_id,
        'status', cm.status,
        'full_name', coalesce(nullif(cm.employee_name, ''), ep.full_name, split_part(eu.email, '@', 1), 'Funcionário'),
        'cpf', public.format_cpf(cm.employee_cpf),
        'email', coalesce(nullif(cm.employee_email, ''), ep.email, eu.email, ''),
        'department', coalesce(cm.department, ''),
        'invite_code', case when cm.status = 'pending' then cm.invite_code else null end,
        'created_at', cm.created_at,
        'activated_at', cm.activated_at
      ) order by case when cm.status = 'pending' then 0 else 1 end, cm.created_at desc)
      from public.corporate_members cm
      left join public.profiles ep on ep.id = cm.user_id
      left join auth.users eu on eu.id = cm.user_id
      where cm.company_id = ca.id and cm.status in ('pending', 'active')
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

grant execute on function public.is_valid_cpf(text) to anon, authenticated;
grant execute on function public.mask_cpf(text) to anon, authenticated;
grant execute on function public.format_cpf(text) to authenticated;
grant execute on function public.generate_unique_employee_code() to authenticated;
grant execute on function public.check_employee_invite(text, text) to anon, authenticated;
grant execute on function public.activate_employee_benefit(text, text) to authenticated;
grant execute on function public.rotate_employee_invite_code(uuid) to authenticated;
grant execute on function public.remove_company_employee(uuid) to authenticated;
grant execute on function public.get_my_corporate_dashboard() to authenticated;
grant execute on function public.get_admin_corporate_overview() to authenticated;
grant execute on function public.get_public_corporate_catalog() to anon, authenticated;
