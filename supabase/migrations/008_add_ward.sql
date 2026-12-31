-- Operators can add a ward that is missing, as well as a polling unit. New ones are saved for everyone.
-- Run after 007. Safe to re-run.
alter table wards add column if not exists code text;
alter table wards add column if not exists is_manual boolean not null default false;
alter table wards add column if not exists added_by_user uuid references auth.users(id) on delete set null;

create or replace function add_ward(p_lga_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); nm text := regexp_replace(btrim(coalesce(p_name,'')), '\s+', ' ', 'g');
        existing uuid; lga text; n int; wcode text;
begin
  if not is_staff() then raise exception 'Not allowed'; end if;
  if length(nm) < 2 or length(nm) > 150 then raise exception 'Enter the ward name'; end if;
  if not exists (select 1 from local_governments where id = p_lga_id) then raise exception 'Choose the LGA first'; end if;
  select id into existing from wards where lga_id = p_lga_id and lower(name) = lower(nm) limit 1;
  if existing is not null then return existing; end if;
  if not is_admin() and (select count(*) from wards where added_by_user = uid) >= 50 then
    raise exception 'You have added the maximum number of new wards. Contact the admin.'; end if;
  select split_part(p.delimitation_code,'-',2) into lga
    from polling_units p join wards w on w.id = p.ward_id
    where w.lga_id = p_lga_id and p.delimitation_code ~ '^22-[0-9]+-[0-9]+-' limit 1;
  lga := coalesce(lga, '00');
  select coalesce(max(x), 0) + 1 into n from (
    select split_part(p.delimitation_code,'-',3)::int as x from polling_units p join wards w on w.id = p.ward_id
      where w.lga_id = p_lga_id and p.delimitation_code ~ '^22-[0-9]+-[0-9]+-'
    union all select code::int from wards where lga_id = p_lga_id and code ~ '^[0-9]+$') s;
  wcode := lpad(n::text, 2, '0');
  insert into wards (lga_id, name, code, is_manual, added_by_user) values (p_lga_id, nm, wcode, true, uid) returning id into existing;
  insert into audit_logs (actor_id, actor_role, action, target_type, target_id, details)
    values (uid, (select role from profiles where id = uid), 'add_ward', 'wards', existing::text, '{}');
  return existing;
end $$;

create or replace function add_polling_unit(p_ward_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); nm text := regexp_replace(btrim(coalesce(p_name,'')), '\s+', ' ', 'g');
        existing uuid; lga text; wcode text; n int; ucode text; lid uuid;
begin
  if not is_staff() then raise exception 'Not allowed'; end if;
  if length(nm) < 2 or length(nm) > 150 then raise exception 'Enter the polling unit name'; end if;
  select w.lga_id, w.code into lid, wcode from wards w where w.id = p_ward_id;
  if lid is null then raise exception 'Choose a ward first'; end if;
  select id into existing from polling_units where ward_id = p_ward_id and lower(name) = lower(nm) limit 1;
  if existing is not null then return existing; end if;
  if not is_admin() and (select count(*) from polling_units where added_by_user = uid) >= 200 then
    raise exception 'You have added the maximum number of new polling units. Contact the admin.'; end if;
  select split_part(p.delimitation_code,'-',2) into lga from polling_units p join wards w on w.id = p.ward_id
    where w.lga_id = lid and p.delimitation_code ~ '^22-[0-9]+-[0-9]+-' limit 1;
  if wcode is null then
    select split_part(delimitation_code,'-',3) into wcode from polling_units
      where ward_id = p_ward_id and delimitation_code ~ '^22-[0-9]+-[0-9]+-' limit 1;
  end if;
  lga := coalesce(lga,'00'); wcode := coalesce(wcode,'00');
  select count(*) + 1 into n from polling_units where ward_id = p_ward_id and is_manual;
  loop
    ucode := '22-' || lga || '-' || wcode || '-M' || lpad(n::text, 3, '0');
    exit when not exists (select 1 from polling_units where delimitation_code = ucode);
    n := n + 1;
  end loop;
  insert into polling_units (ward_id, name, delimitation_code, is_manual, added_by_user)
    values (p_ward_id, nm, ucode, true, uid) returning id into existing;
  insert into audit_logs (actor_id, actor_role, action, target_type, target_id, details)
    values (uid, (select role from profiles where id = uid), 'add_polling_unit', 'polling_units', existing::text, '{}');
  return existing;
end $$;

revoke execute on function add_ward(uuid, text), add_polling_unit(uuid, text) from public, anon;
grant execute on function add_ward(uuid, text), add_polling_unit(uuid, text) to authenticated;
