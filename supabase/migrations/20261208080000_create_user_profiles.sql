create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null default '' check (char_length(nickname) <= 24),
  avatar text not null default '🦁' check (char_length(avatar) <= 16),
  avatar_url text,
  bot_pace text not null default 'normal' check (bot_pace in ('normal', 'slow', 'fast')),
  rounds_played integer not null default 0 check (rounds_played >= 0),
  rounds_won integer not null default 0 check (rounds_won >= 0),
  matches_won integer not null default 0 check (matches_won >= 0),
  total_points integer not null default 0 check (total_points >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_profiles_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.set_profiles_updated_at();

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  raw_name text;
  clean_name text;
  raw_avatar text;
begin
  raw_name := coalesce(
    nullif(pg_catalog.btrim(new.raw_user_meta_data->>'nickname'), ''),
    nullif(pg_catalog.btrim(new.raw_user_meta_data->>'preferred_username'), ''),
    nullif(pg_catalog.btrim(new.raw_user_meta_data->>'user_name'), ''),
    nullif(pg_catalog.btrim(new.raw_user_meta_data->>'name'), ''),
    nullif(pg_catalog.btrim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(pg_catalog.split_part(coalesce(new.email, ''), '@', 1), ''),
    '玩家'
  );
  clean_name := pg_catalog.left(raw_name, 12);
  raw_avatar := coalesce(
    nullif(pg_catalog.btrim(new.raw_user_meta_data->>'uno_avatar'), ''),
    '🦁'
  );

  insert into public.profiles (id, nickname, avatar, avatar_url)
  values (
    new.id,
    clean_name,
    pg_catalog.left(raw_avatar, 16),
    nullif(pg_catalog.btrim(new.raw_user_meta_data->>'avatar_url'), '')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke execute on function private.handle_new_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function private.handle_new_auth_user();

revoke all on table public.profiles from public, anon;
grant usage on schema public to authenticated;
grant select, insert, update on table public.profiles to authenticated;

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
