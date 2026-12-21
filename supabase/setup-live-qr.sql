-- =========================================================================
-- Novaes Connect — Sistema REAL de QR Code, Validação e Economia
-- Compatível com lojas demonstrativas (catalog.js) e pronto para lojas reais.
-- Execute no SQL Editor do projeto dlwmieuyezqnwdqvajrb.
-- =========================================================================

-- 1. Ajusta TTL padrão do QR para 120 segundos (2 minutos) caso ainda esteja em 60
update public.platform_settings set qr_ttl_seconds = 120 where id = 1 and qr_ttl_seconds = 60;

-- 2. Tokens de QR Code reais, temporários e de uso único (sem dados pessoais no código!)
create table if not exists public.live_qr_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  numeric_code text not null,
  store_name text not null,
  offer_slug text not null,
  offer_title text not null,
  discount_pct integer not null check (discount_pct between 1 and 90),
  usage_limit text not null default 'once' check (usage_limit in ('once','daily','weekly','monthly','unlimited')),
  used_free_coupon boolean not null default false,
  device_id text default '',
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references auth.users(id) on delete set null,
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_live_qr_code on public.live_qr_tokens(numeric_code, expires_at desc);
create index if not exists idx_live_qr_user on public.live_qr_tokens(user_id, created_at desc);

alter table public.live_qr_tokens enable row level security;

drop policy if exists "live_qr_own_or_admin_select" on public.live_qr_tokens;
create policy "live_qr_own_or_admin_select" on public.live_qr_tokens
  for select to authenticated
  using (user_id = auth.uid() or public.has_role('admin'));

-- 3. Compras / resgates realmente validados pelo lojista
create table if not exists public.live_redemptions (
  id uuid primary key default gen_random_uuid(),
  qr_token_id uuid not null unique references public.live_qr_tokens(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  store_name text not null,
  offer_slug text not null,
  offer_title text not null,
  discount_pct integer not null,
  validated_by uuid references auth.users(id) on delete set null,
  original_cents integer not null check (original_cents > 0),
  discount_cents integer not null check (discount_cents >= 0),
  final_cents integer not null check (final_cents >= 0),
  used_free_coupon boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_live_redemptions_user on public.live_redemptions(user_id, created_at desc);
create index if not exists idx_live_redemptions_store on public.live_redemptions(store_name, created_at desc);

alter table public.live_redemptions enable row level security;

drop policy if exists "live_redemptions_select" on public.live_redemptions;
create policy "live_redemptions_select" on public.live_redemptions
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.has_role('admin')
    or (
      public.has_role('business')
      and exists (
        select 1 from public.business_account_links bal
        where bal.user_id = auth.uid() and bal.store_name = live_redemptions.store_name and bal.active = true
      )
    )
  );

-- 4. RPC: Gerar QR Code seguro no servidor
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

  -- Verifica assinatura paga ativa
  select exists (
    select 1 from public.subscriptions
    where user_id = v_uid and status = 'active'
      and (current_period_end is null or current_period_end > now())
  ) into v_has_sub;

  select coalesce(free_coupons_limit, 1), greatest(30, least(900, coalesce(qr_ttl_seconds, 120)))
    into v_free_limit, v_ttl
  from public.platform_settings where id = 1;

  if not v_has_sub then
    if v_free_limit <= 0 then
      return jsonb_build_object('ok', false, 'reason', 'subscription_required', 'message', 'Ative sua assinatura para gerar cupons.');
    end if;

    -- Antifraude: checa e-mail normalizado, telefone normalizado, user_id e aparelho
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

  -- Verifica limite de uso da oferta para este cliente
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

  -- Cancela códigos ativos anteriores do mesmo usuário para evitar acúmulo
  update public.live_qr_tokens
  set cancelled_at = now()
  where user_id = v_uid and used_at is null and cancelled_at is null and expires_at > now();

  -- Gera código numérico único de 6 dígitos (evita colisão entre tokens ativos)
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

  -- Grava auditoria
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
grant execute on function public.generate_live_qr(text, text, text, integer, text, text) to authenticated;

-- 5. RPC: Status em tempo real do QR (consumidor consulta se o lojista já confirmou)
create or replace function public.get_live_qr_status(p_token_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tok public.live_qr_tokens%rowtype;
  v_red public.live_redemptions%rowtype;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'status', 'unauthenticated'); end if;
  select * into v_tok from public.live_qr_tokens where id = p_token_id and user_id = v_uid;
  if not found then return jsonb_build_object('ok', false, 'status', 'not_found'); end if;

  if v_tok.used_at is not null then
    select * into v_red from public.live_redemptions where qr_token_id = v_tok.id limit 1;
    return jsonb_build_object(
      'ok', true,
      'status', 'used',
      'store_name', v_tok.store_name,
      'offer_title', v_tok.offer_title,
      'discount_pct', v_tok.discount_pct,
      'original_cents', coalesce(v_red.original_cents, 0),
      'discount_cents', coalesce(v_red.discount_cents, 0),
      'final_cents', coalesce(v_red.final_cents, 0),
      'used_free_coupon', v_tok.used_free_coupon
    );
  end if;

  if v_tok.cancelled_at is not null then
    return jsonb_build_object('ok', true, 'status', 'cancelled');
  end if;

  if v_tok.expires_at <= now() then
    return jsonb_build_object('ok', true, 'status', 'expired');
  end if;

  return jsonb_build_object('ok', true, 'status', 'active', 'expires_at', v_tok.expires_at);
end;
$$;
grant execute on function public.get_live_qr_status(uuid) to authenticated;

-- 6. RPC: Cancelar QR ativo pelo próprio consumidor
create or replace function public.cancel_live_qr(p_token_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.live_qr_tokens
  set cancelled_at = now()
  where id = p_token_id and user_id = auth.uid() and used_at is null and cancelled_at is null;
  return found;
end;
$$;
grant execute on function public.cancel_live_qr(uuid) to authenticated;

-- 7. RPC: Lojista consulta prévia do código antes de confirmar (LGPD: expõe apenas primeiro nome!)
create or replace function public.preview_live_qr(p_code text)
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
  v_first_name text := 'Associado';
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'Faça login no portal Business.');
  end if;
  select public.has_role('admin'), public.has_role('business') into v_is_admin, v_is_biz;
  if not v_is_admin and not v_is_biz then
    return jsonb_build_object('ok', false, 'message', 'Sem permissão para validar cupons.');
  end if;

  if length(v_clean) <> 6 then
    return jsonb_build_object('ok', false, 'message', 'Digite os 6 dígitos do código do cliente.');
  end if;

  select * into v_tok
  from public.live_qr_tokens
  where numeric_code = v_clean
  order by created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'message', 'Código não encontrado. Confira com o cliente.');
  end if;

  if v_tok.used_at is not null then
    return jsonb_build_object('ok', false, 'message', 'Este código já foi utilizado anteriormente.');
  end if;

  if v_tok.cancelled_at is not null then
    return jsonb_build_object('ok', false, 'message', 'Este código foi cancelado pelo cliente.');
  end if;

  if v_tok.expires_at <= now() then
    return jsonb_build_object('ok', false, 'message', 'Código expirado. Peça ao cliente para gerar um novo.');
  end if;

  -- Apenas primeiro nome (minimização LGPD)
  if not v_is_admin then
    if exists (select 1 from public.business_account_links where user_id = v_uid and active = true and coalesce(store_name, '') <> '')
       and not exists (select 1 from public.business_account_links where user_id = v_uid and active = true and store_name = v_tok.store_name) then
      return jsonb_build_object('ok', false, 'message', 'Este código pertence a outro estabelecimento (' || v_tok.store_name || ').');
    end if;
  end if;

  select coalesce(nullif(split_part(trim(full_name), ' ', 1), ''), 'Associado')
    into v_first_name
  from public.profiles where id = v_tok.user_id;

  return jsonb_build_object(
    'ok', true,
    'token_id', v_tok.id,
    'numeric_code', v_tok.numeric_code,
    'member_first_name', v_first_name,
    'store_name', v_tok.store_name,
    'offer_title', v_tok.offer_title,
    'discount_pct', v_tok.discount_pct,
    'used_free_coupon', v_tok.used_free_coupon,
    'expires_at', v_tok.expires_at
  );
end;
$$;
grant execute on function public.preview_live_qr(text) to authenticated;

-- 8. RPC: Confirmar utilização atomicamente (bloqueia uso duplo com FOR UPDATE!)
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

  -- Trava a linha para impedir validação dupla simultânea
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
    if exists (select 1 from public.business_account_links where user_id = v_uid and active = true and coalesce(store_name, '') <> '')
       and not exists (select 1 from public.business_account_links where user_id = v_uid and active = true and store_name = v_tok.store_name) then
      return jsonb_build_object('ok', false, 'message', 'Este código pertence a outro estabelecimento.');
    end if;
  end if;

  -- Cálculo oficial exclusivamente no servidor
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

  -- Se foi o 1º cupom grátis, grava trava definitiva antifraude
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
grant execute on function public.redeem_live_qr(text, integer) to authenticated;

-- 9. RPC: Resumo real de economia do consumidor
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

  select exists (
    select 1 from public.subscriptions
    where user_id = v_uid and status = 'active'
      and (current_period_end is null or current_period_end > now())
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
grant execute on function public.get_my_economy_summary() to authenticated;

-- 10. RPC: Resultados reais da loja (Business) e estatísticas gerais (Admin)
create or replace function public.get_panel_redemptions(p_store_name text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_is_biz boolean := false;
  v_linked_store text := '';
  v_target_store text := '';
  v_rows jsonb := '[]'::jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false); end if;
  select public.has_role('admin'), public.has_role('business') into v_is_admin, v_is_biz;
  if not v_is_admin and not v_is_biz then return jsonb_build_object('ok', false); end if;

  if not v_is_admin then
    select store_name into v_linked_store from public.business_account_links
    where user_id = v_uid and active = true limit 1;
    v_target_store := coalesce(nullif(v_linked_store, ''), coalesce(p_store_name, ''));
  else
    v_target_store := coalesce(p_store_name, '');
  end if;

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
    into v_rows
  from public.live_redemptions r
  where (v_is_admin and (v_target_store = '' or r.store_name = v_target_store))
     or (not v_is_admin and r.store_name = v_target_store);

  return jsonb_build_object('ok', true, 'items', v_rows);
end;
$$;
grant execute on function public.get_panel_redemptions(text) to authenticated;
