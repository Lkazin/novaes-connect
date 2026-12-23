-- Remove a roleta da semana. O teto de 6 cupons e a contagem de visitas no caixa permanecem.

update public.store_loyalty_programs
set roulette_enabled = false,
    updated_at = now();

update public.store_roulette_prizes
set active = false;

create or replace function public.spin_weekly_roulette()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  return jsonb_build_object('ok', false, 'message', 'A roleta da semana foi desativada.');
end;
$$;

create or replace function public.generate_roulette_qr(p_spin_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  return jsonb_build_object('ok', false, 'message', 'A roleta da semana foi desativada.');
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
    v_store, false, v_goal, '', true, false, now()
  )
  on conflict (store_name) do update set
    loyalty_enabled = false,
    visit_goal = excluded.visit_goal,
    prize_label = '',
    loyalty_paused = true,
    roulette_enabled = false,
    updated_at = now();

  return public.get_my_store_loyalty();
end;
$$;

delete from public.member_notifications
where title ilike '%roleta%'
   or url = '#roleta'
   or body ilike '%roleta%';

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
          and coalesce(url, '') <> '#roleta'
          and title not ilike '%roleta%'
          and body not ilike '%roleta%'
        order by created_at desc
        limit 30
      ) n
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.spin_weekly_roulette() from public, anon, authenticated;
revoke all on function public.generate_roulette_qr(uuid) from public, anon, authenticated;
grant execute on function public.spin_weekly_roulette() to postgres, service_role;
grant execute on function public.generate_roulette_qr(uuid) to postgres, service_role;
