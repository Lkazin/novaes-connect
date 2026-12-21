-- Novaes Connect — Sistema Real de Indicação de Amigos (antifraude + editável pelo Admin)
-- Execute no SQL Editor do projeto dlwmieuyezqnwdqvajrb

-- 1. Configurações globais editáveis pelo Admin
create table if not exists public.referral_settings (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default true,
  goal_count integer not null default 8 check (goal_count between 1 and 50),
  reward_days integer not null default 30 check (reward_days between 1 and 365),
  reward_label text not null default '1 mês grátis',
  updated_at timestamptz not null default now()
);

insert into public.referral_settings (id, enabled, goal_count, reward_days, reward_label)
values (1, true, 8, 30, '1 mês grátis')
on conflict (id) do nothing;

-- 2. Código exclusivo e único por usuário
create table if not exists public.referral_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);

-- 3. Registros de indicação (antifraude no próprio banco)
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_user_id uuid not null references auth.users(id) on delete cascade,
  referred_user_id uuid not null unique references auth.users(id) on delete cascade,
  code text not null,
  status text not null default 'pending' check (status in ('pending', 'qualified', 'cancelled')),
  created_at timestamptz not null default now(),
  qualified_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint referrals_no_self check (referrer_user_id <> referred_user_id)
);

create index if not exists idx_referrals_referrer on public.referrals (referrer_user_id, status);
create index if not exists idx_referrals_created on public.referrals (created_at desc);

alter table public.referral_settings enable row level security;
alter table public.referral_codes enable row level security;
alter table public.referrals enable row level security;

drop policy if exists "ref_settings_read_all" on public.referral_settings;
create policy "ref_settings_read_all"
  on public.referral_settings for select
  using (true);

drop policy if exists "ref_codes_read_own" on public.referral_codes;
create policy "ref_codes_read_own"
  on public.referral_codes for select
  using (auth.uid() = user_id);

drop policy if exists "referrals_read_own" on public.referrals;
create policy "referrals_read_own"
  on public.referrals for select
  using (auth.uid() = referrer_user_id or auth.uid() = referred_user_id);

-- 4. Helper: garante código único NC-XXXXXX para um usuário
create or replace function public.ensure_referral_code(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_try int := 0;
begin
  select code into v_code from public.referral_codes where user_id = p_user_id;
  if v_code is not null then
    return v_code;
  end if;

  loop
    v_try := v_try + 1;
    v_code := 'NC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    begin
      insert into public.referral_codes (user_id, code) values (p_user_id, v_code);
      return v_code;
    exception when unique_violation then
      select code into v_code from public.referral_codes where user_id = p_user_id;
      if v_code is not null then return v_code; end if;
      if v_try > 15 then raise exception 'Não foi possível gerar código único.'; end if;
    end;
  end loop;
end;
$$;

-- 5. Pública: ler regras atuais do programa
create or replace function public.get_referral_settings()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'enabled', enabled,
    'goal_count', goal_count,
    'reward_days', reward_days,
    'reward_label', reward_label,
    'updated_at', updated_at
  )
  from public.referral_settings
  where id = 1;
$$;

-- 6. Cliente logado: dashboard completo da própria indicação
create or replace function public.get_my_referral_dashboard()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_settings record;
  v_qualified int := 0;
  v_pending int := 0;
  v_applied record;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Não autenticado.');
  end if;

  v_code := public.ensure_referral_code(v_uid);
  select * into v_settings from public.referral_settings where id = 1;

  select
    count(*) filter (where status = 'qualified'),
    count(*) filter (where status = 'pending')
  into v_qualified, v_pending
  from public.referrals
  where referrer_user_id = v_uid;

  select code, status, created_at into v_applied
  from public.referrals
  where referred_user_id = v_uid
  limit 1;

  return jsonb_build_object(
    'ok', true,
    'code', v_code,
    'enabled', coalesce(v_settings.enabled, true),
    'goal_count', coalesce(v_settings.goal_count, 8),
    'reward_days', coalesce(v_settings.reward_days, 30),
    'reward_label', coalesce(v_settings.reward_label, '1 mês grátis'),
    'qualified_count', v_qualified,
    'pending_count', v_pending,
    'earned_rewards', floor(v_qualified::numeric / greatest(1, coalesce(v_settings.goal_count, 8)))::int,
    'applied_code', case when v_applied.code is not null then jsonb_build_object('code', v_applied.code, 'status', v_applied.status, 'created_at', v_applied.created_at) else null end
  );
end;
$$;

-- 7. Cliente logado: ativar código de um amigo (com travas antifraude)
create or replace function public.apply_referral_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := upper(trim(coalesce(p_code, '')));
  v_settings record;
  v_owner uuid;
  v_already uuid;
  v_is_active boolean := false;
  v_status text := 'pending';
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Faça login para ativar um código de indicação.');
  end if;

  if length(v_clean) < 4 then
    return jsonb_build_object('ok', false, 'error', 'Digite um código válido (ex.: NC-AB12CD).');
  end if;

  select * into v_settings from public.referral_settings where id = 1;
  if not coalesce(v_settings.enabled, true) then
    return jsonb_build_object('ok', false, 'error', 'O programa de indicações está temporariamente pausado.');
  end if;

  -- Verifica se esta pessoa já usou algum código antes
  select id into v_already from public.referrals where referred_user_id = v_uid limit 1;
  if v_already is not null then
    return jsonb_build_object('ok', false, 'error', 'Sua conta já ativou um código de indicação anteriormente.');
  end if;

  -- Procura dono do código
  select user_id into v_owner from public.referral_codes where upper(code) = v_clean limit 1;
  if v_owner is null then
    return jsonb_build_object('ok', false, 'error', 'Código de indicação não encontrado. Confira as letras e tente novamente.');
  end if;

  -- Bloqueia autoindicação
  if v_owner = v_uid then
    return jsonb_build_object('ok', false, 'error', 'Você não pode usar o seu próprio código de indicação.');
  end if;

  -- Se o indicado já possui assinatura paga ativa, já qualifica na hora
  select exists (
    select 1 from public.subscriptions
    where user_id = v_uid
      and status = 'active'
      and (current_period_end is null or current_period_end > now())
  ) into v_is_active;

  if v_is_active then
    v_status := 'qualified';
  end if;

  insert into public.referrals (referrer_user_id, referred_user_id, code, status, qualified_at)
  values (v_owner, v_uid, v_clean, v_status, case when v_is_active then now() else null end);

  return jsonb_build_object(
    'ok', true,
    'code', v_clean,
    'status', v_status,
    'message', case when v_is_active
      then 'Código ativado e confirmado!'
      else 'Código ativado! Ele será contabilizado para seu amigo assim que sua assinatura for confirmada.'
    end
  );
end;
$$;

-- 8. Trigger automático: quando uma assinatura fica 'active', qualifica indicação pendente!
create or replace function public.trg_qualify_referral_on_active_sub()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'active' then
    update public.referrals
    set status = 'qualified',
        qualified_at = coalesce(qualified_at, now()),
        updated_at = now()
    where referred_user_id = new.user_id
      and status = 'pending';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sub_qualify_referral on public.subscriptions;
create trigger trg_sub_qualify_referral
  after insert or update of status on public.subscriptions
  for each row
  execute function public.trg_qualify_referral_on_active_sub();

-- 9. Admin: visão geral + edição de regras + alteração manual de status
create or replace function public.get_admin_referrals_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_settings jsonb;
  v_items jsonb;
begin
  select exists (select 1 from public.user_roles where user_id = v_uid and role = 'admin') into v_is_admin;
  if not v_is_admin then
    return jsonb_build_object('ok', false, 'error', 'Acesso restrito ao Admin.');
  end if;

  select jsonb_build_object(
    'enabled', enabled,
    'goal_count', goal_count,
    'reward_days', reward_days,
    'reward_label', reward_label,
    'updated_at', updated_at
  ) into v_settings
  from public.referral_settings where id = 1;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_items
  from (
    select
      r.id,
      r.code,
      r.status,
      r.created_at,
      r.qualified_at,
      coalesce(pr.full_name, u_ref.email, 'Associado') as referrer_name,
      coalesce(u_ref.email, '') as referrer_email,
      coalesce(pd.full_name, u_red.email, 'Indicado') as referred_name,
      coalesce(u_red.email, '') as referred_email
    from public.referrals r
    left join public.profiles pr on pr.id = r.referrer_user_id
    left join auth.users u_ref on u_ref.id = r.referrer_user_id
    left join public.profiles pd on pd.id = r.referred_user_id
    left join auth.users u_red on u_red.id = r.referred_user_id
    order by r.created_at desc
    limit 100
  ) t;

  return jsonb_build_object(
    'ok', true,
    'settings', v_settings,
    'items', v_items
  );
end;
$$;

create or replace function public.admin_update_referral_settings(
  p_enabled boolean,
  p_goal_count integer,
  p_reward_days integer,
  p_reward_label text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean;
begin
  select exists (select 1 from public.user_roles where user_id = v_uid and role = 'admin') into v_is_admin;
  if not v_is_admin then
    return jsonb_build_object('ok', false, 'error', 'Acesso restrito ao Admin.');
  end if;

  update public.referral_settings
  set enabled = coalesce(p_enabled, true),
      goal_count = greatest(1, least(50, coalesce(p_goal_count, 8))),
      reward_days = greatest(1, least(365, coalesce(p_reward_days, 30))),
      reward_label = coalesce(nullif(trim(p_reward_label), ''), '1 mês grátis'),
      updated_at = now()
  where id = 1;

  return public.get_referral_settings() || jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_update_referral_status(p_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean;
begin
  select exists (select 1 from public.user_roles where user_id = v_uid and role = 'admin') into v_is_admin;
  if not v_is_admin then
    return jsonb_build_object('ok', false, 'error', 'Acesso restrito ao Admin.');
  end if;

  if p_status not in ('pending', 'qualified', 'cancelled') then
    return jsonb_build_object('ok', false, 'error', 'Status inválido.');
  end if;

  update public.referrals
  set status = p_status,
      qualified_at = case when p_status = 'qualified' then coalesce(qualified_at, now()) else qualified_at end,
      updated_at = now()
  where id = p_id;

  return jsonb_build_object('ok', true, 'id', p_id, 'status', p_status);
end;
$$;

grant execute on function public.get_referral_settings() to anon, authenticated;
grant execute on function public.get_my_referral_dashboard() to authenticated;
grant execute on function public.apply_referral_code(text) to authenticated;
grant execute on function public.get_admin_referrals_overview() to authenticated;
grant execute on function public.admin_update_referral_settings(boolean, integer, integer, text) to authenticated;
grant execute on function public.admin_update_referral_status(uuid, text) to authenticated;
