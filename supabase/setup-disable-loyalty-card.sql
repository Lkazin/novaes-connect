-- Remove o cartão de visitas. A roleta e o teto de 6 cupons permanecem.

update public.store_loyalty_programs
set loyalty_enabled = false,
    loyalty_paused = true,
    updated_at = now();

create or replace function public.get_store_stamp_counts()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_object_agg(store_name, cnt), '{}'::jsonb)
  from (
    select store_name, count(*)::int as cnt
    from public.live_redemptions
    group by store_name
  ) s;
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
  v_kind text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'Faça login no portal Business.');
  end if;
  select public.has_role('admin'), public.has_role('business') into v_is_admin, v_is_biz;
  if not v_is_admin and not v_is_biz then
    return jsonb_build_object('ok', false, 'message', 'Sem permissão para validar cupons.');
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

  v_kind := coalesce(v_tok.token_kind, 'coupon');

  if v_kind <> 'coupon' then
    if v_kind in ('stamp', 'reward') then
      return jsonb_build_object('ok', false, 'message', 'Este código não está mais em uso. Peça o QR do cupom ou da roleta.');
    end if;
    update public.live_qr_tokens set used_at = now(), used_by = v_uid where id = v_tok.id;
    if v_kind = 'roulette' and v_tok.spin_id is not null then
      update public.roulette_spins
      set status = 'redeemed', redeemed_at = now()
      where id = v_tok.spin_id and user_id = v_tok.user_id and status = 'available';
    end if;
    select coalesce(nullif(split_part(trim(full_name), ' ', 1), ''), 'Associado')
      into v_first_name from public.profiles where id = v_tok.user_id;
    return jsonb_build_object(
      'ok', true,
      'token_kind', v_kind,
      'member_first_name', v_first_name,
      'store_name', v_tok.store_name,
      'offer_title', v_tok.offer_title,
      'prize_label', coalesce(v_tok.prize_label, v_tok.offer_title),
      'discount_pct', 0,
      'original_cents', 0,
      'discount_cents', 0,
      'final_cents', 0
    );
  end if;

  if p_original_cents is null or p_original_cents <= 0 or p_original_cents > 100000000 then
    return jsonb_build_object('ok', false, 'message', 'Informe um valor original de compra válido.');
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

  perform public.push_member_notification(
    v_tok.user_id,
    'Cupom validado em ' || v_tok.store_name,
    'Economia de R$ ' || replace(to_char(v_discount_cents / 100.0, 'FM999990.00'), '.', ','),
    '#economia',
    'account'
  );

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
    'used_free_coupon', v_tok.used_free_coupon,
    'token_kind', 'coupon'
  );
end;
$$;

revoke all on function public.redeem_live_qr(text, integer) from public, anon;
grant execute on function public.redeem_live_qr(text, integer) to authenticated;
revoke all on function public.get_store_stamp_counts() from public;
grant execute on function public.get_store_stamp_counts() to anon, authenticated;
