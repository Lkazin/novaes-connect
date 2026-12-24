-- =========================================================================
-- Novaes Connect — Aprovações de Promoções + Clube VIP de Clientes (v93)
-- 100% ADITIVO: ZERO DROP TABLE, ZERO TRUNCATE, ZERO DELETE de clientes!
-- Projeto: dlwmieuyezqnwdqvajrb (imperiosite's Org -> novaesconnect)
-- =========================================================================

-- 1. Configurações de aprovação e módulo "Meus Clientes" por loja
create table if not exists public.store_approval_settings (
  business_name text primary key,
  auto_approve boolean not null default false,
  client_club_enabled boolean not null default false,
  client_club_seats integer not null default 30 check (client_club_seats >= 0 and client_club_seats <= 5000),
  client_club_plan_code text default 'vip-30',
  client_club_notes text default '',
  updated_by_email text default '',
  updated_at timestamptz not null default now()
);

alter table public.store_approval_settings enable row level security;

drop policy if exists "store_settings_admin_all" on public.store_approval_settings;
create policy "store_settings_admin_all"
  on public.store_approval_settings for all
  using (public.has_role('admin'))
  with check (public.has_role('admin'));

drop policy if exists "store_settings_owner_select" on public.store_approval_settings;
create policy "store_settings_owner_select"
  on public.store_approval_settings for select
  using (
    exists (
      select 1 from public.business_account_links l
      where l.user_id = auth.uid()
        and l.active = true
        and lower(trim(l.store_name)) = lower(trim(store_approval_settings.business_name))
    )
    or public.has_role('admin')
  );

-- 2. Fila de moderação de publicações dos lojistas (ex.: Pizza Fogo)
create table if not exists public.offer_submissions (
  id uuid primary key default gen_random_uuid(),
  business_name text not null,
  offer_id text,
  action_type text not null default 'new' check (action_type in ('new', 'edit', 'showcase')),
  submitted_by_user_id uuid references auth.users(id) on delete set null,
  submitted_by_email text not null default '',
  payload jsonb not null default '{}'::jsonb,
  previous_payload jsonb,
  status text not null default 'pending' check (status in ('pending', 'changes_requested', 'approved', 'rejected')),
  admin_feedback text not null default '',
  feedback_tags text[] not null default '{}',
  reviewed_by_email text default '',
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_offer_sub_status on public.offer_submissions(status, created_at desc);
create index if not exists idx_offer_sub_business on public.offer_submissions(lower(business_name), created_at desc);

alter table public.offer_submissions enable row level security;

drop policy if exists "offer_sub_admin_all" on public.offer_submissions;
create policy "offer_sub_admin_all"
  on public.offer_submissions for all
  using (public.has_role('admin'))
  with check (public.has_role('admin'));

drop policy if exists "offer_sub_merchant_select" on public.offer_submissions;
create policy "offer_sub_merchant_select"
  on public.offer_submissions for select
  using (
    submitted_by_user_id = auth.uid()
    or exists (
      select 1 from public.business_account_links l
      where l.user_id = auth.uid()
        and l.active = true
        and lower(trim(l.store_name)) = lower(trim(offer_submissions.business_name))
    )
    or public.has_role('admin')
  );

drop policy if exists "offer_sub_merchant_insert" on public.offer_submissions;
create policy "offer_sub_merchant_insert"
  on public.offer_submissions for insert
  with check (
    public.has_role('admin')
    or (
      auth.uid() is not null
      and exists (
        select 1 from public.business_account_links l
        where l.user_id = auth.uid()
          and l.active = true
          and lower(trim(l.store_name)) = lower(trim(offer_submissions.business_name))
      )
    )
  );

drop policy if exists "offer_sub_merchant_resubmit" on public.offer_submissions;
create policy "offer_sub_merchant_resubmit"
  on public.offer_submissions for update
  using (
    status in ('pending', 'changes_requested', 'rejected')
    and (
      submitted_by_user_id = auth.uid()
      or exists (
        select 1 from public.business_account_links l
        where l.user_id = auth.uid()
          and l.active = true
          and lower(trim(l.store_name)) = lower(trim(offer_submissions.business_name))
      )
    )
  )
  with check (
    status = 'pending'
    and exists (
      select 1 from public.business_account_links l
      where l.user_id = auth.uid()
        and l.active = true
        and lower(trim(l.store_name)) = lower(trim(offer_submissions.business_name))
    )
  );

-- RPC pública segura: expõe SOMENTE promoções aprovadas para o app do Cliente
create or replace function public.list_approved_submissions()
returns table (
  id uuid,
  business_name text,
  offer_id text,
  action_type text,
  payload jsonb,
  reviewed_at timestamptz,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    s.id,
    s.business_name,
    s.offer_id,
    s.action_type,
    s.payload,
    s.reviewed_at,
    s.created_at
  from public.offer_submissions s
  where s.status = 'approved'
  order by coalesce(s.reviewed_at, s.created_at) asc;
$$;

grant execute on function public.list_approved_submissions() to anon, authenticated;

-- 3. Plano do módulo "Meus Clientes VIP" para lojistas (travado por padrão)
create table if not exists public.partner_client_plans (
  code text primary key,
  name text not null,
  price_cents integer not null default 0 check (price_cents >= 0),
  included_seats integer not null default 30 check (included_seats >= 1 and included_seats <= 5000),
  description text not null default '',
  features text[] not null default '{}',
  visible_to_merchants boolean not null default true,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.partner_client_plans enable row level security;

drop policy if exists "partner_vip_plans_admin_all" on public.partner_client_plans;
create policy "partner_vip_plans_admin_all"
  on public.partner_client_plans for all
  using (public.has_role('admin'))
  with check (public.has_role('admin'));

drop policy if exists "partner_vip_plans_read" on public.partner_client_plans;
create policy "partner_vip_plans_read"
  on public.partner_client_plans for select
  using (visible_to_merchants = true or public.has_role('admin'));

-- Plano inicial de referência (não sobrescreve se já editado!)
insert into public.partner_client_plans (code, name, price_cents, included_seats, description, features, visible_to_merchants, active)
values (
  'vip-30',
  'Plano Clientes VIP · Até 30 clientes',
  7990,
  30,
  'Presenteie seus melhores clientes com acesso ao clube Novaes Connect usando CPF validado e código único individual.',
  array[
    'Até 30 clientes VIP ativos ao mesmo tempo',
    'Cadastro nominal com validação real de CPF',
    'Credencial individual de uso único (NV-XXXXXX) por cliente',
    'Troca e desligamento em 1 clique com liberação imediata da vaga',
    'Ideal para fidelizar clientes recorrentes da sua loja'
  ],
  true,
  true
)
on conflict (code) do nothing;

-- 4. Clientes VIP cadastrados pela loja quando o Admin libera o módulo
create table if not exists public.partner_vip_clients (
  id uuid primary key default gen_random_uuid(),
  store_name text not null,
  full_name text not null,
  cpf text not null,
  email text not null,
  phone text default '',
  note text default '',
  invite_code text unique not null,
  status text not null default 'pending' check (status in ('pending', 'active', 'removed')),
  user_id uuid references auth.users(id) on delete set null,
  added_by_user_id uuid references auth.users(id) on delete set null,
  activated_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_partner_vip_unique_cpf_store
  on public.partner_vip_clients(lower(trim(store_name)), cpf)
  where status in ('pending', 'active');

create index if not exists idx_partner_vip_store
  on public.partner_vip_clients(lower(trim(store_name)), created_at desc);

alter table public.partner_vip_clients enable row level security;

drop policy if exists "partner_vip_admin_all" on public.partner_vip_clients;
create policy "partner_vip_admin_all"
  on public.partner_vip_clients for all
  using (public.has_role('admin'))
  with check (public.has_role('admin'));

drop policy if exists "partner_vip_merchant_select" on public.partner_vip_clients;
create policy "partner_vip_merchant_select"
  on public.partner_vip_clients for select
  using (
    public.has_role('admin')
    or exists (
      select 1 from public.business_account_links l
      where l.user_id = auth.uid()
        and l.active = true
        and lower(trim(l.store_name)) = lower(trim(partner_vip_clients.store_name))
    )
  );

drop policy if exists "partner_vip_merchant_update" on public.partner_vip_clients;
create policy "partner_vip_merchant_update"
  on public.partner_vip_clients for update
  using (
    public.has_role('admin')
    or exists (
      select 1 from public.business_account_links l
      where l.user_id = auth.uid()
        and l.active = true
        and lower(trim(l.store_name)) = lower(trim(partner_vip_clients.store_name))
    )
  )
  with check (
    public.has_role('admin')
    or exists (
      select 1 from public.business_account_links l
      where l.user_id = auth.uid()
        and l.active = true
        and lower(trim(l.store_name)) = lower(trim(partner_vip_clients.store_name))
    )
  );

-- RPC segura para o lojista adicionar cliente VIP (valida CPF, trava e limite de vagas no banco!)
create or replace function public.add_partner_vip_client(
  p_store_name text,
  p_full_name text,
  p_cpf text,
  p_email text,
  p_phone text default '',
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store text := trim(coalesce(p_store_name, ''));
  v_name text := trim(coalesce(p_full_name, ''));
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  v_email text := lower(trim(coalesce(p_email, '')));
  v_phone text := trim(coalesce(p_phone, ''));
  v_note text := trim(coalesce(p_note, ''));
  v_is_admin boolean := public.has_role('admin');
  v_allowed boolean := false;
  v_enabled boolean := false;
  v_max_seats int := 0;
  v_used int := 0;
  v_code text;
  v_existing_user uuid;
  v_status text := 'pending';
  v_activated timestamptz := null;
  v_row public.partner_vip_clients%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Faça login para continuar.';
  end if;

  if v_is_admin then
    v_allowed := true;
  else
    select exists (
      select 1 from public.business_account_links l
      where l.user_id = auth.uid()
        and l.active = true
        and lower(trim(l.store_name)) = lower(v_store)
    ) into v_allowed;
  end if;

  if not v_allowed then
    raise exception 'Sem permissão para gerenciar clientes desta loja.';
  end if;

  select coalesce(s.client_club_enabled, false), coalesce(s.client_club_seats, 0)
    into v_enabled, v_max_seats
  from public.store_approval_settings s
  where lower(trim(s.business_name)) = lower(v_store)
  limit 1;

  if not coalesce(v_enabled, false) then
    raise exception 'O módulo Meus Clientes está bloqueado para esta loja. Solicite liberação à NovaesWeb.';
  end if;

  if v_name = '' or length(v_name) < 3 then
    raise exception 'Informe o nome completo do cliente.';
  end if;

  if not public.is_valid_cpf(v_cpf) then
    raise exception 'CPF inválido. Confira os 11 dígitos.';
  end if;

  if v_email = '' or position('@' in v_email) = 0 then
    raise exception 'Informe um e-mail válido para o cliente.';
  end if;

  select count(*) into v_used
  from public.partner_vip_clients
  where lower(trim(store_name)) = lower(v_store)
    and status in ('pending', 'active');

  if v_used >= v_max_seats then
    raise exception 'Limite de % vaga(s) atingido. Solicite mais vagas à NovaesWeb.', v_max_seats;
  end if;

  if exists (
    select 1 from public.partner_vip_clients
    where lower(trim(store_name)) = lower(v_store)
      and cpf = v_cpf
      and status in ('pending', 'active')
  ) then
    raise exception 'Este CPF já possui uma vaga ativa ou pendente nesta loja.';
  end if;

  loop
    v_code := 'VIP-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from public.partner_vip_clients where invite_code = v_code);
  end loop;

  select id into v_existing_user
  from auth.users
  where lower(email) = v_email
  limit 1;

  if v_existing_user is not null then
    v_status := 'active';
    v_activated := now();
  end if;

  insert into public.partner_vip_clients (
    store_name, full_name, cpf, email, phone, note, invite_code,
    status, user_id, added_by_user_id, activated_at
  ) values (
    v_store, v_name, v_cpf, v_email, v_phone, v_note, v_code,
    v_status, v_existing_user, auth.uid(), v_activated
  )
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'invite_code', v_row.invite_code,
    'status', v_row.status,
    'seats_used', v_used + 1,
    'max_seats', v_max_seats
  );
end;
$$;

grant execute on function public.add_partner_vip_client(text, text, text, text, text, text) to authenticated;

-- RPC segura para remover/liberar vaga VIP
create or replace function public.remove_partner_vip_client(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store text;
begin
  select store_name into v_store from public.partner_vip_clients where id = p_id;
  if v_store is null then
    raise exception 'Cliente não encontrado.';
  end if;

  if not public.has_role('admin') and not exists (
    select 1 from public.business_account_links l
    where l.user_id = auth.uid()
      and l.active = true
      and lower(trim(l.store_name)) = lower(trim(v_store))
  ) then
    raise exception 'Sem permissão para remover este cliente.';
  end if;

  update public.partner_vip_clients
  set status = 'removed'
  where id = p_id;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.remove_partner_vip_client(uuid) to authenticated;
