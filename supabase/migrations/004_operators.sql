-- VEEP 2027: operator model. Sponsors no longer log in. A few operators enter data for them.
-- Run once in the Supabase SQL Editor after 001, 002 and 003. Safe to re-run.

-- 1. Roles ------------------------------------------------------------------
alter table profiles drop constraint if exists profiles_role_check;
alter table profiles add constraint profiles_role_check check (role in ('admin','operator','sponsor'));
alter table profiles add column if not exists see_all boolean not null default false;   -- operator who sees every sponsor
alter table sponsors alter column user_id drop not null;                                  -- sponsors have no login now

-- 2. Assignments: each sponsor belongs to one operator ------------------------
create table if not exists operator_sponsors (
  sponsor_id uuid primary key references sponsors(id) on delete cascade,
  operator_id uuid not null references profiles(id) on delete cascade,
  assigned_at timestamptz not null default now()
);
create index if not exists operator_sponsors_op on operator_sponsors (operator_id);
alter table operator_sponsors enable row level security;

-- 3. Helpers ------------------------------------------------------------------
create or replace function is_staff() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('admin','operator') and status = 'active') $$;

create or replace function can_access_sponsor(sid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = auth.uid() and p.status = 'active'
      and (p.role = 'admin'
        or (p.role = 'operator' and (p.see_all
             or exists (select 1 from operator_sponsors os where os.sponsor_id = sid and os.operator_id = p.id))))) $$;

-- 4. Records: PVC number and who typed it -----------------------------------------
alter table supporter_records add column if not exists pvc_number text;
alter table supporter_records add column if not exists entered_by uuid references profiles(id) on delete set null;
drop index if exists supporter_pvc_uniq;
create unique index supporter_pvc_uniq on supporter_records (pvc_number) where pvc_number is not null;
create index if not exists supporter_entered_by on supporter_records (entered_by);

create or replace function records_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare pu record; st text; pvc text;
begin
  if tg_op = 'INSERT' then
    if new.sponsor_id is null or not can_access_sponsor(new.sponsor_id) then raise exception 'You cannot add records for this sponsor'; end if;
    select status into st from sponsors where id = new.sponsor_id;
    if st is distinct from 'active' then raise exception 'This sponsor is inactive'; end if;
    new.entered_by := auth.uid();
  else
    new.sponsor_id := old.sponsor_id;      -- ownership can never be changed
    new.created_at := old.created_at;
    new.entered_by := old.entered_by;
  end if;
  select p.ward_id, p.delimitation_code, w.lga_id into pu
    from polling_units p join wards w on w.id = p.ward_id where p.id = new.polling_unit_id;
  if not found or pu.ward_id <> new.ward_id or pu.lga_id <> new.lga_id then
    raise exception 'Invalid LGA, ward and polling unit combination'; end if;
  new.delimitation_code := pu.delimitation_code;
  if new.date_of_birth > current_date - interval '18 years' or new.date_of_birth < date '1900-01-01' then
    raise exception 'Date of birth must show the person is 18 or older'; end if;
  new.full_name := btrim(new.full_name);
  pvc := upper(regexp_replace(coalesce(new.pvc_number, ''), '[\s-]', '', 'g'));
  if pvc = '' then new.pvc_number := null;
  elsif pvc !~ '^[A-Z0-9]{10,25}$' then raise exception 'PVC number must be 10 to 25 letters and numbers';
  else new.pvc_number := pvc; end if;
  if new.pvc_number is not null then
    select sp.sponsor_name into st from supporter_records r join sponsors sp on sp.id = r.sponsor_id
      where r.pvc_number = new.pvc_number and r.id <> new.id limit 1;
    if found then raise exception 'This PVC number is already recorded under sponsor: %', st; end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Target per sponsor. No onboarding step any more: the admin sets the position.
create or replace function quota_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare q int; n bigint;
begin
  select c.quota into q from sponsors s join sponsor_categories c on c.id = s.category_id where s.id = new.sponsor_id;
  if q is null then raise exception 'This sponsor has no position set. Ask the admin to set it.'; end if;
  perform 1 from sponsors where id = new.sponsor_id for update;
  select count(*) into n from supporter_records where sponsor_id = new.sponsor_id;
  if n >= q then raise exception 'This sponsor has reached the target of % voters', q; end if;
  return new;
end $$;

-- 5. Row level security ---------------------------------------------------------------
drop policy if exists rec_sponsor_all on supporter_records;
drop policy if exists rec_admin_select on supporter_records;
drop policy if exists rec_admin_update on supporter_records;
drop policy if exists rec_admin_delete on supporter_records;
drop policy if exists rec_select on supporter_records;
drop policy if exists rec_insert on supporter_records;
drop policy if exists rec_update on supporter_records;
drop policy if exists rec_delete on supporter_records;
create policy rec_select on supporter_records for select to authenticated using (can_access_sponsor(sponsor_id));
create policy rec_insert on supporter_records for insert to authenticated with check (can_access_sponsor(sponsor_id));
create policy rec_update on supporter_records for update to authenticated using (can_access_sponsor(sponsor_id)) with check (can_access_sponsor(sponsor_id));
create policy rec_delete on supporter_records for delete to authenticated using (is_admin() or (entered_by = auth.uid() and can_access_sponsor(sponsor_id)));

drop policy if exists sponsors_self on sponsors;
drop policy if exists sponsors_staff on sponsors;
create policy sponsors_staff on sponsors for select to authenticated using (can_access_sponsor(id));

drop policy if exists opsp_read on operator_sponsors;
create policy opsp_read on operator_sponsors for select to authenticated using (operator_id = auth.uid() or is_admin());

-- Polling units: operators and admin can read; reference data is still admin-managed.
-- 6. Missing polling unit: staff add it, capped per operator ---------------------
alter table polling_units add column if not exists added_by_user uuid references auth.users(id) on delete set null;
create or replace function add_polling_unit(p_ward_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); nm text := regexp_replace(btrim(coalesce(p_name,'')), '\s+', ' ', 'g');
        existing uuid; lga text; ward text; n int; code text;
begin
  if not is_staff() then raise exception 'Not allowed'; end if;
  if length(nm) < 2 or length(nm) > 150 then raise exception 'Enter the polling unit name'; end if;
  if not exists (select 1 from wards where id = p_ward_id) then raise exception 'Choose a ward first'; end if;
  select id into existing from polling_units where ward_id = p_ward_id and lower(name) = lower(nm) limit 1;
  if existing is not null then return existing; end if;
  if not is_admin() and (select count(*) from polling_units where added_by_user = uid) >= 200 then
    raise exception 'You have added the maximum number of new polling units. Contact the admin.'; end if;
  select split_part(delimitation_code,'-',2), split_part(delimitation_code,'-',3) into lga, ward
    from polling_units where ward_id = p_ward_id and delimitation_code like '22-%-%-%' limit 1;
  lga := coalesce(lga,'00'); ward := coalesce(ward,'00');
  select count(*) + 1 into n from polling_units where ward_id = p_ward_id and is_manual;
  loop
    code := '22-' || lga || '-' || ward || '-M' || lpad(n::text, 3, '0');
    exit when not exists (select 1 from polling_units where delimitation_code = code);
    n := n + 1;
  end loop;
  insert into polling_units (ward_id, name, delimitation_code, is_manual, added_by_user)
    values (p_ward_id, nm, code, true, uid) returning id into existing;
  insert into audit_logs (actor_id, actor_role, action, target_type, target_id, details)
    values (uid, (select role from profiles where id = uid), 'add_polling_unit', 'polling_units', existing::text, '{}');
  return existing;
end $$;

-- 7. Stats and overview -------------------------------------------------------------------
drop function if exists scope_stats();
create or replace function scope_stats(p_sponsor uuid default null) returns json language sql stable security invoker set search_path = public as $$
  select json_build_object('total', count(*),
    'male', count(*) filter (where gender = 'Male'),
    'female', count(*) filter (where gender = 'Female'),
    'pwd', count(*) filter (where disability_status = 'Person with Disability'),
    'non_pwd', count(*) filter (where disability_status = 'Non-disabled'))
  from supporter_records where p_sponsor is null or sponsor_id = p_sponsor $$;

drop function if exists sponsor_overview();
drop function if exists sponsor_overview(text, uuid, boolean, boolean, int, int);
create or replace function sponsor_overview(
  p_search text default null, p_operator uuid default null, p_unassigned boolean default false,
  p_pending boolean default false, p_limit int default 50, p_offset int default 0)
returns table (id uuid, sponsor_name text, status text, record_count bigint, created_at timestamptz,
               category_id int, category text, quota int, operator_id uuid, operator_name text, total_count bigint)
language sql stable security definer set search_path = public as $$
  select s.id, s.sponsor_name, s.status, cnt.n, s.created_at, s.category_id, c.name, c.quota,
         os.operator_id, o.full_name, count(*) over ()
  from sponsors s
  left join sponsor_categories c on c.id = s.category_id
  left join operator_sponsors os on os.sponsor_id = s.id
  left join profiles o on o.id = os.operator_id
  left join lateral (select count(*) n from supporter_records r where r.sponsor_id = s.id) cnt on true
  where can_access_sponsor(s.id)
    and (p_search is null or p_search = '' or s.sponsor_name ilike '%' || replace(replace(p_search, '%', '\%'), '_', '\_') || '%')
    and (p_operator is null or os.operator_id = p_operator)
    and (not p_unassigned or os.operator_id is null)
    and (not p_pending or c.quota is null or cnt.n < c.quota)
  order by s.sponsor_name, s.id
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0) $$;

create or replace function sponsor_totals() returns json language sql stable security definer set search_path = public as $$
  select case when is_admin() then json_build_object(
    'sponsors', (select count(*) from sponsors),
    'unassigned', (select count(*) from sponsors s where not exists (select 1 from operator_sponsors o where o.sponsor_id = s.id)),
    'quota_total', (select coalesce(sum(c.quota), 0) from sponsors s join sponsor_categories c on c.id = s.category_id),
    'records', (select count(*) from supporter_records)) end $$;

-- 8. Grants --------------------------------------------------------------------------------
grant select on operator_sponsors to authenticated;
grant all on operator_sponsors to service_role;
grant select, insert, update, delete on supporter_records to authenticated;
revoke execute on function is_staff(), can_access_sponsor(uuid), add_polling_unit(uuid, text),
  scope_stats(uuid), sponsor_overview(text, uuid, boolean, boolean, int, int), sponsor_totals() from public, anon;
grant execute on function is_staff(), can_access_sponsor(uuid), add_polling_unit(uuid, text),
  scope_stats(uuid), sponsor_overview(text, uuid, boolean, boolean, int, int), sponsor_totals() to authenticated;
