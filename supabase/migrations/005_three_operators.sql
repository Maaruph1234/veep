-- A sponsor can have up to 3 operators who enter data for them. Run after 004. Safe to re-run.
alter table operator_sponsors drop constraint if exists operator_sponsors_pkey;
alter table operator_sponsors add primary key (sponsor_id, operator_id);

create or replace function limit_operators_per_sponsor() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform 1 from sponsors where id = new.sponsor_id for update;   -- stops two admins adding the 4th at once
  if (select count(*) from operator_sponsors where sponsor_id = new.sponsor_id and operator_id <> new.operator_id) >= 3 then
    raise exception 'Only 3 people can enter data per sponsor';
  end if;
  return new;
end $$;
drop trigger if exists trg_limit_operators on operator_sponsors;
create trigger trg_limit_operators before insert or update on operator_sponsors
  for each row execute function limit_operators_per_sponsor();
-- (the sponsor overview that shows operator names is in 006)
