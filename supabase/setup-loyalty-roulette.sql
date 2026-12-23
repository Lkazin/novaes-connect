-- Teto de 6 cupons, cartão de visitas da loja e roleta semanal.

alter table public.platform_settings
  alter column monthly_coupon_cap set default 6;

update public.platform_settings
set monthly_coupon_cap = 6
where id = 1;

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
  v_cap integer := 6;
  v_store_limit integer := 1;
  v_month_start timestamptz := public.club_month_start();
  v_used integer := 0;
  v_store_used integer := 0;
  v_limit text := public.normalize_offer_usage_limit(p_usage_limit);
begin
  if p_user_id is null then
    return 'Entre na sua conta para usar cupons.';
  end if;

  select coalesce(monthly_coupon_cap, 6), coalesce(store_monthly_limit, 1)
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
  v_cap integer := 6;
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

  select coalesce(monthly_coupon_cap, 6), coalesce(store_monthly_limit, 1)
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

create table if not exists public.store_loyalty_programs (
  store_name text primary key,
  loyalty_enabled boolean not null default false,
  visit_goal integer not null default 8 check (visit_goal in (6, 8, 10)),
  prize_label text not null default '',
  loyalty_paused boolean not null default false,
  roulette_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.store_roulette_prizes (
  id uuid primary key default gen_random_uuid(),
  store_name text not null references public.store_loyalty_programs(store_name) on delete cascade,
  label text not null,
  weight integer not null default 1 check (weight between 1 and 20),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.loyalty_stamps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  store_name text not null,
  source text not null default 'stamp' check (source in ('coupon', 'stamp')),
  created_at timestamptz not null default now()
);

create table if not exists public.loyalty_rewards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  store_name text not null,
  prize_label text not null,
  status text not null default 'available' check (status in ('available', 'redeemed')),
  created_at timestamptz not null default now(),
  redeemed_at timestamptz
);

create table if not exists public.roulette_spins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  week_start timestamptz not null,
  won boolean not null default false,
  store_name text,
  prize_label text,
  prize_id uuid references public.store_roulette_prizes(id) on delete set null,
  status text not null default 'none' check (status in ('none', 'available', 'redeemed')),
  created_at timestamptz not null default now(),
  redeemed_at timestamptz,
  unique (user_id, week_start)
);

create table if not exists public.member_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  url text not null default '#avisos',
  kind text not null default 'account',
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_store_roulette_prizes_store on public.store_roulette_prizes (store_name);
create index if not exists idx_loyalty_stamps_user_store on public.loyalty_stamps (user_id, store_name, created_at desc);
create index if not exists idx_loyalty_stamps_store on public.loyalty_stamps (store_name, created_at desc);
create index if not exists idx_loyalty_rewards_user on public.loyalty_rewards (user_id, status, created_at desc);
create index if not exists idx_roulette_spins_user on public.roulette_spins (user_id, created_at desc);
create index if not exists idx_roulette_spins_prize on public.roulette_spins (prize_id);
create index if not exists idx_member_notifications_user on public.member_notifications (user_id, created_at desc);

create unique index if not exists idx_loyalty_stamps_one_per_day
  on public.loyalty_stamps (user_id, store_name, ((timezone('America/Sao_Paulo', created_at))::date));

alter table public.store_loyalty_programs enable row level security;
alter table public.store_roulette_prizes enable row level security;
alter table public.loyalty_stamps enable row level security;
alter table public.loyalty_rewards enable row level security;
alter table public.roulette_spins enable row level security;
alter table public.member_notifications enable row level security;

drop policy if exists loyalty_programs_public_read on public.store_loyalty_programs;
create policy loyalty_programs_public_read on public.store_loyalty_programs
  for select to anon, authenticated
  using (loyalty_enabled or roulette_enabled);

drop policy if exists roulette_prizes_public_read on public.store_roulette_prizes;
create policy roulette_prizes_public_read on public.store_roulette_prizes
  for select to anon, authenticated
  using (
    active and exists (
      select 1 from public.store_loyalty_programs p
      where p.store_name = store_roulette_prizes.store_name and p.roulette_enabled
    )
  );

drop policy if exists loyalty_stamps_own_read on public.loyalty_stamps;
create policy loyalty_stamps_own_read on public.loyalty_stamps
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists loyalty_rewards_own_read on public.loyalty_rewards;
create policy loyalty_rewards_own_read on public.loyalty_rewards
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists roulette_spins_own_read on public.roulette_spins;
create policy roulette_spins_own_read on public.roulette_spins
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists member_notifications_own on public.member_notifications;
create policy member_notifications_own on public.member_notifications
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists member_notifications_own_update on public.member_notifications;
create policy member_notifications_own_update on public.member_notifications
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select on public.store_loyalty_programs to anon, authenticated;
grant select on public.store_roulette_prizes to anon, authenticated;
grant select on public.loyalty_stamps to authenticated;
grant select on public.loyalty_rewards to authenticated;
grant select on public.roulette_spins to authenticated;
grant select, update on public.member_notifications to authenticated;

alter table public.live_qr_tokens
  add column if not exists token_kind text not null default 'coupon',
  add column if not exists prize_label text,
  add column if not exists reward_id uuid,
  add column if not exists spin_id uuid;

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'live_qr_tokens_discount_pct_check'
      and conrelid = 'public.live_qr_tokens'::regclass
  ) then
    alter table public.live_qr_tokens drop constraint live_qr_tokens_discount_pct_check;
  end if;
  alter table public.live_qr_tokens
    add constraint live_qr_tokens_discount_pct_check
    check (discount_pct >= 0 and discount_pct <= 90);
  if not exists (
    select 1 from pg_constraint
    where conname = 'live_qr_tokens_token_kind_check'
      and conrelid = 'public.live_qr_tokens'::regclass
  ) then
    alter table public.live_qr_tokens
      add constraint live_qr_tokens_token_kind_check
      check (token_kind in ('coupon', 'stamp', 'reward', 'roulette'));
  end if;
end $$;

create or replace function public.club_day_start()
returns timestamptz
language sql
stable
set search_path = public
as $$
  select (date_trunc('day', timezone('America/Sao_Paulo', now())) at time zone 'America/Sao_Paulo');
$$;

create or replace function public.club_week_start()
returns timestamptz
language sql
stable
set search_path = public
as $$
  select (date_trunc('week', timezone('America/Sao_Paulo', now())) at time zone 'America/Sao_Paulo');
$$;

create or replace function public.user_has_club_access(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    exists (
      select 1 from public.subscriptions
      where user_id = p_user_id and status = 'active'
        and (current_period_end is null or current_period_end > now())
    )
    or public.get_user_corporate_benefit(p_user_id) is not null;
$$;

create or replace function public.push_member_notification(
  p_user_id uuid,
  p_title text,
  p_body text,
  p_url text default '#avisos',
  p_kind text default 'account'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user_id is null then
    return;
  end if;
  insert into public.member_notifications (user_id, title, body, url, kind)
  values (p_user_id, left(p_title, 120), left(p_body, 320), coalesce(nullif(p_url, ''), '#avisos'), coalesce(nullif(p_kind, ''), 'account'));
end;
$$;

create or replace function public.add_loyalty_stamp(
  p_user_id uuid,
  p_store_name text,
  p_source text default 'stamp'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog public.store_loyalty_programs%rowtype;
  v_count integer := 0;
  v_reward_id uuid;
begin
  select * into v_prog from public.store_loyalty_programs where store_name = p_store_name;
  if not found or not v_prog.loyalty_enabled or v_prog.loyalty_paused then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;

  insert into public.loyalty_stamps (user_id, store_name, source)
  values (p_user_id, p_store_name, case when p_source = 'coupon' then 'coupon' else 'stamp' end)
  on conflict do nothing;

  if not found then
    select count(*) into v_count
    from public.loyalty_stamps
    where user_id = p_user_id and store_name = p_store_name;
    return jsonb_build_object('ok', true, 'already', true, 'stamps', v_count, 'goal', v_prog.visit_goal);
  end if;

  select count(*) into v_count
  from public.loyalty_stamps
  where user_id = p_user_id and store_name = p_store_name;

  if v_count >= v_prog.visit_goal and not exists (
    select 1 from public.loyalty_rewards
    where user_id = p_user_id and store_name = p_store_name and status = 'available'
  ) then
    insert into public.loyalty_rewards (user_id, store_name, prize_label)
    values (p_user_id, p_store_name, coalesce(nullif(v_prog.prize_label, ''), 'Prêmio da loja'))
    returning id into v_reward_id;

    delete from public.loyalty_stamps
    where id in (
      select id from public.loyalty_stamps
      where user_id = p_user_id and store_name = p_store_name
      order by created_at
      limit v_prog.visit_goal
    );

    perform public.push_member_notification(
      p_user_id,
      'Prêmio liberado em ' || p_store_name,
      'Você completou o cartão e ganhou: ' || coalesce(nullif(v_prog.prize_label, ''), 'Prêmio da loja'),
      '#fidelidade',
      'account'
    );
  else
    perform public.push_member_notification(
      p_user_id,
      'Carimbo em ' || p_store_name,
      'Seu cartão agora está em ' || least(v_count, v_prog.visit_goal) || ' de ' || v_prog.visit_goal || ' visitas.',
      '#fidelidade',
      'account'
    );
  end if;

  return jsonb_build_object('ok', true, 'stamps', v_count, 'goal', v_prog.visit_goal, 'reward_id', v_reward_id);
end;
$$;

create or replace function public.issue_club_qr(
  p_store_name text,
  p_offer_slug text,
  p_offer_title text,
  p_kind text,
  p_reward_id uuid default null,
  p_spin_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ttl integer := 120;
  v_code text;
  v_token_id uuid;
  v_expires timestamptz;
  v_tries integer := 0;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'Entre na sua conta para gerar o código.');
  end if;
  if not public.user_has_club_access(v_uid) then
    return jsonb_build_object('ok', false, 'reason', 'subscription_required', 'message', 'Ative sua assinatura para usar o cartão e a roleta.');
  end if;

  select greatest(30, least(900, coalesce(qr_ttl_seconds, 120))) into v_ttl
  from public.platform_settings where id = 1;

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
    discount_pct, usage_limit, used_free_coupon, expires_at, token_kind, prize_label, reward_id, spin_id
  ) values (
    v_uid, v_code, left(p_store_name, 120), left(p_offer_slug, 120), left(p_offer_title, 180),
    0, 'once', false, v_expires, p_kind, left(p_offer_title, 180), p_reward_id, p_spin_id
  ) returning id into v_token_id;

  return jsonb_build_object(
    'ok', true,
    'token_id', v_token_id,
    'numeric_code', v_code,
    'expires_at', v_expires,
    'ttl_seconds', v_ttl,
    'store_name', p_store_name,
    'offer_title', p_offer_title,
    'discount_pct', 0,
    'token_kind', p_kind
  );
end;
$$;

create or replace function public.generate_stamp_qr(p_store_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_prog public.store_loyalty_programs%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'Entre na sua conta para carimbar.');
  end if;
  select * into v_prog from public.store_loyalty_programs where store_name = p_store_name;
  if not found or not v_prog.loyalty_enabled or v_prog.loyalty_paused then
    return jsonb_build_object('ok', false, 'message', 'Esta loja ainda não ativou o cartão de visitas.');
  end if;
  if exists (
    select 1 from public.loyalty_stamps
    where user_id = v_uid and store_name = p_store_name and created_at >= public.club_day_start()
  ) then
    return jsonb_build_object('ok', false, 'message', 'Você já carimbou esta loja hoje.');
  end if;
  return public.issue_club_qr(p_store_name, 'stamp', 'Carimbo de visita', 'stamp');
end;
$$;

create or replace function public.generate_reward_qr(p_reward_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_reward public.loyalty_rewards%rowtype;
begin
  select * into v_reward from public.loyalty_rewards where id = p_reward_id and user_id = v_uid;
  if not found or v_reward.status <> 'available' then
    return jsonb_build_object('ok', false, 'message', 'Este prêmio não está disponível.');
  end if;
  return public.issue_club_qr(v_reward.store_name, 'reward', v_reward.prize_label, 'reward', v_reward.id, null);
end;
$$;

create or replace function public.generate_roulette_qr(p_spin_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_spin public.roulette_spins%rowtype;
begin
  select * into v_spin from public.roulette_spins where id = p_spin_id and user_id = v_uid;
  if not found or not v_spin.won or v_spin.status <> 'available' then
    return jsonb_build_object('ok', false, 'message', 'Este prêmio da roleta não está disponível.');
  end if;
  return public.issue_club_qr(v_spin.store_name, 'roulette', v_spin.prize_label, 'roulette', null, v_spin.id);
end;
$$;

create or replace function public.get_public_loyalty_catalog()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'store_name', p.store_name,
    'loyalty_enabled', p.loyalty_enabled,
    'visit_goal', p.visit_goal,
    'prize_label', p.prize_label,
    'loyalty_paused', p.loyalty_paused,
    'roulette_enabled', p.roulette_enabled,
    'prizes', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'label', r.label, 'weight', r.weight) order by r.created_at)
      from public.store_roulette_prizes r
      where r.store_name = p.store_name and r.active
    ), '[]'::jsonb)
  ) order by p.store_name), '[]'::jsonb)
  from public.store_loyalty_programs p
  where p.loyalty_enabled or p.roulette_enabled;
$$;

create or replace function public.get_my_club_play()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_week timestamptz := public.club_week_start();
  v_spin public.roulette_spins%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'auth_required');
  end if;

  select * into v_spin from public.roulette_spins where user_id = v_uid and week_start = v_week;

  return jsonb_build_object(
    'ok', true,
    'subscriber', public.user_has_club_access(v_uid),
    'stamps', coalesce((
      select jsonb_agg(jsonb_build_object('store_name', store_name, 'count', cnt) order by store_name)
      from (
        select store_name, count(*) as cnt
        from public.loyalty_stamps
        where user_id = v_uid
        group by store_name
      ) s
    ), '[]'::jsonb),
    'rewards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'store_name', store_name, 'prize_label', prize_label, 'status', status
      ) order by created_at desc)
      from public.loyalty_rewards
      where user_id = v_uid and status = 'available'
    ), '[]'::jsonb),
    'spin', case when v_spin.id is null then null else jsonb_build_object(
      'id', v_spin.id,
      'won', v_spin.won,
      'store_name', v_spin.store_name,
      'prize_label', v_spin.prize_label,
      'status', v_spin.status
    ) end,
    'can_spin', v_spin.id is null and public.user_has_club_access(v_uid)
  );
end;
$$;

create or replace function public.spin_weekly_roulette()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_week timestamptz := public.club_week_start();
  v_total integer := 0;
  v_pick integer;
  v_running integer := 0;
  v_prize public.store_roulette_prizes%rowtype;
  v_spin_id uuid;
  v_won boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'Entre na sua conta para girar.');
  end if;
  if not public.user_has_club_access(v_uid) then
    return jsonb_build_object('ok', false, 'message', 'A roleta é para associados com plano ativo.');
  end if;
  if exists (select 1 from public.roulette_spins where user_id = v_uid and week_start = v_week) then
    return jsonb_build_object('ok', false, 'message', 'Você já girou a roleta nesta semana.');
  end if;

  select coalesce(sum(r.weight), 0) into v_total
  from public.store_roulette_prizes r
  join public.store_loyalty_programs p on p.store_name = r.store_name
  where r.active and p.roulette_enabled;

  if v_total <= 0 then
    return jsonb_build_object('ok', false, 'message', 'Ainda não há prêmios na roleta.');
  end if;

  -- Cerca de 40% das vezes a roleta não entrega prêmio.
  if random() < 0.40 then
    insert into public.roulette_spins (user_id, week_start, won, status)
    values (v_uid, v_week, false, 'none')
    returning id into v_spin_id;
    perform public.push_member_notification(v_uid, 'Roleta da semana', 'Não foi dessa vez. O próximo giro libera na segunda.', '#roleta', 'offers');
    return jsonb_build_object('ok', true, 'won', false, 'prize_label', 'Não foi dessa vez', 'spin_id', v_spin_id);
  end if;

  v_pick := 1 + floor(random() * v_total)::int;
  for v_prize in
    select r.*
    from public.store_roulette_prizes r
    join public.store_loyalty_programs p on p.store_name = r.store_name
    where r.active and p.roulette_enabled
    order by r.created_at, r.id
  loop
    v_running := v_running + v_prize.weight;
    exit when v_running >= v_pick;
  end loop;

  if v_prize.id is null then
    insert into public.roulette_spins (user_id, week_start, won, status)
    values (v_uid, v_week, false, 'none')
    returning id into v_spin_id;
    return jsonb_build_object('ok', true, 'won', false, 'prize_label', 'Não foi dessa vez', 'spin_id', v_spin_id);
  end if;

  v_won := true;
  insert into public.roulette_spins (user_id, week_start, won, store_name, prize_label, prize_id, status)
  values (v_uid, v_week, true, v_prize.store_name, v_prize.label, v_prize.id, 'available')
  returning id into v_spin_id;

  perform public.push_member_notification(
    v_uid,
    'Você ganhou na roleta',
    v_prize.label || ' em ' || v_prize.store_name,
    '#roleta',
    'offers'
  );

  return jsonb_build_object(
    'ok', true,
    'won', true,
    'spin_id', v_spin_id,
    'store_name', v_prize.store_name,
    'prize_label', v_prize.label
  );
end;
$$;

create or replace function public.get_my_store_loyalty()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_store text;
  v_prog public.store_loyalty_programs%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'Faça login no Business.');
  end if;
  select store_name into v_store
  from public.business_account_links
  where user_id = v_uid and active = true and coalesce(store_name, '') <> ''
  limit 1;
  if v_store is null then
    return jsonb_build_object('ok', false, 'message', 'Esta conta ainda não está vinculada a uma loja.');
  end if;
  select * into v_prog from public.store_loyalty_programs where store_name = v_store;
  return jsonb_build_object(
    'ok', true,
    'store_name', v_store,
    'loyalty_enabled', coalesce(v_prog.loyalty_enabled, false),
    'visit_goal', coalesce(v_prog.visit_goal, 8),
    'prize_label', coalesce(v_prog.prize_label, ''),
    'loyalty_paused', coalesce(v_prog.loyalty_paused, false),
    'roulette_enabled', coalesce(v_prog.roulette_enabled, false),
    'prizes', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'weight', weight, 'active', active) order by created_at)
      from public.store_roulette_prizes where store_name = v_store
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.save_store_loyalty(
  p_loyalty_enabled boolean,
  p_visit_goal integer,
  p_prize_label text,
  p_loyalty_paused boolean,
  p_roulette_enabled boolean,
  p_prizes jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_store text;
  v_goal integer := coalesce(p_visit_goal, 8);
  v_item jsonb;
  v_label text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'Faça login no Business.');
  end if;
  select store_name into v_store
  from public.business_account_links
  where user_id = v_uid and active = true and coalesce(store_name, '') <> ''
  limit 1;
  if v_store is null and public.has_role('admin') then
    return jsonb_build_object('ok', false, 'message', 'Informe a loja pelo vínculo Business.');
  end if;
  if v_store is null then
    return jsonb_build_object('ok', false, 'message', 'Esta conta ainda não está vinculada a uma loja.');
  end if;
  if v_goal not in (6, 8, 10) then
    v_goal := 8;
  end if;

  insert into public.store_loyalty_programs (
    store_name, loyalty_enabled, visit_goal, prize_label, loyalty_paused, roulette_enabled, updated_at
  ) values (
    v_store, coalesce(p_loyalty_enabled, false), v_goal, left(coalesce(p_prize_label, ''), 120),
    coalesce(p_loyalty_paused, false), coalesce(p_roulette_enabled, false), now()
  )
  on conflict (store_name) do update set
    loyalty_enabled = excluded.loyalty_enabled,
    visit_goal = excluded.visit_goal,
    prize_label = excluded.prize_label,
    loyalty_paused = excluded.loyalty_paused,
    roulette_enabled = excluded.roulette_enabled,
    updated_at = now();

  delete from public.store_roulette_prizes where store_name = v_store;
  if jsonb_typeof(p_prizes) = 'array' then
    for v_item in select * from jsonb_array_elements(p_prizes)
    loop
      v_label := left(trim(coalesce(v_item->>'label', '')), 80);
      if v_label <> '' then
        insert into public.store_roulette_prizes (store_name, label, weight, active)
        values (v_store, v_label, 1, true);
      end if;
      exit when (select count(*) from public.store_roulette_prizes where store_name = v_store) >= 5;
    end loop;
  end if;

  return public.get_my_store_loyalty();
end;
$$;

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
    from (
      select store_name from public.live_redemptions
      union all
      select store_name from public.live_qr_tokens
      where token_kind = 'stamp' and used_at is not null
    ) visits
    group by store_name
  ) s;
$$;

create or replace function public.get_my_notifications()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'auth_required');
  end if;
  return jsonb_build_object(
    'ok', true,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'title', title, 'body', body, 'url', url, 'kind', kind, 'read', read, 'created_at', created_at
      ) order by created_at desc)
      from (
        select * from public.member_notifications
        where user_id = v_uid
        order by created_at desc
        limit 30
      ) n
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.mark_my_notifications_read()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false);
  end if;
  update public.member_notifications set read = true where user_id = auth.uid() and read = false;
  return jsonb_build_object('ok', true);
end;
$$;

-- Preview and redeem now understand stamp, reward and roulette codes.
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
    'expires_at', v_tok.expires_at,
    'token_kind', coalesce(v_tok.token_kind, 'coupon'),
    'prize_label', v_tok.prize_label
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
    update public.live_qr_tokens set used_at = now(), used_by = v_uid where id = v_tok.id;
    if v_kind = 'stamp' then
      perform public.add_loyalty_stamp(v_tok.user_id, v_tok.store_name, 'stamp');
    elsif v_kind = 'reward' and v_tok.reward_id is not null then
      update public.loyalty_rewards
      set status = 'redeemed', redeemed_at = now()
      where id = v_tok.reward_id and user_id = v_tok.user_id and status = 'available';
    elsif v_kind = 'roulette' and v_tok.spin_id is not null then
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

  perform public.add_loyalty_stamp(v_tok.user_id, v_tok.store_name, 'coupon');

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

insert into public.store_loyalty_programs (store_name, loyalty_enabled, visit_goal, prize_label, roulette_enabled)
values
  ('Pizzaria Marco Zero', true, 8, 'Sobremesa da casa', true),
  ('Burger Área Verde', true, 6, 'Batata pequena', true),
  ('Academia Evolution', true, 10, 'Aula experimental', false),
  ('Açaí Tropical', true, 6, 'Adicional de fruta', true),
  ('Café Central', true, 8, 'Espresso da casa', true)
on conflict (store_name) do nothing;

insert into public.store_roulette_prizes (store_name, label, weight)
select * from (values
  ('Pizzaria Marco Zero', 'Refrigerante lata', 2),
  ('Pizzaria Marco Zero', 'Borda recheada', 1),
  ('Burger Área Verde', 'Molho extra', 2),
  ('Açaí Tropical', 'Granola extra', 2),
  ('Café Central', 'Cookie da casa', 1)
) as v(store_name, label, weight)
where not exists (
  select 1 from public.store_roulette_prizes p where p.store_name = v.store_name and p.label = v.label
);

revoke all on function public.club_day_start() from public, anon, authenticated;
revoke all on function public.club_week_start() from public, anon, authenticated;
revoke all on function public.user_has_club_access(uuid) from public, anon, authenticated;
revoke all on function public.push_member_notification(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.add_loyalty_stamp(uuid, text, text) from public, anon, authenticated;
revoke all on function public.issue_club_qr(text, text, text, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.coupon_block_reason(uuid, text, text, text, boolean) from public, anon, authenticated;

revoke all on function public.generate_stamp_qr(text) from public, anon;
revoke all on function public.generate_reward_qr(uuid) from public, anon;
revoke all on function public.generate_roulette_qr(uuid) from public, anon;
revoke all on function public.get_my_club_play() from public, anon;
revoke all on function public.spin_weekly_roulette() from public, anon;
revoke all on function public.get_my_store_loyalty() from public, anon;
revoke all on function public.save_store_loyalty(boolean, integer, text, boolean, boolean, jsonb) from public, anon;
revoke all on function public.get_my_notifications() from public, anon;
revoke all on function public.mark_my_notifications_read() from public, anon;
revoke all on function public.get_public_loyalty_catalog() from public;
revoke all on function public.get_store_stamp_counts() from public;
revoke all on function public.preview_live_qr(text) from public, anon;
revoke all on function public.redeem_live_qr(text, integer) from public, anon;
revoke all on function public.get_my_coupon_allowance() from public, anon;

grant execute on function public.generate_stamp_qr(text) to authenticated;
grant execute on function public.generate_reward_qr(uuid) to authenticated;
grant execute on function public.generate_roulette_qr(uuid) to authenticated;
grant execute on function public.get_my_club_play() to authenticated;
grant execute on function public.spin_weekly_roulette() to authenticated;
grant execute on function public.get_my_store_loyalty() to authenticated;
grant execute on function public.save_store_loyalty(boolean, integer, text, boolean, boolean, jsonb) to authenticated;
grant execute on function public.get_my_notifications() to authenticated;
grant execute on function public.mark_my_notifications_read() to authenticated;
grant execute on function public.get_public_loyalty_catalog() to anon, authenticated;
grant execute on function public.get_store_stamp_counts() to anon, authenticated;
grant execute on function public.preview_live_qr(text) to authenticated;
grant execute on function public.redeem_live_qr(text, integer) to authenticated;
grant execute on function public.get_my_coupon_allowance() to authenticated;
