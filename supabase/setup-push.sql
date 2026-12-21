-- Novaes Connect — Broadcasts de Notificação (Admin -> Clientes) + Web Push subscriptions
-- Execute no SQL Editor do projeto dlwmieuyezqnwdqvajrb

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

alter table public.push_broadcasts enable row level security;
alter table public.push_subscriptions enable row level security;

-- Todos os visitantes/clientes podem ler avisos públicos do clube
drop policy if exists "push_broadcasts_read_all" on public.push_broadcasts;
create policy "push_broadcasts_read_all"
  on public.push_broadcasts for select
  using (true);

-- Apenas administradores podem inserir avisos (ou via Edge Function service_role)
drop policy if exists "push_broadcasts_admin_insert" on public.push_broadcasts;
create policy "push_broadcasts_admin_insert"
  on public.push_broadcasts for insert
  with check (
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid() and ur.role = 'admin'
    )
  );

-- Cada usuário gerencia apenas as próprias inscrições push
drop policy if exists "push_subs_own_all" on public.push_subscriptions;
create policy "push_subs_own_all"
  on public.push_subscriptions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists idx_push_broadcasts_created on public.push_broadcasts (created_at desc);
