-- Plano anual com 1 mês grátis e regra de cupons do clube.
-- 8 cupons por mês, 1 cupom por loja por mês, oferta de primeira compra uma vez só.

alter table public.platform_settings
  add column if not exists monthly_coupon_cap integer not null default 8,
  add column if not exists store_monthly_limit integer not null default 1;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'platform_settings_monthly_coupon_cap_check'
      and conrelid = 'public.platform_settings'::regclass
  ) then
    alter table public.platform_settings
      add constraint platform_settings_monthly_coupon_cap_check
      check (monthly_coupon_cap between 1 and 60);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'platform_settings_store_monthly_limit_check'
      and conrelid = 'public.platform_settings'::regclass
  ) then
    alter table public.platform_settings
      add constraint platform_settings_store_monthly_limit_check
      check (store_monthly_limit between 1 and 8);
  end if;
end $$;

update public.platform_settings
set monthly_coupon_cap = coalesce(monthly_coupon_cap, 8),
    store_monthly_limit = coalesce(store_monthly_limit, 1)
where id = 1;

update public.plans
set price_cents = 15290
where code = 'individual_annual';

alter table public.offers
  alter column usage_limit set default 'monthly';

update public.offers
set usage_limit = 'monthly'
where usage_limit in ('daily', 'weekly');

create index if not exists idx_live_redemptions_user_store_month
  on public.live_redemptions (user_id, store_name, created_at desc);

create or replace function public.club_month_start()
returns timestamptz
language sql
stable
set search_path = public
as $$
  select (date_trunc('month', timezone('America/Sao_Paulo', now())) at time zone 'America/Sao_Paulo');
$$;

create or replace function public.normalize_offer_usage_limit(p_usage_limit text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when lower(coalesce(p_usage_limit, '')) = 'once' then 'once'
    else 'monthly'
  end;
$$;

create or replace function public.coupon_block_reason(
  p_user_id uuid,
  p_store_name text,
  p_offer_slug text,
  p_usage_limit text,
  p_is_subscriber boolean
)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cap integer := 8;
  v_store_limit integer := 1;
  v_month_start timestamptz := public.club_month_start();
  v_used integer := 0;
  v_store_used integer := 0;
  v_limit text := public.normalize_offer_usage_limit(p_usage_limit);
begin
  if p_user_id is null then
    return 'Entre na sua conta para usar cupons.';
  end if;

  select coalesce(monthly_coupon_cap, 8), coalesce(store_monthly_limit, 1)
    into v_cap, v_store_limit
  from public.platform_settings
  where id = 1;

  if v_limit = 'once' then
    if exists (
      select 1 from public.live_redemptions
      where user_id = p_user_id and offer_slug = p_offer_slug
    ) then
      return 'Esta oferta de primeira compra já foi usada nesta conta.';
    end if;
  else
    if exists (
      select 1 from public.live_redemptions
      where user_id = p_user_id
        and offer_slug = p_offer_slug
        and created_at >= v_month_start
    ) then
      return 'Você já usou esta oferta neste mês.';
    end if;
  end if;

  if coalesce(p_is_subscriber, false) then
    select count(*) into v_used
    from public.live_redemptions
    where user_id = p_user_id
      and created_at >= v_month_start;

    if v_used >= v_cap then
      return 'Você já usou os ' || v_cap || ' cupons deste mês. O saldo volta no dia 1.';
    end if;

    select count(*) into v_store_used
    from public.live_redemptions
    where user_id = p_user_id
      and store_name = p_store_name
      and created_at >= v_month_start;

    if v_store_used >= v_store_limit then
      return 'Você já usou o cupom desta loja neste mês. No próximo mês ela libera de novo.';
    end if;
  end if;

  return null;
end;
$$;

create or replace function public.get_my_coupon_allowance()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_has_sub boolean := false;
  v_cap integer := 8;
  v_store_limit integer := 1;
  v_month_start timestamptz := public.club_month_start();
  v_used integer := 0;
  v_stores jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'auth_required');
  end if;

  select (
    exists (
      select 1 from public.subscriptions
      where user_id = v_uid and status = 'active'
        and (current_period_end is null or current_period_end > now())
    )
    or public.get_user_corporate_benefit(v_uid) is not null
  ) into v_has_sub;

  select coalesce(monthly_coupon_cap, 8), coalesce(store_monthly_limit, 1)
    into v_cap, v_store_limit
  from public.platform_settings
  where id = 1;

  select count(*) into v_used
  from public.live_redemptions
  where user_id = v_uid
    and created_at >= v_month_start;

  select coalesce(jsonb_agg(store_name order by store_name), '[]'::jsonb)
    into v_stores
  from (
    select distinct store_name
    from public.live_redemptions
    where user_id = v_uid
      and created_at >= v_month_start
  ) s;

  return jsonb_build_object(
    'ok', true,
    'subscriber', v_has_sub,
    'used', v_used,
    'cap', v_cap,
    'remaining', greatest(0, v_cap - v_used),
    'store_monthly_limit', v_store_limit,
    'used_stores', v_stores,
    'month_start', v_month_start
  );
end;
$$;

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
  v_clean_limit text := public.normalize_offer_usage_limit(p_usage_limit);
  v_block text;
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

  select email into v_email from auth.users where id = v_uid;
  v_email_key := public.normalize_email_key(v_email);
  select phone_normalized into v_phone_norm from public.profiles where id = v_uid;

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

  v_block := public.coupon_block_reason(v_uid, p_store_name, p_offer_slug, v_clean_limit, v_has_sub);
  if v_block is not null then
    return jsonb_build_object('ok', false, 'reason', 'limit_reached', 'message', v_block);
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

create or replace function public.redeem_live_qr(p_code text, p_original_cents integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_is_biz boolean := false;
  v_clean text := regexp_replace(coalesce(p_code, ''), '\D', '', 'g');
  v_tok public.live_qr_tokens%rowtype;
  v_discount_cents integer;
  v_final_cents integer;
  v_red_id uuid;
  v_cust_email text;
  v_email_key text;
  v_phone_norm text;
  v_biz_email text;
  v_first_name text := 'Associado';
  v_has_sub boolean := false;
  v_block text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'Faça login no portal Business.');
  end if;
  select public.has_role('admin'), public.has_role('business') into v_is_admin, v_is_biz;
  if not v_is_admin and not v_is_biz then
    return jsonb_build_object('ok', false, 'message', 'Sem permissão para validar cupons.');
  end if;
  if p_original_cents is null or p_original_cents <= 0 or p_original_cents > 100000000 then
    return jsonb_build_object('ok', false, 'message', 'Informe um valor original de compra válido.');
  end if;

  select * into v_tok
  from public.live_qr_tokens
  where numeric_code = v_clean
  order by created_at desc
  limit 1
  for update;

  if not found then return jsonb_build_object('ok', false, 'message', 'Código não encontrado.'); end if;
  if v_tok.used_at is not null then return jsonb_build_object('ok', false, 'message', 'Este código já foi utilizado.'); end if;
  if v_tok.cancelled_at is not null then return jsonb_build_object('ok', false, 'message', 'Este código foi cancelado.'); end if;
  if v_tok.expires_at <= now() then return jsonb_build_object('ok', false, 'message', 'Código expirado.'); end if;

  if not v_is_admin then
    if not exists (
      select 1 from public.business_account_links
      where user_id = v_uid and active = true and coalesce(store_name, '') <> '' and store_name = v_tok.store_name
    ) then
      return jsonb_build_object('ok', false, 'message', 'Esta conta precisa estar vinculada à loja para validar cupons.');
    end if;
  end if;

  select (
    exists (
      select 1 from public.subscriptions
      where user_id = v_tok.user_id and status = 'active'
        and (current_period_end is null or current_period_end > now())
    )
    or public.get_user_corporate_benefit(v_tok.user_id) is not null
  ) into v_has_sub;

  v_block := public.coupon_block_reason(
    v_tok.user_id, v_tok.store_name, v_tok.offer_slug, v_tok.usage_limit, v_has_sub
  );
  if v_block is not null then
    return jsonb_build_object('ok', false, 'message', v_block);
  end if;

  v_discount_cents := round((p_original_cents::numeric * v_tok.discount_pct) / 100.0)::integer;
  v_final_cents := greatest(0, p_original_cents - v_discount_cents);

  update public.live_qr_tokens
  set used_at = now(), used_by = v_uid
  where id = v_tok.id;

  insert into public.live_redemptions (
    qr_token_id, user_id, store_name, offer_slug, offer_title,
    discount_pct, validated_by, original_cents, discount_cents, final_cents, used_free_coupon
  ) values (
    v_tok.id, v_tok.user_id, v_tok.store_name, v_tok.offer_slug, v_tok.offer_title,
    v_tok.discount_pct, v_uid, p_original_cents, v_discount_cents, v_final_cents, v_tok.used_free_coupon
  ) returning id into v_red_id;

  if v_tok.used_free_coupon then
    select email into v_cust_email from auth.users where id = v_tok.user_id;
    v_email_key := coalesce(public.normalize_email_key(v_cust_email), 'uid:' || v_tok.user_id::text);
    select coalesce(phone_normalized, 'uid:' || v_tok.user_id::text) into v_phone_norm
    from public.profiles where id = v_tok.user_id;
    if v_phone_norm is null then v_phone_norm := 'uid:' || v_tok.user_id::text; end if;

    insert into public.free_coupon_claims (user_id, email_key, phone_normalized, device_id)
    values (v_tok.user_id, v_email_key, v_phone_norm, nullif(v_tok.device_id, ''))
    on conflict do nothing;
  end if;

  select email into v_biz_email from auth.users where id = v_uid;
  select coalesce(nullif(split_part(trim(full_name), ' ', 1), ''), 'Associado')
    into v_first_name
  from public.profiles where id = v_tok.user_id;

  insert into public.audit_logs (actor_id, actor_email, actor_role, event, target_type, target_id, metadata)
  values (v_uid, coalesce(v_biz_email, ''), case when v_is_admin then 'admin' else 'business' end,
    'coupon_redeemed', 'live_redemption', v_red_id::text,
    jsonb_build_object('store_name', v_tok.store_name, 'discount_pct', v_tok.discount_pct,
      'original_cents', p_original_cents, 'discount_cents', v_discount_cents, 'free', v_tok.used_free_coupon));

  return jsonb_build_object(
    'ok', true,
    'redemption_id', v_red_id,
    'member_first_name', v_first_name,
    'store_name', v_tok.store_name,
    'offer_title', v_tok.offer_title,
    'discount_pct', v_tok.discount_pct,
    'original_cents', p_original_cents,
    'discount_cents', v_discount_cents,
    'final_cents', v_final_cents,
    'used_free_coupon', v_tok.used_free_coupon
  );
end;
$$;

revoke all on function public.club_month_start() from public;
revoke all on function public.normalize_offer_usage_limit(text) from public;
revoke all on function public.coupon_block_reason(uuid, text, text, text, boolean) from public;
revoke all on function public.get_my_coupon_allowance() from public;
revoke all on function public.generate_live_qr(text, text, text, integer, text, text) from public, anon;
revoke all on function public.redeem_live_qr(text, integer) from public, anon;
revoke execute on function public.club_month_start() from anon, authenticated;
revoke execute on function public.normalize_offer_usage_limit(text) from anon, authenticated;
revoke execute on function public.coupon_block_reason(uuid, text, text, text, boolean) from anon, authenticated;
revoke execute on function public.get_my_coupon_allowance() from anon;

grant execute on function public.get_my_coupon_allowance() to authenticated;
grant execute on function public.generate_live_qr(text, text, text, integer, text, text) to authenticated;
grant execute on function public.redeem_live_qr(text, integer) to authenticated;
