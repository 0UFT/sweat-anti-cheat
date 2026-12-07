-- SWEAT ANTI-CHEAT / SCHEMA INITIALA
-- Ruleaza o singura data in Supabase SQL Editor.
-- Nu pune niciodata cheia service_role in frontend sau pe GitHub.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default 'Jucator',
  role text not null default 'user' check (role in ('user', 'admin', 'owner')),
  plan text not null default 'free' check (plan in ('free', 'sweat_plus')),
  plan_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_sweat_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), 'Jucator')
  )
  on conflict (id) do update
    set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_sweat_auth_user_created on auth.users;
create trigger on_sweat_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_sweat_user();

create or replace function public.is_sweat_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid() and role in ('owner', 'admin')
  );
$$;

create or replace function public.is_sweat_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid() and role = 'owner'
  );
$$;

create table if not exists public.pins (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  code_hash text not null unique,
  code_hint text not null,
  status text not null default 'active' check (status in ('active', 'used', 'expired', 'revoked')),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  used_at timestamptz
);

create table if not exists public.bonuses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  granted_by uuid references public.profiles(id) on delete set null,
  bonus_type text not null default 'sweat_plus',
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.scan_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  pin_id uuid references public.pins(id) on delete set null,
  scan_status text not null default 'pending' check (scan_status in ('pending', 'completed', 'failed')),
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_user_id uuid references public.profiles(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.pins enable row level security;
alter table public.bonuses enable row level security;
alter table public.scan_reports enable row level security;
alter table public.audit_logs enable row level security;

-- Curata politicile vechi cu acelasi nume, pentru a putea rula scriptul din nou.
drop policy if exists "Sweat profiles read own or admin" on public.profiles;
drop policy if exists "Sweat pins read own or admin" on public.pins;
drop policy if exists "Sweat bonuses read own or admin" on public.bonuses;
drop policy if exists "Sweat reports read own or admin" on public.scan_reports;
drop policy if exists "Sweat audit read admin" on public.audit_logs;

create policy "Sweat profiles read own or admin"
on public.profiles for select to authenticated
using (id = auth.uid() or public.is_sweat_admin());

create policy "Sweat pins read own or admin"
on public.pins for select to authenticated
using (owner_id = auth.uid() or public.is_sweat_admin());

create policy "Sweat bonuses read own or admin"
on public.bonuses for select to authenticated
using (user_id = auth.uid() or public.is_sweat_admin());

create policy "Sweat reports read own or admin"
on public.scan_reports for select to authenticated
using (user_id = auth.uid() or public.is_sweat_admin());

create policy "Sweat audit read admin"
on public.audit_logs for select to authenticated
using (public.is_sweat_admin());

-- Nu acordam drepturi generale de INSERT/UPDATE/DELETE din browser.
-- Operatiile sensibile (PIN-uri, planuri, roluri, rapoarte) vor trece prin backend.
grant usage on schema public to authenticated;
grant select on public.profiles, public.pins, public.bonuses, public.scan_reports, public.audit_logs to authenticated;
revoke insert, update, delete on public.profiles, public.pins, public.bonuses, public.scan_reports, public.audit_logs from anon, authenticated;

-- Dupa ce creezi contul tau si profilul apare, acorda rolul owner manual:
-- update public.profiles
-- set role = 'owner'
-- where lower(email) = lower('ADRESA_TA_DE_EMAIL');
