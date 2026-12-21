-- =========================================================================
-- Novaes Connect — Integração Real de Pagamentos e Assinaturas (Asaas)
-- Execute no SQL Editor do projeto dlwmieuyezqnwdqvajrb.
-- Script idempotente: pode ser rodado mais de uma vez com segurança.
-- =========================================================================

-- 1. Garante colunas de vínculo Asaas em public.subscriptions
alter table public.subscriptions
  add column if not exists plan_code text references public.plans(code),
  add column if not exists asaas_customer_id text,
  add column if not exists asaas_subscription_id text,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists idx_subscriptions_asaas_sub
  on public.subscriptions(asaas_subscription_id)
  where asaas_subscription_id is not null;

-- 2. Tabela de pagamentos (somente o servidor / Edge Functions escrevem)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_code text not null references public.plans(code),
  asaas_customer_id text,
  asaas_subscription_id text,
  asaas_payment_id text unique,
  billing_type text not null default 'PIX' check (billing_type in ('PIX', 'CREDIT_CARD', 'BOLETO', 'UNDEFINED')),
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'overdue', 'refunded', 'canceled')),
  invoice_url text,
  pix_qr_code text,
  pix_payload text,
  due_date date,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payments_user on public.payments(user_id, created_at desc);
create index if not exists idx_payments_status on public.payments(status, created_at desc);

alter table public.payments enable row level security;

drop policy if exists "payments_own_or_admin_select" on public.payments;
create policy "payments_own_or_admin_select" on public.payments
  for select to authenticated
  using (user_id = auth.uid() or public.has_role('admin'));

-- 3. Atualiza descrições oficiais dos planos (sem fixar valor no código)
insert into public.plans (code, name, price_cents, interval, active) values
  ('individual_monthly', 'Individual Mensal', 1200, 'month', true),
  ('individual_annual',  'Individual Anual',  12000, 'year', true)
on conflict (code) do update set
  name = excluded.name,
  active = true;

-- 4. RPC: Consumidor consulta assinatura e pagamentos próprios
create or replace function public.get_my_billing_status()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_sub jsonb := null;
  v_payments jsonb := '[]'::jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false); end if;

  select jsonb_build_object(
    'status', s.status,
    'plan_code', s.plan_code,
    'current_period_end', s.current_period_end,
    'cancel_at_period_end', coalesce(s.cancel_at_period_end, false)
  ) into v_sub
  from public.subscriptions s
  where s.user_id = v_uid
  order by s.updated_at desc nulls last, s.current_period_end desc nulls last
  limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'plan_code', p.plan_code,
    'billing_type', p.billing_type,
    'amount_cents', p.amount_cents,
    'status', p.status,
    'invoice_url', p.invoice_url,
    'pix_qr_code', p.pix_qr_code,
    'pix_payload', p.pix_payload,
    'due_date', p.due_date,
    'paid_at', p.paid_at,
    'created_at', p.created_at
  ) order by p.created_at desc), '[]'::jsonb)
    into v_payments
  from public.payments p
  where p.user_id = v_uid;

  return jsonb_build_object('ok', true, 'subscription', v_sub, 'payments', v_payments);
end;
$$;
grant execute on function public.get_my_billing_status() to authenticated;

-- 5. RPC: Admin consulta resumo financeiro REAL (separado das vendas das lojas!)
create or replace function public.get_admin_billing_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_confirmed bigint := 0;
  v_pending bigint := 0;
  v_overdue bigint := 0;
  v_refunded bigint := 0;
  v_active_subs integer := 0;
  v_partner_sales bigint := 0;
  v_partner_discounts bigint := 0;
  v_recent jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or not public.has_role('admin') then
    return jsonb_build_object('ok', false, 'message', 'Acesso exclusivo do Admin.');
  end if;

  select coalesce(sum(amount_cents), 0) into v_confirmed from public.payments where status = 'confirmed';
  select coalesce(sum(amount_cents), 0) into v_pending from public.payments where status = 'pending';
  select coalesce(sum(amount_cents), 0) into v_overdue from public.payments where status = 'overdue';
  select coalesce(sum(amount_cents), 0) into v_refunded from public.payments where status = 'refunded';

  select count(*)::int into v_active_subs
  from public.subscriptions
  where status = 'active' and (current_period_end is null or current_period_end > now());

  select coalesce(sum(original_cents), 0), coalesce(sum(discount_cents), 0)
    into v_partner_sales, v_partner_discounts
  from public.live_redemptions;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'plan_code', p.plan_code,
    'billing_type', p.billing_type,
    'amount_cents', p.amount_cents,
    'status', p.status,
    'due_date', p.due_date,
    'paid_at', p.paid_at,
    'created_at', p.created_at,
    'user_email', coalesce(pr.email, '')
  ) order by p.created_at desc), '[]'::jsonb)
    into v_recent
  from (select * from public.payments order by created_at desc limit 50) p
  left join public.profiles pr on pr.id = p.user_id;

  return jsonb_build_object(
    'ok', true,
    'confirmed_cents', v_confirmed,
    'pending_cents', v_pending,
    'overdue_cents', v_overdue,
    'refunded_cents', v_refunded,
    'active_subscriptions', v_active_subs,
    'partner_sales_cents', v_partner_sales,
    'partner_discounts_cents', v_partner_discounts,
    'payments', v_recent
  );
end;
$$;
grant execute on function public.get_admin_billing_overview() to authenticated;
