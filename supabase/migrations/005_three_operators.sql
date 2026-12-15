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

drop function if exists sponsor_overview(text, uuid, boolean, boolean, int, int);
create or replace function sponsor_overview(
  p_search text default null, p_operator uuid default null, p_unassigned boolean default false,
  p_pending boolean default false, p_limit int default 50, p_offset int default 0)
returns table (id uuid, sponsor_name text, status text, record_count bigint, created_at timestamptz,
               category_id int, category text, quota int, operator_names text, operator_count int, total_count bigint)
language sql stable security definer set search_path = public as $$
  select s.id, s.sponsor_name, s.status, cnt.n, s.created_at, s.category_id, c.name, c.quota,
         case when is_admin() then ops.names end, ops.n::int, count(*) over ()
  from sponsors s
  left join sponsor_categories c on c.id = s.category_id
  left join lateral (select count(*) n from supporter_records r where r.sponsor_id = s.id) cnt on true
  left join lateral (select string_agg(o.full_name, ', ' order by o.full_name) names, count(*) n
                     from operator_sponsors os join profiles o on o.id = os.operator_id where os.sponsor_id = s.id) ops on true
  where can_access_sponsor(s.id)
    and (p_search is null or p_search = '' or s.sponsor_name ilike '%' || replace(replace(p_search, '%', '\%'), '_', '\_') || '%')
    and (p_operator is null or exists (select 1 from operator_sponsors x where x.sponsor_id = s.id and x.operator_id = p_operator))
    and (not p_unassigned or ops.n = 0)
    and (not p_pending or c.quota is null or cnt.n < c.quota)
  order by s.sponsor_name, s.id
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0) $$;
revoke execute on function sponsor_overview(text, uuid, boolean, boolean, int, int) from public, anon;
grant execute on function sponsor_overview(text, uuid, boolean, boolean, int, int) to authenticated;
