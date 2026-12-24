-- =========================================================================
-- Novaes Connect — Financeiro Organizado + Faturas + Expiração 5 min (v97)
-- 100% ADITIVO: ZERO DROP TABLE, ZERO TRUNCATE, ZERO DELETE de clientes!
-- Projeto: dlwmieuyezqnwdqvajrb (imperiosite's Org -> novaesconnect)
-- =========================================================================

-- 1. Coluna expires_at (5 minutos) em payments e partner_monthly_invoices
alter table public.payments
  add column if not exists expires_at timestamptz;

alter table public.partner_monthly_invoices
  add column if not exists expires_at timestamptz;

-- Preenche expires_at em pendentes antigos sem apagar nenhum registro
update public.payments
set expires_at = created_at + interval '5 minutes'
where status = 'pending' and expires_at is null;

update public.partner_monthly_invoices
set expires_at = created_at + interval '5 minutes'
where status = 'pending' and expires_at is null;

-- 2. Permite status 'expired' nas constraints de status (preservando todos os demais)
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.payments'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.payments drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.payments
  add constraint payments_status_check
  check (status in ('pending', 'confirmed', 'overdue', 'refunded', 'cancelled', 'expired'));

do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.partner_monthly_invoices'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.partner_monthly_invoices drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.partner_monthly_invoices
  add constraint partner_monthly_invoices_status_check
  check (status in ('pending', 'paid', 'overdue', 'cancelled', 'expired'));

-- 3. Função segura para expirar pendências antigas (> 5 minutos) sem tocar em pagos
create or replace function public.expire_stale_pending_payments()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.payments
  set status = 'expired',
      updated_at = now()
  where status = 'pending'
    and expires_at is not null
    and expires_at < now();

  update public.partner_monthly_invoices
  set status = 'expired',
      updated_at = now()
  where status = 'pending'
    and expires_at is not null
    and expires_at < now();
end;
$$;

grant execute on function public.expire_stale_pending_payments() to authenticated;

-- 4. Atualiza get_admin_billing_overview() para:
--    - Expirar pendentes vencidos (> 5 min) automaticamente
--    - Somar em "Pendente" APENAS pendências válidas dentro do prazo
--    - Retornar nome completo, ID Asaas, link da fatura e datas para o comprovante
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

  perform public.expire_stale_pending_payments();

  select coalesce(sum(amount_cents), 0) into v_confirmed from public.payments where status = 'confirmed';
  select coalesce(sum(amount_cents), 0) into v_pending from public.payments where status = 'pending' and (expires_at is null or expires_at > now());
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
    'user_id', p.user_id,
    'plan_code', p.plan_code,
    'billing_type', p.billing_type,
    'amount_cents', p.amount_cents,
    'status', p.status,
    'asaas_payment_id', p.asaas_payment_id,
    'invoice_url', p.invoice_url,
    'due_date', p.due_date,
    'paid_at', p.paid_at,
    'expires_at', p.expires_at,
    'created_at', p.created_at,
    'user_email', coalesce(pr.email, ''),
    'user_name', coalesce(nullif(trim(pr.full_name), ''), pr.email, 'Cliente')
  ) order by p.created_at desc), '[]'::jsonb)
    into v_recent
  from (
    select * from public.payments
    where status <> 'expired'
    order by created_at desc
    limit 200
  ) p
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
