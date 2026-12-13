-- SWEAT ANTI-CHEAT: BONUSURI FLEXIBILE + BAZA PENTRU FILE SCANNER
-- Ruleaza DUPA schema.sql si pin-manager.sql. Este o migratie aditiva.
-- Nu sterge date si nu stocheaza continutul fisierelor scanate.

-- Bonusurile pot fi permanente (expires_at NULL) si pot fi revocate manual.
alter table public.bonuses alter column expires_at drop not null;
alter table public.bonuses add column if not exists note text;
alter table public.bonuses add column if not exists revoked_at timestamptz;
alter table public.bonuses add column if not exists revoked_by uuid references public.profiles(id) on delete set null;
create index if not exists sweat_bonuses_user_type_active_idx on public.bonuses(user_id, bonus_type, starts_at, expires_at) where revoked_at is null;

-- Istoricul pastreaza doar metadate si rezultatul scanarii, nu continutul fisierului.
create table if not exists public.file_scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  file_name text not null,
  file_size bigint not null check (file_size > 0 and file_size <= 26214400),
  mime_type text not null default 'application/octet-stream',
  sha256 text,
  provider text not null default 'external',
  provider_scan_id text unique,
  status text not null default 'pending' check (status in ('uploading','pending','scanning','completed','failed')),
  verdict text check (verdict in ('clean','suspicious','malicious','unknown')),
  detection_count integer not null default 0 check (detection_count >= 0),
  engine_results jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists sweat_file_scans_user_created_idx on public.file_scans(user_id, created_at desc);

alter table public.file_scans enable row level security;
drop policy if exists "Sweat file scans read own or admin" on public.file_scans;
create policy "Sweat file scans read own or admin" on public.file_scans
  for select to authenticated using (user_id = auth.uid() or public.is_sweat_admin());
revoke all on public.file_scans from anon, authenticated;
grant select on public.file_scans to authenticated;

-- Acorda bonusuri: numai OWNER poate apela aceasta functie.
create or replace function public.sweat_grant_bonus(
  p_email text,
  p_bonus_type text,
  p_permanent boolean default false,
  p_duration_amount integer default null,
  p_duration_unit text default null,
  p_note text default null
)
returns table(bonus_id uuid, target_email text, granted_type text, starts_at timestamptz, expires_at timestamptz, is_permanent boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_target uuid;
  v_email text;
  v_start timestamptz := now();
  v_expiry timestamptz := null;
  v_interval interval;
  v_id uuid;
  v_allowed text[] := array['sweat_plus','pin_boost','pin_unlimited','scanner_access','scanner_boost','scan_unlimited','beta_access'];
begin
  if v_actor is null or not public.is_sweat_owner() then
    raise exception using errcode = '42501', message = 'OWNER_REQUIRED';
  end if;
  if p_email is null or length(trim(p_email)) < 5 then
    raise exception using errcode = '22023', message = 'EMAIL_INVALID';
  end if;
  if not (p_bonus_type = any(v_allowed)) then
    raise exception using errcode = '22023', message = 'BONUS_TYPE_INVALID';
  end if;

  select p.id, p.email into v_target, v_email
  from public.profiles p
  where lower(p.email) = lower(trim(p_email))
  limit 1;
  if v_target is null then
    raise exception using errcode = 'P0002', message = 'USER_NOT_FOUND';
  end if;

  if coalesce(p_permanent, false) then
    v_expiry := null;
  else
    if p_duration_amount is null or p_duration_amount < 1 then
      raise exception using errcode = '22023', message = 'DURATION_INVALID';
    end if;
    case p_duration_unit
      when 'hours' then
        if p_duration_amount > 87600 then raise exception using errcode='22023', message='DURATION_TOO_LONG'; end if;
        v_interval := make_interval(hours => p_duration_amount);
      when 'days' then
        if p_duration_amount > 3650 then raise exception using errcode='22023', message='DURATION_TOO_LONG'; end if;
        v_interval := make_interval(days => p_duration_amount);
      when 'weeks' then
        if p_duration_amount > 520 then raise exception using errcode='22023', message='DURATION_TOO_LONG'; end if;
        v_interval := make_interval(days => p_duration_amount * 7);
      when 'months' then
        if p_duration_amount > 120 then raise exception using errcode='22023', message='DURATION_TOO_LONG'; end if;
        v_interval := make_interval(months => p_duration_amount);
      when 'years' then
        if p_duration_amount > 10 then raise exception using errcode='22023', message='DURATION_TOO_LONG'; end if;
        v_interval := make_interval(years => p_duration_amount);
      else
        raise exception using errcode='22023', message='DURATION_UNIT_INVALID';
    end case;
    v_expiry := v_start + v_interval;
  end if;

  insert into public.bonuses(user_id, granted_by, bonus_type, starts_at, expires_at, note, revoked_at, revoked_by)
  values (v_target, v_actor, p_bonus_type, v_start, v_expiry, nullif(trim(coalesce(p_note,'')),''), null, null)
  returning id into v_id;

  insert into public.audit_logs(actor_id, action, target_user_id, details)
  values (v_actor, 'bonus.granted', v_target,
    jsonb_build_object('bonus_id', v_id, 'bonus_type', p_bonus_type, 'permanent', coalesce(p_permanent,false), 'expires_at', v_expiry, 'note', p_note));

  return query select v_id, v_email, p_bonus_type, v_start, v_expiry, coalesce(p_permanent,false);
end;
$$;

create or replace function public.sweat_revoke_bonus(p_bonus_id uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_target uuid;
begin
  if v_actor is null or not public.is_sweat_owner() then
    raise exception using errcode = '42501', message = 'OWNER_REQUIRED';
  end if;
  update public.bonuses b
    set expires_at = now(), revoked_at = now(), revoked_by = v_actor
    where b.id = p_bonus_id and b.revoked_at is null
    returning b.user_id into v_target;
  if v_target is null then return false; end if;
  insert into public.audit_logs(actor_id, action, target_user_id, details)
  values (v_actor, 'bonus.revoked', v_target, jsonb_build_object('bonus_id', p_bonus_id));
  return true;
end;
$$;

revoke all on function public.sweat_grant_bonus(text,text,boolean,integer,text,text) from public, anon;
revoke all on function public.sweat_revoke_bonus(uuid) from public, anon;
grant execute on function public.sweat_grant_bonus(text,text,boolean,integer,text,text) to authenticated;
grant execute on function public.sweat_revoke_bonus(uuid) to authenticated;

-- Rezumatul drepturilor curente pentru contul autentificat.
create or replace function public.sweat_get_entitlements()
returns table(
  plan_code text,
  daily_pin_limit integer,
  daily_pin_used integer,
  file_scanner_access boolean,
  daily_scan_limit integer,
  daily_scan_used integer,
  beta_access boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text;
  v_plan text;
  v_plan_expiry timestamptz;
  v_bonus_plus boolean;
  v_pin_boost boolean;
  v_pin_unlimited boolean;
  v_scanner_access_bonus boolean;
  v_scanner_boost boolean;
  v_scan_unlimited boolean;
  v_beta boolean;
  v_plus boolean;
  v_pin_limit integer;
  v_scan_limit integer;
  v_pin_used integer;
  v_scan_used integer;
  v_day_start timestamptz := date_trunc('day', timezone('UTC', now())) at time zone 'UTC';
begin
  if v_uid is null then raise exception using errcode='28000', message='AUTH_REQUIRED'; end if;
  select p.role, p.plan, p.plan_expires_at into v_role, v_plan, v_plan_expiry
  from public.profiles p where p.id = v_uid;
  if not found then raise exception using errcode='P0002', message='PROFILE_NOT_FOUND'; end if;

  select
    coalesce(bool_or(b.bonus_type='sweat_plus'),false),
    coalesce(bool_or(b.bonus_type='pin_boost'),false),
    coalesce(bool_or(b.bonus_type='pin_unlimited'),false),
    coalesce(bool_or(b.bonus_type='scanner_access'),false),
    coalesce(bool_or(b.bonus_type='scanner_boost'),false),
    coalesce(bool_or(b.bonus_type='scan_unlimited'),false),
    coalesce(bool_or(b.bonus_type='beta_access'),false)
  into v_bonus_plus, v_pin_boost, v_pin_unlimited, v_scanner_access_bonus, v_scanner_boost, v_scan_unlimited, v_beta
  from public.bonuses b
  where b.user_id=v_uid and b.starts_at<=now() and b.revoked_at is null and (b.expires_at is null or b.expires_at>now());

  v_plus := (v_plan='sweat_plus' and (v_plan_expiry is null or v_plan_expiry>now())) or v_bonus_plus;
  if v_role='owner' or v_pin_unlimited then v_pin_limit := null;
  else v_pin_limit := case when v_plus then 5 else 1 end; if v_pin_boost then v_pin_limit := v_pin_limit + 5; end if; end if;

  if v_role='owner' or v_scan_unlimited then v_scan_limit := null;
  elsif v_plus or v_scanner_access_bonus then v_scan_limit := 3 + case when v_scanner_boost then 5 else 0 end;
  else v_scan_limit := 0; end if;

  select count(*)::integer into v_pin_used from public.pins p where p.owner_id=v_uid and p.created_at>=v_day_start;
  select count(*)::integer into v_scan_used from public.file_scans f where f.user_id=v_uid and f.created_at>=v_day_start;
  return query select case when v_role='owner' then 'owner' when v_plus then 'sweat_plus' else 'free' end,
    v_pin_limit, v_pin_used, (v_role='owner' or v_plus or v_scanner_access_bonus), v_scan_limit, v_scan_used, v_beta;
end;
$$;

-- Reface calculul PIN-urilor pentru bonusuri permanente si suplimentare.
create or replace function public.sweat_pin_quota()
returns table(plan_code text, daily_limit integer, daily_used integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid()); v_role text; v_plan text; v_plan_expiry timestamptz;
  v_plus_bonus boolean; v_boost boolean; v_unlimited boolean; v_limit integer; v_used integer;
  v_day_start timestamptz := date_trunc('day', timezone('UTC', now())) at time zone 'UTC';
begin
  if v_uid is null then raise exception using errcode='28000', message='AUTH_REQUIRED'; end if;
  select p.role,p.plan,p.plan_expires_at into v_role,v_plan,v_plan_expiry from public.profiles p where p.id=v_uid;
  if not found then raise exception using errcode='P0002', message='PROFILE_NOT_FOUND'; end if;
  select coalesce(bool_or(b.bonus_type='sweat_plus'),false), coalesce(bool_or(b.bonus_type='pin_boost'),false), coalesce(bool_or(b.bonus_type='pin_unlimited'),false)
  into v_plus_bonus,v_boost,v_unlimited from public.bonuses b
  where b.user_id=v_uid and b.starts_at<=now() and b.revoked_at is null and (b.expires_at is null or b.expires_at>now());
  if v_role='owner' or v_unlimited then v_limit:=null;
  else v_limit:=case when (v_plan='sweat_plus' and (v_plan_expiry is null or v_plan_expiry>now())) or v_plus_bonus then 5 else 1 end;
       if v_boost then v_limit:=v_limit+5; end if;
  end if;
  select count(*)::integer into v_used from public.pins p where p.owner_id=v_uid and p.created_at>=v_day_start;
  return query select case when v_role='owner' then 'owner' when ((v_plan='sweat_plus' and (v_plan_expiry is null or v_plan_expiry>now())) or v_plus_bonus) then 'sweat_plus' else 'free' end, v_limit, v_used;
end;
$$;

create or replace function public.sweat_generate_pin()
returns table(pin_id uuid, pin_code text, plan_code text, daily_limit integer, daily_used integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid()); v_role text; v_plan text; v_plan_expiry timestamptz;
  v_plus_bonus boolean; v_boost boolean; v_unlimited boolean; v_limit integer; v_used integer:=0;
  v_day_start timestamptz := date_trunc('day', timezone('UTC', now())) at time zone 'UTC';
  v_secret bytea; v_random bytea; v_random_number bigint; v_code text; v_fingerprint text; v_new_pin_id uuid; v_attempt integer;
begin
  if v_uid is null then raise exception using errcode='28000', message='AUTH_REQUIRED'; end if;
  select p.role,p.plan,p.plan_expires_at into v_role,v_plan,v_plan_expiry from public.profiles p where p.id=v_uid for update;
  if not found then raise exception using errcode='P0002', message='PROFILE_NOT_FOUND'; end if;
  select coalesce(bool_or(b.bonus_type='sweat_plus'),false), coalesce(bool_or(b.bonus_type='pin_boost'),false), coalesce(bool_or(b.bonus_type='pin_unlimited'),false)
  into v_plus_bonus,v_boost,v_unlimited from public.bonuses b
  where b.user_id=v_uid and b.starts_at<=now() and b.revoked_at is null and (b.expires_at is null or b.expires_at>now());
  if v_role='owner' or v_unlimited then v_limit:=null;
  else v_limit:=case when (v_plan='sweat_plus' and (v_plan_expiry is null or v_plan_expiry>now())) or v_plus_bonus then 5 else 1 end;
       if v_boost then v_limit:=v_limit+5; end if;
  end if;
  select count(*)::integer into v_used from public.pins p where p.owner_id=v_uid and p.created_at>=v_day_start;
  if v_limit is not null and v_used>=v_limit then raise exception using errcode='P0001', message='DAILY_PIN_LIMIT'; end if;
  select s.fingerprint_key into v_secret from private.sweat_pin_security s where s.singleton is true;
  if v_secret is null then raise exception using errcode='P0001', message='PIN_SECURITY_NOT_CONFIGURED'; end if;
  for v_attempt in 1..100 loop
    v_random:=extensions.gen_random_bytes(4);
    v_random_number:=pg_catalog.get_byte(v_random,0)::bigint*16777216 + pg_catalog.get_byte(v_random,1)::bigint*65536 + pg_catalog.get_byte(v_random,2)::bigint*256 + pg_catalog.get_byte(v_random,3)::bigint;
    v_code:=pg_catalog.lpad(((v_random_number % 900000)+100000)::text,6,'0');
    v_fingerprint:=pg_catalog.encode(extensions.hmac(pg_catalog.convert_to(v_code,'UTF8'),v_secret,'sha256'),'hex');
    v_new_pin_id:=null;
    insert into public.pins(owner_id,code_hash,code_fingerprint,code_hint,status)
    values(v_uid,extensions.crypt(v_code,extensions.gen_salt('bf',12)),v_fingerprint,'****'||pg_catalog.right(v_code,2),'active')
    on conflict do nothing returning id into v_new_pin_id;
    exit when v_new_pin_id is not null;
  end loop;
  if v_new_pin_id is null then raise exception using errcode='P0001', message='PIN_GENERATION_FAILED'; end if;
  insert into public.audit_logs(actor_id,action,details)
  values(v_uid,'pin.generated',jsonb_build_object('pin_id',v_new_pin_id,'plan',case when v_role='owner' then 'owner' when v_plus_bonus or v_plan='sweat_plus' then 'sweat_plus' else 'free' end,'daily_used',v_used+1,'daily_limit',v_limit));
  return query select v_new_pin_id,v_code,case when v_role='owner' then 'owner' when v_plus_bonus or v_plan='sweat_plus' then 'sweat_plus' else 'free' end,v_limit,v_used+1;
end;
$$;

revoke all on function public.sweat_get_entitlements() from public, anon;
grant execute on function public.sweat_get_entitlements() to authenticated;
revoke all on function public.sweat_pin_quota() from public, anon;
revoke all on function public.sweat_generate_pin() from public, anon;
grant execute on function public.sweat_pin_quota() to authenticated;
grant execute on function public.sweat_generate_pin() to authenticated;

-- Gata. Scanarea efectiva se activeaza numai dupa configurarea unui furnizor compatibil si aprobarea termenilor lui.
