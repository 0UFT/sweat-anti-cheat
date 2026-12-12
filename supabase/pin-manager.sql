-- SWEAT ANTI-CHEAT / PIN MANAGER V1
-- Ruleaza acest fisier DUPA schema.sql, o singura data.
-- PIN-urile sunt generate si validate in baza de date, nu in browser.
-- Nu pune niciodata chei secrete Supabase in site sau in GitHub.

-- Supabase pastreaza in mod normal pgcrypto in schema "extensions".
create schema if not exists extensions;

do $setup_pgcrypto$
declare
  v_schema text;
begin
  select n.nspname
    into v_schema
  from pg_catalog.pg_extension e
  join pg_catalog.pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto';

  if v_schema is null then
    execute 'create extension pgcrypto with schema extensions';
  elsif v_schema <> 'extensions' then
    execute 'alter extension pgcrypto set schema extensions';
  end if;
end;
$setup_pgcrypto$;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.sweat_pin_security (
  singleton boolean primary key default true check (singleton is true),
  fingerprint_key bytea not null
);

insert into private.sweat_pin_security (singleton, fingerprint_key)
values (true, extensions.gen_random_bytes(32))
on conflict (singleton) do nothing;

revoke all on table private.sweat_pin_security from public, anon, authenticated;

alter table public.pins
  add column if not exists code_fingerprint text,
  add column if not exists redeemed_by uuid references public.profiles(id) on delete set null;

create unique index if not exists sweat_pins_fingerprint_unique
  on public.pins (code_fingerprint)
  where code_fingerprint is not null;

create index if not exists sweat_pins_owner_created_idx
  on public.pins (owner_id, created_at desc);

create index if not exists sweat_bonuses_active_idx
  on public.bonuses (user_id, starts_at, expires_at);

-- Ajuta la calcularea rolului si limitei fara a expune datele altui utilizator.
create or replace function public.is_sweat_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role in ('owner', 'admin')
  );
$$;

create or replace function public.is_sweat_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'owner'
  );
$$;

revoke all on function public.is_sweat_admin() from public, anon;
revoke all on function public.is_sweat_owner() from public, anon;
grant execute on function public.is_sweat_admin() to authenticated;
grant execute on function public.is_sweat_owner() to authenticated;

-- Returneaza limita si numarul de PIN-uri create azi (zi calendaristica UTC).
create or replace function public.sweat_pin_quota()
returns table (
  plan_code text,
  daily_limit integer,
  daily_used integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text;
  v_plan text;
  v_plan_expires_at timestamptz;
  v_has_bonus boolean := false;
  v_effective_plan text;
  v_limit integer;
  v_used integer := 0;
  v_day_start timestamptz;
begin
  if v_uid is null then
    raise exception using errcode = '28000', message = 'AUTH_REQUIRED';
  end if;

  select p.role, p.plan, p.plan_expires_at
    into v_role, v_plan, v_plan_expires_at
  from public.profiles p
  where p.id = v_uid;

  if not found then
    raise exception using errcode = 'P0002', message = 'PROFILE_NOT_FOUND';
  end if;

  select exists (
    select 1
    from public.bonuses b
    where b.user_id = v_uid
      and b.bonus_type = 'sweat_plus'
      and b.starts_at <= now()
      and b.expires_at > now()
  ) into v_has_bonus;

  if v_role = 'owner' then
    v_effective_plan := 'owner';
    v_limit := null;
  elsif (v_plan = 'sweat_plus' and (v_plan_expires_at is null or v_plan_expires_at > now())) or v_has_bonus then
    v_effective_plan := 'sweat_plus';
    v_limit := 5;
  else
    v_effective_plan := 'free';
    v_limit := 1;
  end if;

  v_day_start := pg_catalog.date_trunc('day', pg_catalog.timezone('UTC', now())) at time zone 'UTC';

  select count(*)::integer
    into v_used
  from public.pins p
  where p.owner_id = v_uid
    and p.created_at >= v_day_start;

  return query select v_effective_plan, v_limit, v_used;
end;
$$;

-- Genereaza un PIN securizat. Codul este returnat o singura data.
create or replace function public.sweat_generate_pin()
returns table (
  pin_id uuid,
  pin_code text,
  plan_code text,
  daily_limit integer,
  daily_used integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text;
  v_plan text;
  v_plan_expires_at timestamptz;
  v_has_bonus boolean := false;
  v_effective_plan text;
  v_limit integer;
  v_used integer := 0;
  v_day_start timestamptz;
  v_secret bytea;
  v_random bytea;
  v_random_number bigint;
  v_code text;
  v_fingerprint text;
  v_new_pin_id uuid;
  v_attempt integer;
begin
  if v_uid is null then
    raise exception using errcode = '28000', message = 'AUTH_REQUIRED';
  end if;

  -- Blocheaza profilul pentru a preveni depasirea limitei prin cereri simultane.
  select p.role, p.plan, p.plan_expires_at
    into v_role, v_plan, v_plan_expires_at
  from public.profiles p
  where p.id = v_uid
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'PROFILE_NOT_FOUND';
  end if;

  select exists (
    select 1
    from public.bonuses b
    where b.user_id = v_uid
      and b.bonus_type = 'sweat_plus'
      and b.starts_at <= now()
      and b.expires_at > now()
  ) into v_has_bonus;

  if v_role = 'owner' then
    v_effective_plan := 'owner';
    v_limit := null;
  elsif (v_plan = 'sweat_plus' and (v_plan_expires_at is null or v_plan_expires_at > now())) or v_has_bonus then
    v_effective_plan := 'sweat_plus';
    v_limit := 5;
  else
    v_effective_plan := 'free';
    v_limit := 1;
  end if;

  v_day_start := pg_catalog.date_trunc('day', pg_catalog.timezone('UTC', now())) at time zone 'UTC';

  select count(*)::integer
    into v_used
  from public.pins p
  where p.owner_id = v_uid
    and p.created_at >= v_day_start;

  if v_limit is not null and v_used >= v_limit then
    raise exception using errcode = 'P0001', message = 'DAILY_PIN_LIMIT';
  end if;

  select s.fingerprint_key
    into v_secret
  from private.sweat_pin_security s
  where s.singleton is true;

  if v_secret is null then
    raise exception using errcode = 'P0001', message = 'PIN_SECURITY_NOT_CONFIGURED';
  end if;

  -- Sursa aleatoare criptografica; fingerprint-ul HMAC impiedica enumerarea offline a PIN-urilor.
  for v_attempt in 1..100 loop
    v_random := extensions.gen_random_bytes(4);
    v_random_number :=
        pg_catalog.get_byte(v_random, 0)::bigint * 16777216
      + pg_catalog.get_byte(v_random, 1)::bigint * 65536
      + pg_catalog.get_byte(v_random, 2)::bigint * 256
      + pg_catalog.get_byte(v_random, 3)::bigint;

    v_code := pg_catalog.lpad(((v_random_number % 900000) + 100000)::text, 6, '0');
    v_fingerprint := pg_catalog.encode(
      extensions.hmac(pg_catalog.convert_to(v_code, 'UTF8'), v_secret, 'sha256'),
      'hex'
    );

    v_new_pin_id := null;
    insert into public.pins (owner_id, code_hash, code_fingerprint, code_hint, status)
    values (
      v_uid,
      extensions.crypt(v_code, extensions.gen_salt('bf', 12)),
      v_fingerprint,
      '****' || pg_catalog.right(v_code, 2),
      'active'
    )
    on conflict do nothing
    returning id into v_new_pin_id;

    exit when v_new_pin_id is not null;
  end loop;

  if v_new_pin_id is null then
    raise exception using errcode = 'P0001', message = 'PIN_GENERATION_FAILED';
  end if;

  insert into public.audit_logs (actor_id, action, details)
  values (
    v_uid,
    'pin.generated',
    pg_catalog.jsonb_build_object(
      'pin_id', v_new_pin_id,
      'plan', v_effective_plan,
      'daily_used', v_used + 1,
      'daily_limit', v_limit
    )
  );

  return query select v_new_pin_id, v_code, v_effective_plan, v_limit, v_used + 1;
end;
$$;

-- Consuma atomic un PIN si creeaza un raport pending pentru aplicatia Windows.
create or replace function public.sweat_redeem_pin(p_code text)
returns table (
  pin_id uuid,
  report_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_secret bytea;
  v_fingerprint text;
  v_pin_id uuid;
  v_report_id uuid;
begin
  if v_uid is null then
    raise exception using errcode = '28000', message = 'AUTH_REQUIRED';
  end if;

  if p_code is null or p_code !~ '^[0-9]{6}$' then
    raise exception using errcode = 'P0001', message = 'PIN_INVALID_OR_ALREADY_USED';
  end if;

  select s.fingerprint_key
    into v_secret
  from private.sweat_pin_security s
  where s.singleton is true;

  if v_secret is null then
    raise exception using errcode = 'P0001', message = 'PIN_SECURITY_NOT_CONFIGURED';
  end if;

  v_fingerprint := pg_catalog.encode(
    extensions.hmac(pg_catalog.convert_to(p_code, 'UTF8'), v_secret, 'sha256'),
    'hex'
  );

  select p.id
    into v_pin_id
  from public.pins p
  where p.code_fingerprint = v_fingerprint
    and p.status = 'active'
    and (p.expires_at is null or p.expires_at > now())
  for update;

  if v_pin_id is null then
    raise exception using errcode = 'P0001', message = 'PIN_INVALID_OR_ALREADY_USED';
  end if;

  update public.pins
  set status = 'used', used_at = now(), redeemed_by = v_uid
  where id = v_pin_id;

  insert into public.scan_reports (user_id, pin_id, scan_status, summary)
  values (v_uid, v_pin_id, 'pending', pg_catalog.jsonb_build_object('source', 'desktop_app'))
  returning id into v_report_id;

  insert into public.audit_logs (actor_id, action, target_user_id, details)
  values (
    v_uid,
    'pin.redeemed',
    v_uid,
    pg_catalog.jsonb_build_object('pin_id', v_pin_id, 'report_id', v_report_id)
  );

  return query select v_pin_id, v_report_id;
end;
$$;

-- Functiile pot fi apelate numai de utilizatori autentificati.
revoke all on function public.sweat_pin_quota() from public, anon;
revoke all on function public.sweat_generate_pin() from public, anon;
revoke all on function public.sweat_redeem_pin(text) from public, anon;
grant execute on function public.sweat_pin_quota() to authenticated;
grant execute on function public.sweat_generate_pin() to authenticated;
grant execute on function public.sweat_redeem_pin(text) to authenticated;

-- Browserul poate citi doar campurile neconfidentiale ale PIN-urilor.
revoke select on table public.pins from public, anon, authenticated;
grant select (id, owner_id, code_hint, status, created_at, expires_at, used_at, redeemed_by)
  on table public.pins to authenticated;

-- Pastreaza accesul la schema public pentru apelurile RPC.
grant usage on schema public to authenticated;

-- Gata. Dupa instalare, dashboard-ul poate apela sweat_pin_quota() si sweat_generate_pin().
