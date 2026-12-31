-- Phone number on voter records, no voter targets, four new sponsor positions. Run after 006. Safe to re-run.

-- 1. No targets: a sponsor can bring any number of people.
drop trigger if exists trg_zz_quota on supporter_records;
alter table sponsor_categories alter column quota drop not null;
alter table sponsor_categories drop constraint if exists sponsor_categories_quota_check;
update sponsor_categories set quota = null;

-- 2. New positions
insert into sponsor_categories (id, name, quota, seats, sort) values
 (20, 'Stakeholders',                   null, 1, 20),
 (21, 'Wives of the Governor',          null, 1, 21),
 (22, 'Education Secretary',            null, 1, 22),
 (23, 'Local Government Secretaries',   null, 1, 23)
on conflict (id) do update set name = excluded.name, sort = excluded.sort;

-- 3. Phone number
alter table supporter_records add column if not exists phone_number text;

create or replace function records_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare pu record; st text; pvc text; ph text;
begin
  if tg_op = 'INSERT' then
    if new.sponsor_id is null or not can_access_sponsor(new.sponsor_id) then raise exception 'You cannot add records for this sponsor'; end if;
    select status into st from sponsors where id = new.sponsor_id;
    if st is distinct from 'active' then raise exception 'This sponsor is inactive'; end if;
    new.entered_by := auth.uid();
  else
    new.sponsor_id := old.sponsor_id;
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
  ph := regexp_replace(coalesce(new.phone_number, ''), '[\s().-]', '', 'g');
  if ph = '' then new.phone_number := null;
  elsif ph !~ '^\+?[0-9]{10,15}$' then raise exception 'Phone number must be 10 to 15 digits';
  else new.phone_number := ph; end if;
  if new.pvc_number is not null then
    select sp.sponsor_name into st from supporter_records r join sponsors sp on sp.id = r.sponsor_id
      where r.pvc_number = new.pvc_number and r.id <> new.id limit 1;
    if found then raise exception 'This PVC number is already recorded under sponsor: %', st; end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
