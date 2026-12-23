-- ============================================================
-- NOVAES CONNECT — Schema PostgreSQL + Row Level Security (RLS)
-- Pronto para rodar no SQL Editor do Supabase
-- ============================================================

create extension if not exists "pgcrypto";

-- 1. Perfis e funções (sem CPF)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  phone text,
  city text,
  neighborhood text,
  referral_code text unique default ('NC-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,6))),
  referred_by uuid references public.profiles(id) on delete set null,
  deletion_scheduled_for timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('consumer','business','admin')),
  primary key (user_id, role)
);

-- Função auxiliar para checar papel no RLS
create or replace function public.has_role(target_role text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = target_role
  );
$$;

-- 2. Regiões e categorias
create table if not exists public.cities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  state text not null,
  active boolean not null default true,
  unique (name, state)
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  icon text not null default 'tag',
  active boolean not null default true
);

-- 3. Empresas e membros (donos/funcionários)
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category_id uuid references public.categories(id),
  city_id uuid references public.cities(id),
  neighborhood text,
  address text,
  description text,
  photo_url text,
  open_hour smallint default 9,
  close_hour smallint default 19,
  status text not null default 'pending' check (status in ('pending','active','paused')),
  occasions text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists idx_businesses_occasions on public.businesses using gin (occasions);

create table if not exists public.business_members (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','manager','staff')),
  primary key (business_id, user_id)
);

create or replace function public.is_business_owner(target_business uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.business_members
    where business_id = target_business and user_id = auth.uid()
  );
$$;

-- 4. Promoções (Admin pode mudar imagem e active; texto/desconto/regras só o lojista)
create table if not exists public.offers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  discount numeric(5,2) not null check (discount > 0 and discount <= 90),
  terms text not null,
  products text,
  rule text,
  min_amount_cents integer not null default 0 check (min_amount_cents >= 0),
  first_purchase boolean not null default false,
  usage_limit text not null default 'monthly' check (usage_limit in ('once','daily','weekly','monthly')),
  allowed_days text[] not null default array['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'],
  allowed_start time,
  allowed_end time,
  allow_group boolean not null default true,
  photo_url text,
  active boolean not null default true,
  expires_at date default '2027-12-31',
  created_at timestamptz not null default now()
);

-- 5. Planos, assinaturas e configurações da plataforma
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  price_cents integer not null check (price_cents >= 0),
  interval text not null check (interval in ('month','year')),
  active boolean not null default true
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.plans(id),
  status text not null default 'pending' check (status in ('pending','active','expired','cancelled')),
  free_coupons_used integer not null default 0,
  current_period_end timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.platform_settings (
  id integer primary key default 1 check (id = 1),
  free_coupons_limit integer not null default 1,
  hero_title text not null default 'Descubra vantagens perto de você.',
  hero_subtitle text not null default 'Até 50% de desconto no comércio local.',
  hero_photo_url text,
  qr_ttl_seconds integer not null default 60,
  monthly_coupon_cap integer not null default 8,
  store_monthly_limit integer not null default 1
);

insert into public.plans (code, name, price_cents, interval) values
  ('individual_monthly', 'Individual Mensal', 1390, 'month'),
  ('individual_annual',  'Individual Anual',  15290, 'year')
on conflict (code) do nothing;

insert into public.platform_settings (id) values (1) on conflict (id) do nothing;

-- 6. QR Tokens temporários e resgates validados
create table if not exists public.qr_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  offer_id uuid not null references public.offers(id),
  numeric_code text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.redemptions (
  id uuid primary key default gen_random_uuid(),
  qr_token_id uuid not null unique references public.qr_tokens(id),
  user_id uuid not null references public.profiles(id),
  business_id uuid not null references public.businesses(id),
  offer_id uuid not null references public.offers(id),
  validated_by uuid references public.profiles(id),
  original_cents integer not null check (original_cents > 0),
  discount_cents integer not null check (discount_cents >= 0),
  final_cents integer not null check (final_cents >= 0),
  used_free_coupon boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.categories enable row level security;
alter table public.cities enable row level security;
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.offers enable row level security;
alter table public.plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.platform_settings enable row level security;
alter table public.qr_tokens enable row level security;
alter table public.redemptions enable row level security;

-- Perfis: usuário vê e edita só o próprio perfil; admin vê todos
create policy "profiles_own_select" on public.profiles for select using (id = auth.uid() or public.has_role('admin'));
create policy "profiles_own_update" on public.profiles for update using (id = auth.uid());

-- Roles: cada um vê só o seu; apenas admin gerencia
create policy "roles_own_select" on public.user_roles for select using (user_id = auth.uid() or public.has_role('admin'));
create policy "roles_admin_all" on public.user_roles for all using (public.has_role('admin'));

-- Categorias, planos e configurações: leitura pública; escrita só admin
create policy "categories_public_read" on public.categories for select using (true);
create policy "categories_admin_write" on public.categories for all using (public.has_role('admin'));
create policy "cities_public_read" on public.cities for select using (active = true or public.has_role('admin'));
create policy "cities_admin_write" on public.cities for all to authenticated using ((select public.has_role('admin'))) with check ((select public.has_role('admin')));
create policy "business_members_own_select" on public.business_members for select to authenticated using (user_id = (select auth.uid()) or public.is_business_owner(business_id) or (select public.has_role('admin')));
create policy "business_members_admin_write" on public.business_members for all to authenticated using ((select public.has_role('admin'))) with check ((select public.has_role('admin')));
create policy "plans_public_read" on public.plans for select using (true);
create policy "plans_admin_write" on public.plans for all using (public.has_role('admin'));
create policy "settings_public_read" on public.platform_settings for select using (true);
create policy "settings_admin_write" on public.platform_settings for all using (public.has_role('admin'));

-- Empresas: públicas se ativas; dono vê a sua; admin gerencia todas
create policy "businesses_public_read" on public.businesses for select using (status = 'active' or public.is_business_owner(id) or public.has_role('admin'));
create policy "businesses_admin_insert" on public.businesses for insert with check (public.has_role('admin'));
create policy "businesses_owner_or_admin_update" on public.businesses for update using (public.is_business_owner(id) or public.has_role('admin'));

-- Ofertas: públicas se ativas; dono cria/edita as da própria loja
create policy "offers_public_read" on public.offers for select using (active = true or public.is_business_owner(business_id) or public.has_role('admin'));
create policy "offers_owner_insert" on public.offers for insert with check (public.is_business_owner(business_id));
create policy "offers_owner_update" on public.offers for update using (public.is_business_owner(business_id) or public.has_role('admin'));

-- Trigger de segurança: impede que Admin altere desconto, texto, produtos ou regras da oferta do lojista
create or replace function public.enforce_offer_permissions()
returns trigger language plpgsql
set search_path = public
as $$
begin
  if public.has_role('admin') and not public.is_business_owner(new.business_id) then
    if new.discount is distinct from old.discount
       or new.terms is distinct from old.terms
       or new.products is distinct from old.products
       or new.rule is distinct from old.rule
       or new.min_amount_cents is distinct from old.min_amount_cents
       or new.first_purchase is distinct from old.first_purchase then
      raise exception 'Admin pode alterar apenas imagem e status (ativa/desativada) da promoção.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_offer_permissions on public.offers;
create trigger trg_enforce_offer_permissions
  before update on public.offers
  for each row execute function public.enforce_offer_permissions();

-- 7. Leads de empresas interessadas em entrar no clube (#seja-parceiro)
create table if not exists public.business_leads (
  id uuid primary key default gen_random_uuid(),
  business_name text not null,
  category text not null,
  city text,
  neighborhood text,
  street text,
  number text,
  reference text,
  owner_name text not null,
  whatsapp text not null,
  email text,
  social text,
  benefit_idea text,
  occasions text[] not null default '{}',
  notes text,
  status text not null default 'new' check (status in ('new','contacted','approved','rejected')),
  created_at timestamptz not null default now()
);

alter table public.business_leads enable row level security;
-- Qualquer visitante pode enviar solicitação de parceria; apenas Admin pode ler/gerenciar
revoke all on table public.business_leads from anon, authenticated;
grant insert on table public.business_leads to anon, authenticated;
grant select, update, delete on table public.business_leads to authenticated;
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

-- 8. Feedbacks privados dos lojistas para a NovaesWeb (nunca públicos)
create table if not exists public.merchant_feedback (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete set null,
  author_id uuid references public.profiles(id) on delete set null,
  topic text not null default 'Sugestão de melhoria',
  rating smallint check (rating between 1 and 5),
  message text not null,
  status text not null default 'new' check (status in ('new','reviewing','done')),
  admin_reply text,
  created_at timestamptz not null default now()
);

alter table public.merchant_feedback enable row level security;
create policy "feedback_owner_insert" on public.merchant_feedback for insert with check (author_id = auth.uid() and (business_id is null or public.is_business_owner(business_id)));
create policy "feedback_owner_or_admin_select" on public.merchant_feedback for select using (author_id = auth.uid() or public.has_role('admin'));
create policy "feedback_admin_manage" on public.merchant_feedback for update using (public.has_role('admin'));
create policy "feedback_admin_delete" on public.merchant_feedback for delete using (public.has_role('admin'));

-- Assinaturas, QR e resgates: usuário vê apenas os próprios; admin vê todos; confirmação sempre via Edge Function
create policy "subscriptions_own_select" on public.subscriptions for select using (user_id = auth.uid() or public.has_role('admin'));
create policy "qr_own_select" on public.qr_tokens for select using (user_id = auth.uid() or public.has_role('admin'));
create policy "redemptions_select" on public.redemptions for select using (user_id = auth.uid() or public.is_business_owner(business_id) or public.has_role('admin'));
