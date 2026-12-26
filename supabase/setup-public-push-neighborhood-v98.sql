-- =========================================================================
-- Novaes Connect — Notificações Públicas por Bairro + Sem Spam de Edições (v98)
-- 100% ADITIVO: ZERO DROP TABLE, ZERO TRUNCATE, ZERO DELETE de clientes!
-- Projeto: dlwmieuyezqnwdqvajrb (imperiosite's Org -> novaesconnect)
-- =========================================================================

-- 1. Segmentação por cidade e bairro nas inscrições Web Push
alter table public.push_subscriptions
  add column if not exists city text not null default '',
  add column if not exists neighborhood text not null default '',
  add column if not exists notify_new_stores boolean not null default true,
  add column if not exists notify_new_offers boolean not null default true;

create index if not exists idx_push_subs_location
  on public.push_subscriptions (lower(city), lower(neighborhood));

-- 2. Tipo de evento e segmentação em push_broadcasts
alter table public.push_broadcasts
  add column if not exists city text not null default '',
  add column if not exists neighborhood text not null default '',
  add column if not exists event_type text not null default 'manual';

-- 3. Atualiza RPC register_push_subscription (compatível com chamadas antigas e novas!)
create or replace function public.register_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default '',
  p_city text default '',
  p_neighborhood text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ep text := trim(coalesce(p_endpoint, ''));
  v_p256 text := trim(coalesce(p_p256dh, ''));
  v_auth text := trim(coalesce(p_auth, ''));
  v_city text := left(trim(coalesce(p_city, '')), 100);
  v_nb text := left(trim(coalesce(p_neighborhood, '')), 80);
begin
  if length(v_ep) < 16 or v_ep not like 'https://%' then
    return jsonb_build_object('ok', false, 'error', 'Endpoint push inválido.');
  end if;
  if length(v_p256) < 20 or length(v_auth) < 8 then
    return jsonb_build_object('ok', false, 'error', 'Chaves de inscrição inválidas.');
  end if;

  if v_city = 'Todo o Brasil' then v_city := ''; end if;

  insert into public.push_subscriptions (
    user_id, endpoint, p256dh, auth, user_agent, city, neighborhood, updated_at
  )
  values (
    v_uid, v_ep, v_p256, v_auth, left(coalesce(p_user_agent, ''), 240), v_city, v_nb, now()
  )
  on conflict (endpoint) do update set
    user_id = coalesce(excluded.user_id, public.push_subscriptions.user_id),
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    user_agent = excluded.user_agent,
    city = case when excluded.city <> '' then excluded.city else public.push_subscriptions.city end,
    neighborhood = case when excluded.neighborhood <> '' or excluded.city <> '' then excluded.neighborhood else public.push_subscriptions.neighborhood end,
    updated_at = now();

  return jsonb_build_object('ok', true, 'city', v_city, 'neighborhood', v_nb);
end;
$$;

grant execute on function public.register_push_subscription(text, text, text, text, text, text) to anon, authenticated;
