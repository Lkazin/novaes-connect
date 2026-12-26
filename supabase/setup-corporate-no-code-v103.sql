-- =========================================================================
-- Novaes Connect — Acesso Empresarial SEM Código (Empresa + CPF + E-mail) (v103)
-- 100% ADITIVO: ZERO DROP TABLE, ZERO TRUNCATE, ZERO DELETE de clientes!
-- Mantém activate_employee_benefit intacta para compatibilidade com links antigos.
-- Projeto: dlwmieuyezqnwdqvajrb (imperiosite's Org -> novaesconnect)
-- =========================================================================

-- 1. Lista pública segura: retorna SOMENTE id e nome das empresas ativas (zero dados pessoais)
create or replace function public.list_active_company_names()
returns table (
  id uuid,
  company_name text
)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.company_name
  from public.corporate_accounts c
  where c.status = 'active'
    and (c.current_period_end is null or c.current_period_end > now())
  order by lower(c.company_name) asc;
$$;

grant execute on function public.list_active_company_names() to anon, authenticated;

-- 2. Verificação segura Empresa + CPF (NÃO vaza nome nem e-mail antes da confirmação!)
create or replace function public.check_employee_by_company_cpf(
  p_company_id uuid,
  p_cpf text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  v_comp_name text;
  v_found boolean := false;
  v_already_active boolean := false;
begin
  if p_company_id is null then
    return jsonb_build_object('ok', false, 'error', 'Selecione sua empresa na lista.');
  end if;
  if not public.is_valid_cpf(v_cpf) then
    return jsonb_build_object('ok', false, 'error', 'CPF inválido. Confira os 11 dígitos.');
  end if;

  select c.company_name into v_comp_name
  from public.corporate_accounts c
  where c.id = p_company_id
    and c.status = 'active'
    and (c.current_period_end is null or c.current_period_end > now())
  limit 1;

  if v_comp_name is null then
    return jsonb_build_object('ok', false, 'error', 'Empresa não encontrada ou com plano pausado.');
  end if;

  select exists (
    select 1 from public.corporate_members m
    where m.company_id = p_company_id
      and regexp_replace(coalesce(m.employee_cpf, ''), '\D', '', 'g') = v_cpf
      and m.status in ('pending', 'active')
  ) into v_found;

  if not v_found then
    return jsonb_build_object('ok', false, 'error', 'Não encontramos este CPF cadastrado por esta empresa. Peça ao RH para adicionar seu CPF e e-mail.');
  end if;

  select exists (
    select 1 from public.corporate_members m
    where m.company_id = p_company_id
      and regexp_replace(coalesce(m.employee_cpf, ''), '\D', '', 'g') = v_cpf
      and m.status = 'active'
      and m.user_id is not null
  ) into v_already_active;

  return jsonb_build_object(
    'ok', true,
    'company_name', v_comp_name,
    'already_active', v_already_active
  );
end;
$$;

grant execute on function public.check_employee_by_company_cpf(uuid, text) to anon, authenticated;

-- 3. Ativação antifraude SEM código: exige EMPRESA + CPF + E-MAIL EXATO cadastrado pelo RH!
create or replace function public.activate_employee_by_company_cpf(
  p_company_id uuid,
  p_cpf text,
  p_email text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  v_email text := lower(trim(coalesce(p_email, '')));
  v_auth_email text;
  v_comp record;
  v_mem record;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Faça login ou crie sua conta para ativar o benefício.');
  end if;

  if p_company_id is null then
    return jsonb_build_object('ok', false, 'error', 'Selecione sua empresa na lista.');
  end if;

  if not public.is_valid_cpf(v_cpf) then
    return jsonb_build_object('ok', false, 'error', 'CPF inválido. Confira os 11 dígitos.');
  end if;

  select lower(trim(coalesce(email, ''))) into v_auth_email from auth.users where id = v_uid;
  if v_email = '' then v_email := v_auth_email; end if;

  if v_email <> v_auth_email then
    return jsonb_build_object('ok', false, 'error', 'O e-mail informado precisa ser o mesmo da conta conectada.');
  end if;

  select id, company_name, status, current_period_end
    into v_comp
  from public.corporate_accounts
  where id = p_company_id
  limit 1;

  if v_comp.id is null or v_comp.status <> 'active' or (v_comp.current_period_end is not null and v_comp.current_period_end <= now()) then
    return jsonb_build_object('ok', false, 'error', 'O plano desta empresa não está ativo no momento.');
  end if;

  -- Trava dupla antifraude: Empresa + CPF + E-mail EXATO cadastrado pelo RH!
  select *
    into v_mem
  from public.corporate_members
  where company_id = p_company_id
    and regexp_replace(coalesce(employee_cpf, ''), '\D', '', 'g') = v_cpf
    and lower(trim(coalesce(employee_email, ''))) = v_email
    and status in ('pending', 'active')
  limit 1;

  if v_mem.id is null then
    return jsonb_build_object('ok', false, 'error', 'Não encontramos este CPF e e-mail juntos nesta empresa. Confira com o RH se seu cadastro está correto.');
  end if;

  if v_mem.user_id is not null and v_mem.user_id <> v_uid then
    return jsonb_build_object('ok', false, 'error', 'Este CPF já foi ativado em outra conta.');
  end if;

  update public.corporate_members
  set user_id = v_uid,
      status = 'active',
      activated_at = coalesce(activated_at, now())
  where id = v_mem.id;

  return jsonb_build_object(
    'ok', true,
    'company_id', v_comp.id,
    'company_name', v_comp.company_name,
    'cpf_masked', public.mask_cpf(v_cpf),
    'message', 'Benefício empresarial ativado com sucesso!'
  );
end;
$$;

grant execute on function public.activate_employee_by_company_cpf(uuid, text, text) to authenticated;

-- 4. Garante que, quando desligado (status = 'removed'), o benefício cai imediatamente
--    (a conta pessoal volta a gratuita para poder assinar individualmente se quiser — Opção A).
create or replace function public.check_my_corporate_status()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_build_object(
        'active', true,
        'company_id', c.id,
        'company_name', c.company_name,
        'cpf_masked', public.mask_cpf(m.employee_cpf),
        'current_period_end', c.current_period_end
      )
      from public.corporate_members m
      join public.corporate_accounts c on c.id = m.company_id
      where m.user_id = auth.uid()
        and m.status = 'active'
        and c.status = 'active'
        and (c.current_period_end is null or c.current_period_end > now())
      limit 1
    ),
    jsonb_build_object('active', false)
  );
$$;

grant execute on function public.check_my_corporate_status() to authenticated;
