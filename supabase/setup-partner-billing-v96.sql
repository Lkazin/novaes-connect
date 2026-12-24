-- =========================================================================
-- Novaes Connect — Cobrança Mensal Automática por Vagas (Asaas) (v96)
-- 100% ADITIVO: ZERO DROP TABLE, ZERO TRUNCATE, ZERO DELETE de clientes!
-- Projeto: dlwmieuyezqnwdqvajrb (imperiosite's Org -> novaesconnect)
-- =========================================================================

-- 1. Colunas opcionais de cobrança mensal em store_approval_settings
alter table public.store_approval_settings
  add column if not exists vip_paid_until timestamptz,
  add column if not exists vip_billing_status text not null default 'pending';

-- 2. Colunas opcionais de cobrança mensal em corporate_accounts
alter table public.corporate_accounts
  add column if not exists price_per_seat_cents integer not null default 0,
  add column if not exists monthly_price_cents integer not null default 0,
  add column if not exists billing_status text not null default 'active';

-- 3. Histórico de faturas mensais de Empresas (RH) e Lojistas (Meus Clientes VIP)
create table if not exists public.partner_monthly_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_type text not null check (invoice_type in ('corporate', 'store_vip')),
  company_id uuid references public.corporate_accounts(id) on delete set null,
  store_name text default '',
  user_id uuid references auth.users(id) on delete set null,
  billing_month text not null,
  seats_count integer not null default 0 check (seats_count >= 0),
  unit_price_cents integer not null default 0 check (unit_price_cents >= 0),
  amount_cents integer not null default 0 check (amount_cents >= 0),
  billing_type text not null default 'PIX' check (billing_type in ('PIX', 'CREDIT_CARD', 'BOLETO')),
  status text not null default 'pending' check (status in ('pending', 'paid', 'overdue', 'cancelled')),
  asaas_payment_id text unique,
  asaas_customer_id text,
  asaas_invoice_url text,
  pix_payload text,
  pix_qr_image text,
  due_date date,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_partner_inv_company on public.partner_monthly_invoices(company_id, created_at desc);
create index if not exists idx_partner_inv_store on public.partner_monthly_invoices(lower(store_name), created_at desc);
create index if not exists idx_partner_inv_status on public.partner_monthly_invoices(status, created_at desc);

alter table public.partner_monthly_invoices enable row level security;

drop policy if exists "partner_inv_admin_all" on public.partner_monthly_invoices;
create policy "partner_inv_admin_all"
  on public.partner_monthly_invoices for all
  using (public.has_role('admin'))
  with check (public.has_role('admin'));

drop policy if exists "partner_inv_owner_select" on public.partner_monthly_invoices;
create policy "partner_inv_owner_select"
  on public.partner_monthly_invoices for select
  using (
    public.has_role('admin')
    or user_id = auth.uid()
    or (
      invoice_type = 'store_vip'
      and exists (
        select 1 from public.business_account_links l
        where l.user_id = auth.uid()
          and l.active = true
          and lower(trim(l.store_name)) = lower(trim(partner_monthly_invoices.store_name))
      )
    )
    or (
      invoice_type = 'corporate'
      and company_id is not null
      and exists (
        select 1 from public.corporate_accounts c
        where c.id = partner_monthly_invoices.company_id
          and c.owner_user_id = auth.uid()
      )
    )
  );
