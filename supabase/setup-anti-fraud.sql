-- ============================================================
-- NOVAES CONNECT — Proteção Antifraude (1º Cupom Grátis / 1º Mês Promo)
-- Bloqueia contas duplicadas por WhatsApp, truques de Gmail (+ / .) e aparelho
-- Sem exigir CPF!
-- Rode no SQL Editor do projeto dlwmieuyezqnwdqvajrb
-- ============================================================

-- 1. Normalização de telefone (somente dígitos, sem DDI 55 duplicado)
create or replace function public.normalize_phone(raw text)
returns text language plpgsql immutable
set search_path = public
as $$
declare
  d text := regexp_replace(coalesce(raw, ''), '\D', '', 'g');
begin
  if length(d) in (12, 13) and left(d, 2) = '55' then
    d := substr(d, 3);
  end if;
  return nullif(d, '');
end;
$$;

-- 2. Normalização de e-mail (mata joao+1@gmail.com e j.o.a.o@gmail.com)
create or replace function public.normalize_email_key(raw text)
returns text language plpgsql immutable
set search_path = public
as $$
declare
  clean text := lower(trim(coalesce(raw, '')));
  local_part text;
  domain_part text;
begin
  if clean = '' or position('@' in clean) = 0 then return null; end if;
  local_part := split_part(clean, '@', 1);
  domain_part := split_part(clean, '@', 2);
  -- Remove sufixo +tag em qualquer provedor
  local_part := split_part(local_part, '+', 1);
  -- Remove pontos no Gmail / Googlemail (ignoram pontos na caixa)
  if domain_part in ('gmail.com', 'googlemail.com') then
    local_part := replace(local_part, '.', '');
    domain_part := 'gmail.com';
  end if;
  return local_part || '@' || domain_part;
end;
$$;

-- 3. Colunas normalizadas em public.profiles
alter table public.profiles
  add column if not exists phone_normalized text,
  add column if not exists email_key text,
  add column if not exists device_id text;

-- Preenche registros existentes
update public.profiles
set
  phone_normalized = public.normalize_phone(phone),
  email_key = public.normalize_email_key(email)
where phone_normalized is null or email_key is null;

-- Atualiza trigger handle_new_user para gravar sempre os campos normalizados
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email, phone, phone_normalized, email_key, city, neighborhood)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    new.email,
    nullif(trim(new.raw_user_meta_data->>'phone'), ''),
    public.normalize_phone(new.raw_user_meta_data->>'phone'),
    public.normalize_email_key(new.email),
    nullif(trim(new.raw_user_meta_data->>'city'), ''),
    nullif(trim(new.raw_user_meta_data->>'neighborhood'), '')
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    phone = coalesce(excluded.phone, public.profiles.phone),
    phone_normalized = coalesce(excluded.phone_normalized, public.profiles.phone_normalized),
    email_key = coalesce(excluded.email_key, public.profiles.email_key),
    city = coalesce(excluded.city, public.profiles.city),
    neighborhood = coalesce(excluded.neighborhood, public.profiles.neighborhood);

  insert into public.user_roles (user_id, role)
  values (new.id, 'consumer')
  on conflict do nothing;

  return new;
end;
$$;

-- 4. Registro único de quem já usou o 1º cupom grátis / 1º mês promocional
create table if not exists public.free_coupon_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  email_key text not null unique,
  phone_normalized text not null unique,
  device_id text,
  claimed_at timestamptz not null default now()
);
create index if not exists idx_free_claims_device on public.free_coupon_claims (device_id);

alter table public.free_coupon_claims enable row level security;

drop policy if exists "claims_own_or_admin_select" on public.free_coupon_claims;
create policy "claims_own_or_admin_select"
  on public.free_coupon_claims for select
  using (user_id = auth.uid() or public.has_role('admin'));

-- 5. Função segura de verificação no servidor (chamada antes de liberar o 1º cupom grátis)
create or replace function public.check_free_coupon_eligibility(target_phone text, target_device text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  u_email text;
  e_key text;
  p_norm text := public.normalize_phone(target_phone);
begin
  if uid is null then
    return jsonb_build_object('eligible', false, 'reason', 'Faça login para verificar seu benefício.');
  end if;
  select email into u_email from auth.users where id = uid;
  e_key := public.normalize_email_key(u_email);

  if p_norm is null or length(p_norm) < 10 then
    return jsonb_build_object('eligible', false, 'reason', 'Informe um WhatsApp válido com DDD.');
  end if;

  if exists (select 1 from public.free_coupon_claims where email_key = e_key) then
    return jsonb_build_object('eligible', false, 'reason', 'Este e-mail já utilizou o benefício de boas-vindas.');
  end if;

  if exists (select 1 from public.free_coupon_claims where phone_normalized = p_norm) then
    return jsonb_build_object('eligible', false, 'reason', 'Este WhatsApp já utilizou o benefício de boas-vindas em outra conta.');
  end if;

  if target_device is not null and target_device <> '' and exists (
    select 1 from public.free_coupon_claims where device_id = target_device
  ) then
    return jsonb_build_object('eligible', false, 'reason', 'Este aparelho já utilizou o benefício de boas-vindas.');
  end if;

  return jsonb_build_object('eligible', true, 'reason', 'Liberado! 1º cupom grátis disponível.');
end;
$$;
grant execute on function public.check_free_coupon_eligibility(text, text) to authenticated;

-- 6. Opcional: coluna de 1º mês promocional em platform_settings (ex.: 490 = R$ 4,90)
alter table public.platform_settings
  add column if not exists first_month_promo_cents integer not null default 0;
