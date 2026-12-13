-- SWEAT ANTI-CHEAT / SITE-WIDE MAINTENANCE MODE
-- Ruleaza o singura data in Supabase SQL Editor.
-- Starea este publica pentru citire, dar numai Owner o poate modifica prin RPC.

begin;

create table if not exists public.sweat_site_control (
  id text primary key check (id = 'global'),
  maintenance_enabled boolean not null default false,
  maintenance_message text not null default 'Sweat Anti-Cheat este temporar in mentenanta. Revenim in curand.',
  updated_at timestamptz not null default now()
);

insert into public.sweat_site_control (id, maintenance_enabled, maintenance_message)
values ('global', false, 'Sweat Anti-Cheat este temporar in mentenanta. Revenim in curand.')
on conflict (id) do nothing;

alter table public.sweat_site_control enable row level security;

drop policy if exists "Sweat maintenance status is publicly readable" on public.sweat_site_control;
create policy "Sweat maintenance status is publicly readable"
  on public.sweat_site_control
  for select
  to anon, authenticated
  using (true);

grant usage on schema public to anon, authenticated;
grant select on public.sweat_site_control to anon, authenticated;
revoke insert, update, delete on public.sweat_site_control from anon, authenticated;

create or replace function public.set_sweat_maintenance(
  p_enabled boolean,
  p_message text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_message text;
  v_enabled boolean;
  v_updated_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select role into v_role
  from public.profiles
  where id = auth.uid();

  if coalesce(v_role, '') <> 'owner' then
    raise exception 'OWNER_REQUIRED' using errcode = '42501';
  end if;

  v_message := coalesce(nullif(btrim(p_message), ''), 'Sweat Anti-Cheat este temporar in mentenanta. Revenim in curand.');
  if char_length(v_message) > 240 then
    raise exception 'MESSAGE_TOO_LONG' using errcode = '22023';
  end if;

  update public.sweat_site_control
  set maintenance_enabled = coalesce(p_enabled, false),
      maintenance_message = v_message,
      updated_at = now()
  where id = 'global'
  returning maintenance_enabled, updated_at
  into v_enabled, v_updated_at;

  return jsonb_build_object(
    'maintenance_enabled', v_enabled,
    'maintenance_message', v_message,
    'updated_at', v_updated_at
  );
end;
$$;

revoke all on function public.set_sweat_maintenance(boolean, text) from public;
revoke all on function public.set_sweat_maintenance(boolean, text) from anon;
grant execute on function public.set_sweat_maintenance(boolean, text) to authenticated;

commit;

-- Verificare:
-- select id, maintenance_enabled, maintenance_message, updated_at
-- from public.sweat_site_control where id = 'global';
