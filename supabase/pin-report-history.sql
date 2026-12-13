-- SWEAT ANTI-CHEAT / PIN REPORT HISTORY
-- Ruleaza o singura data in Supabase SQL Editor.
-- Permite fiecarui utilizator sa vada PIN-urile proprii si rapoartele legate de acele PIN-uri.
-- Owner/Admin pastreaza accesul administrativ prin public.is_sweat_admin().
-- Nu expune PIN-ul complet si nu modifica rapoarte sau bonusuri existente.

begin;

-- Index pentru deschiderea rapida a tuturor rapoartelor unui PIN.
create index if not exists sweat_scan_reports_pin_created_idx
  on public.scan_reports (pin_id, created_at desc);

-- Index pentru istoricul general de rapoarte al unui utilizator.
create index if not exists sweat_scan_reports_user_created_idx
  on public.scan_reports (user_id, created_at desc);

-- Un raport poate fi citit de:
-- 1) utilizatorul caruia ii apartine raportul;
-- 2) creatorul PIN-ului asociat raportului;
-- 3) Owner/Admin, prin functia securizata is_sweat_admin().
-- Astfel, daca un PIN este folosit intr-o sesiune desktop, creatorul PIN-ului vede raportul.
drop policy if exists "Sweat reports read own or admin" on public.scan_reports;
drop policy if exists "Sweat reports read own, pin owner or admin" on public.scan_reports;

create policy "Sweat reports read own, pin owner or admin"
  on public.scan_reports
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_sweat_admin()
    or exists (
      select 1
      from public.pins p
      where p.id = scan_reports.pin_id
        and p.owner_id = (select auth.uid())
    )
  );

-- Browserul poate citi doar campurile neconfidentiale din rapoarte.
-- Nu acordam drepturi de INSERT/UPDATE/DELETE direct din browser.
grant select on public.scan_reports to authenticated;
revoke insert, update, delete on public.scan_reports from anon, authenticated;

commit;

-- Verificare optionala dupa rulare:
-- select policyname, cmd from pg_policies
-- where schemaname = 'public' and tablename = 'scan_reports';
