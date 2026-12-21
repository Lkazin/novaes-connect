-- ============================================================
-- NOVAES CONNECT — Setup de Login Real + Admin Camila
-- Rode no SQL Editor do projeto dlwmieuyezqnwdqvajrb
-- ============================================================

-- 1. Trigger automático: todo novo usuário que criar conta no site (#cadastro)
--    recebe automaticamente seu perfil em public.profiles e papel 'consumer'
--    em public.user_roles.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email, phone, city, neighborhood)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    new.email,
    nullif(trim(new.raw_user_meta_data->>'phone'), ''),
    nullif(trim(new.raw_user_meta_data->>'city'), ''),
    nullif(trim(new.raw_user_meta_data->>'neighborhood'), '')
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    phone = coalesce(excluded.phone, public.profiles.phone),
    city = coalesce(excluded.city, public.profiles.city),
    neighborhood = coalesce(excluded.neighborhood, public.profiles.neighborhood);

  insert into public.user_roles (user_id, role)
  values (new.id, 'consumer')
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Garante perfil para usuários já existentes em auth.users
insert into public.profiles (id, full_name, email, phone, city, neighborhood)
select
  id,
  coalesce(nullif(trim(raw_user_meta_data->>'full_name'), ''), split_part(email, '@', 1)),
  email,
  nullif(trim(raw_user_meta_data->>'phone'), ''),
  nullif(trim(raw_user_meta_data->>'city'), ''),
  nullif(trim(raw_user_meta_data->>'neighborhood'), '')
from auth.users
on conflict (id) do nothing;

-- 3. Define camila.lucas2604@gmail.com como ADMINISTRADOR (NovaesWeb)
--    (Primeiro crie a conta com esse e-mail em Authentication -> Users -> Add user,
--     ou crie pelo próprio #cadastro no site.)
insert into public.user_roles (user_id, role)
select id, 'admin'
from auth.users
where lower(email) = lower('camila.lucas2604@gmail.com')
on conflict do nothing;

-- Conferência rápida:
select p.email, p.full_name, r.role
from public.profiles p
join public.user_roles r on r.user_id = p.id
where lower(p.email) = lower('camila.lucas2604@gmail.com');

-- 4. Função segura para o ADMIN liberar acesso 'business' a um lojista pelo e-mail
--    (Chamada diretamente pelo Painel Admin, sem expor service_role!)
create or replace function public.grant_business_access(target_email text)
returns text language plpgsql security definer set search_path = public as $$
declare
  target_uid uuid;
begin
  if not public.has_role('admin') then
    raise exception 'Apenas administradores podem liberar acesso Business.';
  end if;
  select id into target_uid from auth.users where lower(email) = lower(trim(target_email)) limit 1;
  if target_uid is null then
    raise exception 'Usuário % ainda não criou conta. Peça para criar em #cadastro primeiro.', target_email;
  end if;
  insert into public.user_roles (user_id, role) values (target_uid, 'business') on conflict do nothing;
  return 'Acesso Business liberado para ' || trim(target_email);
end;
$$;
grant execute on function public.grant_business_access(text) to authenticated;
