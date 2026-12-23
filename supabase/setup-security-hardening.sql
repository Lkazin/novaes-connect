-- Novaes Connect — endurecimento local de segurança (v69)
-- Aplicar no projeto dlwmieuyezqnwdqvajrb. Não publicar no GitHub.

-- 1. Leads: insert público validado; leitura/gestão só Admin
alter table public.business_leads enable row level security;
revoke all on table public.business_leads from anon, authenticated;
grant insert on table public.business_leads to anon, authenticated;
grant select, update, delete on table public.business_leads to authenticated;

drop policy if exists "leads_public_insert" on public.business_leads;
drop policy if exists "leads_admin_manage" on public.business_leads;
drop policy if exists "leads_admin_select" on public.business_leads;
drop policy if exists "leads_admin_update" on public.business_leads;
drop policy if exists "leads_admin_delete" on public.business_leads;

create policy "leads_public_insert" on public.business_leads
  for insert to anon, authenticated
  with check (
    char_length(trim(business_name)) between 2 and 120
    and char_length(trim(owner_name)) between 2 and 120
    and char_length(regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g')) between 10 and 13
    and status = 'new'
  );
create policy "leads_admin_select" on public.business_leads
  for select to authenticated
  using ((select public.has_role('admin')));
create policy "leads_admin_update" on public.business_leads
  for update to authenticated
  using ((select public.has_role('admin')))
  with check ((select public.has_role('admin')));
create policy "leads_admin_delete" on public.business_leads
  for delete to authenticated
  using ((select public.has_role('admin')));

-- 2. Tabelas com RLS ligado e sem policy
drop policy if exists "cities_public_read" on public.cities;
drop policy if exists "cities_admin_write" on public.cities;
create policy "cities_public_read" on public.cities
  for select using (active = true or public.has_role('admin'));
create policy "cities_admin_write" on public.cities
  for all to authenticated
  using ((select public.has_role('admin')))
  with check ((select public.has_role('admin')));

drop policy if exists "business_members_own_select" on public.business_members;
drop policy if exists "business_members_admin_write" on public.business_members;
create policy "business_members_own_select" on public.business_members
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_business_owner(business_id) or (select public.has_role('admin')));
create policy "business_members_admin_write" on public.business_members
  for all to authenticated
  using ((select public.has_role('admin')))
  with check ((select public.has_role('admin')));

-- 3. search_path fixo
alter function public.normalize_phone(text) set search_path = public;
alter function public.normalize_email_key(text) set search_path = public;
alter function public.enforce_offer_permissions() set search_path = public;

-- 4. QR: exigir loja vinculada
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

  if not v_is_admin then
    if not exists (
      select 1 from public.business_account_links
      where user_id = v_uid and active = true and coalesce(store_name, '') <> '' and store_name = v_tok.store_name
    ) then
      return jsonb_build_object('ok', false, 'message', 'Esta conta precisa estar vinculada à loja para validar cupons.');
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
grant execute on function public.redeem_live_qr(text, integer) to authenticated;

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
    where user_id = v_uid and active = true and coalesce(store_name, '') <> '' limit 1;
    if coalesce(v_linked_store, '') = '' then
      return jsonb_build_object('ok', false, 'error', 'Esta conta precisa estar vinculada a uma loja.');
    end if;
    v_target_store := v_linked_store;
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

-- 5. Função corporativa v68 + trava de vagas
alter table public.corporate_accounts
  add column if not exists features jsonb not null default '{}'::jsonb;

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

revoke execute on function public.admin_manage_corporate_company(uuid, text, text, integer, integer, jsonb) from public, anon;
revoke execute on function public.admin_save_corporate_plan(text, text, integer, integer, boolean, text) from public, anon;
revoke execute on function public.admin_update_corporate_settings(boolean, boolean) from public, anon;
revoke execute on function public.admin_update_referral_settings(boolean, integer, integer, text) from public, anon;
revoke execute on function public.admin_update_referral_status(uuid, text) from public, anon;
revoke execute on function public.get_admin_billing_overview() from public, anon;
revoke execute on function public.get_admin_corporate_overview() from public, anon;
revoke execute on function public.get_admin_members() from public, anon;
revoke execute on function public.get_admin_referrals_overview() from public, anon;
revoke execute on function public.grant_business_access(text) from public, anon;
revoke execute on function public.preview_live_qr(text) from public, anon;
revoke execute on function public.redeem_live_qr(text, integer) from public, anon;
revoke execute on function public.get_panel_redemptions(text) from public, anon;
revoke execute on function public.generate_unique_company_code() from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.trg_qualify_referral_on_active_sub() from public, anon, authenticated;
revoke execute on function public.enforce_corporate_seat_limit() from public, anon, authenticated;
