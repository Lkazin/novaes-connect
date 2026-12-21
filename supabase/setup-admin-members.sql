-- =========================================================================
-- Novaes Connect — Associados v2 (Assinantes, Gratuitos, Permanente e Último Acesso)
-- Exclusivo para Admin (checa public.has_role('admin')).
-- =========================================================================

create or replace function public.get_admin_members()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or not public.has_role('admin') then
    return jsonb_build_object('ok', false, 'message', 'Acesso exclusivo do Admin.');
  end if;

  select coalesce(jsonb_agg(row_obj order by created_at desc), '[]'::jsonb)
    into v_rows
  from (
    select
      p.created_at,
      jsonb_build_object(
        'user_id', p.id,
        'full_name', coalesce(p.full_name, ''),
        'email', coalesce(p.email, ''),
        'phone', coalesce(p.phone, ''),
        'city', coalesce(p.city, ''),
        'neighborhood', coalesce(p.neighborhood, ''),
        'avatar_url', coalesce(p.avatar_url, ''),
        'created_at', p.created_at,
        'last_sign_in_at', u.last_sign_in_at,
        'deletion_scheduled_for', p.deletion_scheduled_for,
        'sub_id', s.id,
        'sub_status', coalesce(s.status, 'free'),
        'plan_code', coalesce(s.plan_code, ''),
        'asaas_subscription_id', coalesce(s.asaas_subscription_id, ''),
        'current_period_end', s.current_period_end,
        'cancel_at_period_end', coalesce(s.cancel_at_period_end, false),
        'free_coupon_used', exists (select 1 from public.free_coupon_claims f where f.user_id = p.id),
        'redemptions_count', coalesce(r.cnt, 0),
        'saved_cents', coalesce(r.saved, 0),
        'is_permanent', (
          s.status = 'active' and s.current_period_end is not null and s.current_period_end > (now() + interval '10 years')
        ),
        'is_active_subscriber', (
          s.status = 'active' and (s.current_period_end is null or s.current_period_end > now())
        )
      ) as row_obj
    from public.profiles p
    left join auth.users u on u.id = p.id
    left join lateral (
      select id, status, plan_code, asaas_subscription_id, current_period_end, cancel_at_period_end
      from public.subscriptions
      where user_id = p.id
      order by updated_at desc nulls last, current_period_end desc nulls last
      limit 1
    ) s on true
    left join lateral (
      select count(*)::int as cnt, coalesce(sum(discount_cents), 0)::bigint as saved
      from public.live_redemptions
      where user_id = p.id
    ) r on true
  ) t;

  return jsonb_build_object('ok', true, 'members', v_rows);
end;
$$;
grant execute on function public.get_admin_members() to authenticated;
