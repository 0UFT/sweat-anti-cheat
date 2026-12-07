-- Sweat Anti-Cheat: baza inițială pentru conturi și profiluri.
-- Rulează acest fișier o singură dată în Supabase > SQL Editor.
-- Utilizatorii pot citi doar profilul propriu. Rolurile și planurile nu pot fi
-- schimbate direct din browser; modificările privilegiate se fac prin server/SQL.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null default '',
  role text not null default 'user' check (role in ('owner', 'admin', 'user')),
  plan_code text not null default 'free' check (plan_code in ('free', 'sweatac_plus')),
  plan_expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists profiles_email_lower_idx on public.profiles (lower(email));

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role in ('owner', 'admin')
  );
$$;

revoke all on function private.is_staff() from public, anon;
grant execute on function private.is_staff() to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'display_name', '')
  )
  on conflict (id) do update
    set email = excluded.email;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;

drop policy if exists "Users can read their own profile or staff can read all" on public.profiles;
create policy "Users can read their own profile or staff can read all"
on public.profiles
for select
to authenticated
using (
  id = (select auth.uid())
  or (select private.is_staff())
);

-- Nu există politici INSERT/UPDATE/DELETE pentru browser.
-- După ce creezi contul Owner, rulează manual comanda de mai jos în SQL Editor,
-- înlocuind adresa cu emailul tău:
-- update public.profiles set role = 'owner' where lower(email) = lower('ADRESA_TA');
