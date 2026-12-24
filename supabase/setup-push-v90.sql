-- =========================================================================
-- Novaes Connect — Web Push Real com VAPID (v90)
-- Permite que tanto usuários logados quanto visitantes salvem suas inscrições
-- push com segurança via RPC, e adiciona status de entrega.
-- =========================================================================

create table if not exists public.push_broadcasts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 120),
  body text not null check (char_length(body) between 2 and 320),
  target_url text not null default '#avisos',
  kind text not null default 'offers' check (kind in ('offers', 'account')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.push_broadcasts
  add column if not exists sent_count integer not null default 0,
  add column if not exists failed_count integer not null default 0;

alter table public.push_broadcasts enable row level security;
alter table public.push_subscriptions enable row level security;

drop policy if exists "push_broadcasts_read_all" on public.push_broadcasts;
create policy "push_broadcasts_read_all"
  on public.push_broadcasts for select
  using (true);

drop policy if exists "push_broadcasts_admin_insert" on public.push_broadcasts;
create policy "push_broadcasts_admin_insert"
  on public.push_broadcasts for insert
  with check (
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid() and ur.role = 'admin'
    )
  );

drop policy if exists "push_subs_own_all" on public.push_subscriptions;
create policy "push_subs_own_all"
  on public.push_subscriptions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- RPC segura para registrar/atualizar inscrição push (funciona logado e visitante)
create or replace function public.register_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default ''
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
begin
  if length(v_ep) < 16 or v_ep not like 'https://%' then
    return jsonb_build_object('ok', false, 'error', 'Endpoint push inválido.');
  end if;
  if length(v_p256) < 20 or length(v_auth) < 8 then
    return jsonb_build_object('ok', false, 'error', 'Chaves de inscrição inválidas.');
  end if;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, updated_at)
  values (v_uid, v_ep, v_p256, v_auth, left(coalesce(p_user_agent, ''), 240), now())
  on conflict (endpoint) do update set
    user_id = coalesce(excluded.user_id, public.push_subscriptions.user_id),
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    user_agent = excluded.user_agent,
    updated_at = now();

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.register_push_subscription(text, text, text, text) to anon, authenticated;
create index if not exists idx_push_broadcasts_created on public.push_broadcasts (created_at desc);
